# 외부 학습 자료 검토와 신규 카드 범위 (2026-12-09)

## 확인한 자료

| 자료 | 확인한 구조와 이번 사용 범위 | 라이선스 |
| --- | --- | --- |
| [System Design Primer](https://github.com/donnemartin/system-design-primer/tree/ae9bbd7b02d90b9866215de185217d33f39ab733) | 기초 설계 개념, 면접 접근법, 사례 해설 중 웹 크롤러와 카테고리별 판매 순위 사례 | [CC BY 4.0](https://github.com/donnemartin/system-design-primer/blob/ae9bbd7b02d90b9866215de185217d33f39ab733/LICENSE.txt) |
| [Tech Interview Handbook](https://github.com/yangshun/tech-interview-handbook/tree/e1d28e8886c0b6ff3e50da991ce0e895134ddc59) | 코딩 면접 문제 접근·평가 기준 및 그래프 알고리즘 가이드 | [MIT](https://github.com/yangshun/tech-interview-handbook/blob/e1d28e8886c0b6ff3e50da991ce0e895134ddc59/LICENSE) |

원문을 복사하거나 번역해 적재하지 않았다. 각 카드의 설명·예제·다이어그램·질문은 JobStudy 학습 목적에 맞춰 새로 작성했고, 카드 하단에 원문 링크와 변경·확장 범위를 표시했다. 특히 Primer의 웹 크롤러 예시는 오래된 설계 연습 문제이므로, 이 카드의 정책·HTTP 관련 부분은 RFC 원문을 추가로 참고했다. 저장소 커밋 SHA를 고정해 나중에 자료가 바뀌어도 참고 시점을 추적할 수 있다.

## 기존 카드와의 경계

| 새 카드 | 새로 다루는 학습 목표 | 기존 카드와의 구분 |
| --- | --- | --- |
| `system-design-27-web-crawler-design` | URL 예약권, 호스트별 수집 속도, 중복·재방문, 색인 신선도 | `system-design-13`은 검색 자동완성·Trie 중심 |
| `system-design-28-category-ranking-design` | 일별 판매량 버킷, 취소·지연 이벤트, Top K 스냅샷 | `system-design-11`은 뉴스피드 fan-out 중심 |
| `cs-12-coding-interview-problem-solving` | 손풀이→불변식→구현→반례 검증의 면접 진행 | `cs-01`, `cs-05`는 자료구조·복잡도 개념 중심 |
| `cs-13-graph-traversal-interview` | BFS·DFS·위상 정렬의 구현과 경계 사례 | `cs-11`은 그래프 표현 선택 중심 |

네 카드는 기존 연간 커리큘럼 항목을 임의로 완료 처리하지 않는 독립 카드이므로 `topicKey`를 지정하지 않았다. 소스 기준 129장/387문항에서 **133장/399문항**으로 확장하며 기존 slug, 카드 ID, 질문 ID를 변경하지 않는다. `ContentSeeder`는 신규 slug를 API 부팅 시 생성하므로, 이 문서는 로컬 소스 변경 기록이며 운영 DB 반영 기록이 아니다.
