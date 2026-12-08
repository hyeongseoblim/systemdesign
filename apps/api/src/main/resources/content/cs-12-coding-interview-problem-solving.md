---
area: CS
mode: INTERVIEW
coach: cs-fundamentals-coach
title: "코딩 면접 문제 접근 — 예시·불변식·복잡도·검증"
slug: cs-12-coding-interview-problem-solving
difficulty: 3
summary: "문제가 막혔을 때 예시와 손풀이에서 시작해 구현 가능한 불변식으로 옮기고, 정확성과 복잡도를 설명하는 연습이다."
tags: ["Coding Interview", "Problem Solving", "Complexity", "Testing"]
questions:
  - "새 문제를 받았을 때 코드를 쓰기 전 어떤 질문과 반례를 확인하고, 그 결과로 풀이의 불변식을 어떻게 세우겠습니까?"
  - "정렬된 배열의 두 수 합 문제에서 이중 반복문, 해시, 양끝 포인터 풀이의 시간·공간 비용과 전제 조건을 비교하세요."
  - "구현이 끝난 뒤 정상·경계·반례 입력을 어떤 순서로 확인하고, 발견한 오류를 면접관에게 어떻게 설명하겠습니까?"
---
## 1. 막혔을 때의 진행 순서

코딩 면접은 바로 최적 풀이를 떠올리는 시험만은 아니다. 먼저 **입력 크기·정렬 여부·중복·결과 개수·오버플로 가능성**을 묻고, 작은 예시를 손으로 푼다. 예시를 더 만들면 규칙이 깨지는 지점을 찾기 쉽다. 규칙을 말로 표현한 뒤, 각 반복에서 유지되는 불변식(Invariant, 항상 참이어야 하는 조건)을 적는다.

```mermaid
flowchart TD
    A[요구사항과 입력 범위 확인] --> B[작은 예시와 반례 손풀이]
    B --> C[먼저 동작하는 단순 풀이]
    C --> D[중복 계산·탐색 범위 찾기]
    D --> E[불변식과 복잡도 설명]
    E --> F[구현·경계 사례 검증]
```

예를 들어 **정렬된 배열에서 합이 target인 두 원소의 인덱스**를 찾는다면, 왼쪽·오른쪽 포인터가 가리키는 값의 합을 비교한다. 합이 작을 때 왼쪽을 옮겨도 이전 왼쪽 값으로는 현재 오른쪽 이하의 어떤 값과도 target을 만들 수 없다는 것이 핵심 근거다. 배열이 정렬되지 않았다면 이 증명이 성립하지 않는다.

```python
def two_sum_sorted(values, target):
    left, right = 0, len(values) - 1
    while left < right:
        total = values[left] + values[right]
        if total == target:
            return left, right
        if total < target:
            left += 1
        else:
            right -= 1
    return None
```

| 접근 | 시간 | 추가 공간 | 전제·Trade-off |
| --- | --- | --- | --- |
| 모든 쌍 검사 | `O(n²)` | `O(1)` | 가장 단순한 기준 구현 |
| 해시로 보수 탐색 | 평균 `O(n)` | `O(n)` | 입력 정렬 불필요, 해시 비용·충돌 고려 |
| 양끝 포인터 | `O(n)` | `O(1)` | 입력이 이미 정렬돼 있거나 정렬 비용을 감수 |

> **면접 포인트** — `O(n)`이라고 말할 때 정렬 비용을 숨기지 않는다. 정렬되지 않은 배열을 먼저 정렬하면 일반적으로 `O(n log n)` 시간이 들고, 원래 인덱스를 반환하려면 인덱스를 함께 보존해야 한다.

## 2. 최적화는 중복 작업을 찾는 과정

단순 풀이를 먼저 설명하면 올바른 기준점이 생긴다. 그다음 같은 합계·탐색·상태를 반복 계산하는 부분을 찾는다. 해시나 슬라이딩 윈도우를 선택할 때도 **왜 이전 계산을 재사용할 수 있는지**를 설명한다. 여러 접근이 있으면 시간·공간과 구현 오류 가능성을 함께 비교한다. 작은 입력에서는 복잡한 최적화가 의미 없을 수 있다.

검증은 빈 입력, 한 원소, 중복 값, 음수, 해 없음, 최대 입력, 결과가 처음·끝에 있는 경우로 나눈다. 위 함수는 `left < right`이므로 한 원소를 두 번 사용하지 않는다. `target`이 만드는 답이 여러 개라면 어느 쌍을 반환할지 요구사항을 먼저 정해야 한다.

### 참고 자료

- [Tech Interview Handbook — Techniques to solve questions](https://github.com/yangshun/tech-interview-handbook/blob/e1d28e8886c0b6ff3e50da991ce0e895134ddc59/apps/website/contents/coding-interview-techniques.md): 손풀이·예시·문제 분해와 최적화 접근의 참고 자료. 예제와 설명은 이 카드에 맞게 새로 작성했다.
- [Tech Interview Handbook — Coding interview rubrics](https://github.com/yangshun/tech-interview-handbook/blob/e1d28e8886c0b6ff3e50da991ce0e895134ddc59/apps/website/contents/coding-interview-rubrics.md): 의사소통·문제 해결·구현·검증 평가 축. 회사별 실제 평가는 다를 수 있다.
