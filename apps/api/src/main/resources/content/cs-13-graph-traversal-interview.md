---
area: CS
mode: CONCEPT
coach: cs-fundamentals-coach
title: "그래프 탐색 면접 — BFS·DFS·위상 정렬의 선택"
slug: cs-13-graph-traversal-interview
difficulty: 3
summary: "인접 목록, 방문 처리, 최단 간선 수 경로와 선행 작업 순서를 구현하고 반례로 검증한다."
tags: ["Graph", "BFS", "DFS", "Topological Sort"]
questions:
  - "간선 가중치가 없는 그래프에서 BFS가 최단 간선 수 경로를 보장하는 이유와 DFS가 그렇지 않은 이유를 설명하세요."
  - "순환 그래프에서 방문 표시를 큐에 넣을 때 할지 꺼낼 때 할지 선택하고, 중복 큐 삽입에 미치는 영향을 설명하세요."
  - "선행 작업 그래프에 순환이 있을 때 Kahn 알고리즘이 어떻게 이를 감지하는지 설명하세요."
---
## 1. 입력 표현과 선택 기준

그래프(Graph, 정점과 간선의 관계)는 방향·가중치·중복 간선 여부부터 확인한다. `V`개 정점과 `E`개 간선의 희소 그래프라면 인접 목록은 `O(V+E)` 공간이다. 이 카드는 기존 자료구조 선택 카드보다 **탐색 구현과 검증**에 집중한다.

| 목적 | 알고리즘 | 시간 | 핵심 조건 |
| --- | --- | --- | --- |
| 도달 가능 여부·연결 요소 | DFS(깊이 우선 탐색) 또는 BFS(너비 우선 탐색) | `O(V+E)` | 방문 집합으로 순환 차단 |
| 최소 간선 수 경로 | BFS | `O(V+E)` | 모든 간선의 비용이 같음 |
| 선행 작업 순서 | 위상 정렬 | `O(V+E)` | 유향 비순환 그래프(DAG) |

간선 가중치가 서로 다르면 일반 BFS는 최소 **비용** 경로를 보장하지 않는다. 음수가 없는 가중치에서는 Dijkstra 등 다른 알고리즘을 검토한다. DFS는 스택 또는 재귀를 사용한다. 긴 경로에서 재귀 깊이 제한이 걸릴 수 있으므로 입력 상한을 확인한다.

```mermaid
flowchart LR
    A[입력 그래프] --> B{필요한 결과}
    B -->|도달·연결| C[DFS 또는 BFS]
    B -->|최소 간선 수| D[BFS]
    B -->|선행 작업 순서| E[위상 정렬]
    E --> F{모든 정점 처리?}
    F -->|아니오| G[순환 감지]
    F -->|예| H[유효한 순서]
```

## 2. BFS 불변식과 구현

BFS는 거리가 0인 시작점, 1인 이웃, 2인 이웃 순서로 큐에서 꺼낸다. 정점을 **큐에 넣는 순간** 방문 표시하면 같은 정점이 여러 부모에서 중복 삽입되지 않는다. 아래 구현은 `None`이 도달 불가능을 뜻한다.

```python
from collections import deque

def shortest_hops(graph, start, goal):
    queue = deque([(start, 0)])
    seen = {start}
    while queue:
        node, hops = queue.popleft()
        if node == goal:
            return hops
        for neighbor in graph.get(node, ()):
            if neighbor not in seen:
                seen.add(neighbor)
                queue.append((neighbor, hops + 1))
    return None
```

DFS로도 도달 여부는 확인할 수 있지만 처음 찾은 경로가 최소 간선 수 경로라는 보장은 없다. 인접 목록에 없는 정점도 정점 집합에는 있을 수 있으므로, 전체 연결 요소나 위상 정렬에서는 **간선이 없는 정점**을 누락하지 않는다.

> **면접 포인트** — `visited`를 언제 표시하는지 말하지 않으면 큐 크기와 중복 처리 비용을 설명하기 어렵다. 또한 `O(V+E)`는 각 정점·간선을 제한된 횟수만 검사할 때의 비용이다.

## 3. 위상 정렬과 반례

작업 A가 B보다 먼저 끝나야 하면 `A → B` 간선과 B의 진입차수(indegree)를 기록한다. 진입차수 0인 작업부터 큐에 넣고 처리하면서 후속 작업의 진입차수를 줄인다. 처리한 정점 수가 전체 정점 수보다 작으면 순환이 존재한다. 가능한 순서는 하나가 아닐 수 있다.

```text
edges = [(A, C), (B, C), (C, D)]
order = [A, B, C, D]  # [B, A, C, D]도 가능
cycle = [(A, B), (B, A)]  # 진입차수 0인 정점이 없다
```

검증에는 빈 그래프, 단독 정점, 분리된 구성 요소, 자기 자신으로 향하는 간선, 사이클, 중복 간선을 포함한다. 중복 간선을 입력에서 허용한다면 indegree 증가와 감소를 같은 규칙으로 처리하거나 먼저 중복을 제거한다.

### 참고 자료

- [Tech Interview Handbook — Graph cheatsheet](https://github.com/yangshun/tech-interview-handbook/blob/e1d28e8886c0b6ff3e50da991ce0e895134ddc59/apps/website/contents/algorithms/graph.md): 그래프 표현·탐색·면접 반례의 참고 자료. 코드와 설명은 새로 작성했다.
