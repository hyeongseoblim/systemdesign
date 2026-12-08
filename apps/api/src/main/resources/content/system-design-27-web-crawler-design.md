---
area: SYSTEM_DESIGN
mode: DESIGN
coach: system-design-coach
title: "웹 크롤러 설계 — URL Frontier·중복 제거·재방문"
slug: system-design-27-web-crawler-design
difficulty: 4
summary: "대량 URL을 안전하게 수집하면서 호스트별 요청 속도, 중복, 실패 재시도와 검색 색인 갱신을 설계한다."
tags: ["Web Crawler", "URL Frontier", "Deduplication", "Search Index"]
questions:
  - "서로 다른 작업자가 같은 URL을 동시에 가져가지 않도록 Frontier의 예약·완료·재시도 상태를 어떻게 설계하겠습니까?"
  - "같은 문서가 여러 URL로 보이고 본문도 바뀔 때 URL 중복과 콘텐츠 중복을 각각 어떻게 처리하겠습니까?"
  - "한 호스트에 대한 요청이 몰리지 않게 하면서 전체 처리량을 높이려면 어떤 스케줄링 단위와 지표가 필요합니까?"
---
> **학습용 조건** — 아래 규모와 지연 목표는 설계 연습용 가정이다. 공개 웹 수집에는 사이트 정책, robots.txt 및 접근 권한을 별도로 확인해야 한다.

## 1. 범위와 용량

목표는 허용된 URL 목록을 주기적으로 가져와 제목·본문·링크를 추출하고 검색용 역색인(Inverted Index, 단어에서 문서로의 색인)을 갱신하는 것이다. 검색 랭킹 자체는 범위 밖에 둔다. 예시로 **1억 개 URL을 7일마다** 재방문한다고 가정하면 평균 약 **165 fetch/s**다. 피크·시간 초과·차단을 감안해 평균만으로 작업자 수를 정하지 않는다. 평균 문서가 압축 후 100 KiB라면 한 주의 원본 저장량은 약 **10 TiB**로, 보존 기간이 저장소 비용을 좌우한다.

| 결정 | 선택지 A | 선택지 B | 판단 기준 |
| --- | --- | --- | --- |
| 작업 예약 | 단일 우선순위 큐 | 호스트별 큐와 전역 스케줄러 | 호스트별 요청 제한·공정성 |
| 중복 제거 | 정규화 URL의 정확한 키 | 본문 해시·유사도 지문 추가 | 동일 URL과 미러 문서의 차이 |
| 재방문 | 고정 주기 | 변경률·응답 헤더에 따른 가변 주기 | 신선도 목표와 수집 예산 |
| 저장 | 원문 전체 보관 | 추출 텍스트와 메타데이터만 보관 | 재처리 필요성과 비용 |

## 2. URL Frontier와 작업 상태

URL Frontier(수집 대기열)는 URL을 `DISCOVERED → LEASED → FETCHED`로 진행시킨다. 작업자는 원자적으로 예약권(lease)을 얻고, 제한 시간 안에 완료를 기록한다. 작업자가 죽으면 lease가 만료되어 다시 배정된다. 이 경로는 **at-least-once(최소 한 번) 처리**이므로 동일 URL을 다시 가져올 수 있다. 색인 쓰기는 `(canonical_url, content_version)` 같은 키로 멱등하게 만든다.

```mermaid
flowchart TD
    Seeds[허용된 시작 URL] --> Frontier[호스트별 Frontier]
    Frontier --> Scheduler[호스트별 속도 스케줄러]
    Scheduler --> Fetcher[Fetcher 작업자]
    Fetcher --> Parser[파서·링크 추출]
    Parser --> Frontier
    Parser --> Fingerprint[URL·본문 중복 검사]
    Fingerprint --> ObjectStore[(원문 저장소)]
    Fingerprint --> IndexQueue[색인 작업 큐]
    IndexQueue --> Index[(역색인)]
```

예시 상태 레코드는 다음과 같다. 실제 구현에서는 URL의 정규화 규칙을 명시하고, 서로 다른 쿼리 문자열을 무조건 합치지 않는다.

```text
url_key, canonical_url, host, next_fetch_at, state,
lease_owner, lease_until, retry_count, content_hash, last_status
```

URL에서 조각 식별자(`#fragment`)를 제거하고 호스트명 대소문자·기본 포트를 정규화할 수 있다. 그러나 쿼리 파라미터의 순서·의미는 사이트마다 달라, 임의 삭제하면 다른 페이지를 합칠 수 있다. Redirect(리다이렉트)와 canonical 힌트도 기록하되, 힌트를 곧바로 신뢰해 원본 URL의 발견 정보를 지우지 않는다.

> **면접 포인트** — 큐에서 꺼낸 즉시 삭제하면 작업자 장애 때 URL을 잃는다. 예약권 만료와 멱등 색인 갱신을 함께 설명해야 한다.

## 3. 호스트 예절, 중복, 신선도

호스트별 토큰 버킷 또는 `next_allowed_at`으로 동시 요청 수와 간격을 제한한다. DNS·TLS·HTTP 시간 초과를 분리해 측정하고, `429`와 `5xx`는 제한된 재시도·지수 백오프를 적용한다. 영구적인 `4xx`를 같은 속도로 무한 재시도하지 않는다. robots.txt는 경로 접근 규칙을 표현하지만 접근 허가나 법적 권한 자체를 뜻하지 않는다.

**URL 중복**은 정규화 URL 키로, **콘텐츠 중복**은 본문 해시로 판단한다. 해시는 동일 바이트 탐지에 유용하지만 작은 문구 차이가 있는 복제 문서는 놓친다. 유사도 지문을 도입하면 계산·오탐 비용이 늘므로 필요성을 측정한다. 순환 링크는 발견한 URL을 예약 전에 기록해 막고, 이미 방문한 문서라도 `next_fetch_at`이 도래하면 재방문할 수 있게 한다.

재방문 간격은 변경 빈도, 중요도, 최근 응답과 운영 예산을 조합한다. `ETag`나 `Last-Modified`가 제공되면 조건부 요청으로 전송량을 줄일 수 있으나, 모든 서버가 이를 정확히 제공한다고 가정하지 않는다. 원문 저장 완료와 색인 완료의 시점이 다를 수 있으므로 검색 결과의 신선도 지표를 별도로 둔다.

## 4. 검증과 관측

- 동일 URL의 중복 예약률, 호스트별 요청률·`429` 비율, lease 만료·재시도 횟수.
- 발견부터 fetch, fetch부터 색인까지의 p50/p99 지연과 색인 누락 건수.
- 순환 링크, Redirect 고리, 매우 큰 응답, 잘못된 문자 인코딩, 작업자 중단을 포함한 재처리 검사.

### 참고 자료

- [System Design Primer — Design a web crawler](https://github.com/donnemartin/system-design-primer/blob/ae9bbd7b02d90b9866215de185217d33f39ab733/solutions/system_design/web_crawler/README.md): 요구사항·Frontier·중복·갱신 설계의 출발점. 이 카드는 독자적으로 재구성했다.
- [RFC 9309 — Robots Exclusion Protocol](https://www.rfc-editor.org/rfc/rfc9309): robots.txt 해석의 기준.
- [RFC 9110 — HTTP Semantics](https://www.rfc-editor.org/rfc/rfc9110): 조건부 요청·상태 코드의 기준.
