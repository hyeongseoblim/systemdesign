import type { CardSummary, TopicArea } from "./api";
import { readStorage, writeStorage, type StudyRecord } from "./study";

export type TrackId =
  | "core-backend"
  | "logistics-senior"
  | "system-design-15"
  | "concurrency-db-10"
  | "ai-backend-10";

export interface StudyTrack {
  id: TrackId;
  title: string;
  subtitle: string;
  badge: string;
  estimatedLabel: string;
  targetAudience: string;
  slugs: string[];
}

export const ACTIVE_TRACK_KEY = "jobStudy::activeTrack";

export const STUDY_TRACKS: StudyTrack[] = [
  {
    id: "core-backend",
    title: "백엔드 면접 핵심 12강",
    subtitle: "API·인덱스·동시성·트랜잭션·캐시·메시징·배포까지 필수 뼈대를 빠르게 정리합니다.",
    badge: "추천 입문",
    estimatedLabel: "약 30분~1시간",
    targetAudience: "어디서부터 시작할지 막막한 백엔드 개발자",
    slugs: [
      "backend-01-api-design",
      "database-01-index-explain",
      "backend-02-concurrency",
      "backend-03-transaction",
      "database-02-lock-isolation",
      "backend-04-resilience-idempotency",
      "system-design-01-fundamentals",
      "system-design-05-caching",
      "system-design-06-messaging-async",
      "backend-architecture-01-msa-vs-monolith",
      "infra-04-cicd-deploy-strategy",
      "cs-03-network",
    ],
  },
  {
    id: "logistics-senior",
    title: "커머스·물류 시니어 14강",
    subtitle: "OMS·WMS·TMS부터 재고 원장, 로켓배송·실시간 배차 설계와 도메인 면접까지.",
    badge: "도메인 심화",
    estimatedLabel: "약 1~2시간",
    targetAudience: "이커머스·물류·배차 백엔드 이직 준비",
    slugs: [
      "logistics-01-oms-order-management",
      "logistics-02-wms-warehouse",
      "logistics-03-tms-transportation",
      "logistics-04-fulfillment-inventory",
      "database-07-inventory-concurrency",
      "logistics-10-order-promise",
      "logistics-11-inventory-ledger",
      "logistics-05-last-mile-routing",
      "logistics-06-returns-reverse-logistics",
      "logistics-08-dispatch-optimization",
      "logistics-15-rocket-delivery-design",
      "logistics-16-realtime-dispatch-design",
      "logistics-09-interview-domain",
      "logistics-19-event-pipeline-interview",
    ],
  },
  {
    id: "system-design-15",
    title: "대규모 시스템 디자인 15강",
    subtitle: "용량 산정·캐싱·분산 락·메시지 큐부터 핵심 설계 케이스와 면접 프레임워크까지.",
    badge: "최우선 면접",
    estimatedLabel: "약 2시간",
    targetAudience: "대규모 분산 설계 면접 집중 대비",
    slugs: [
      "system-design-01-fundamentals",
      "system-design-02-capacity-estimation",
      "system-design-03-networking",
      "system-design-04-data-storage",
      "system-design-05-caching",
      "system-design-06-messaging-async",
      "system-design-07-consistency-consensus",
      "system-design-08-case-rate-limiter",
      "system-design-09-case-url-shortener",
      "system-design-10-case-delivery-tracking",
      "system-design-11-case-newsfeed",
      "system-design-12-case-chat",
      "system-design-15-interview-framework",
      "system-design-21-distributed-lock-design",
      "system-design-26-message-queue-selection",
    ],
  },
  {
    id: "concurrency-db-10",
    title: "동시성·트랜잭션·DB 장애 10강",
    subtitle: "MVCC·락·격리 수준·쿼리 튜닝·Outbox 패턴으로 실무 정합성 질문을 방어합니다.",
    badge: "실무 트러블슈팅",
    estimatedLabel: "약 1시간",
    targetAudience: "동시성·락·인덱스·정합성 질문 방어",
    slugs: [
      "backend-02-concurrency",
      "backend-03-transaction",
      "database-01-index-explain",
      "database-02-lock-isolation",
      "database-03-mvcc-internals",
      "database-06-query-tuning",
      "database-07-inventory-concurrency",
      "backend-architecture-06-outbox-idempotency",
      "system-design-25-transaction-isolation",
      "database-08-interview-index-lock",
    ],
  },
  {
    id: "ai-backend-10",
    title: "백엔드 개발자의 AI/LLM 10강",
    subtitle: "트랜스포머 기초부터 프로덕션 RAG·하이브리드 검색·MCP·에이전트·추론 서빙까지.",
    badge: "AI 엔지니어링",
    estimatedLabel: "약 1시간",
    targetAudience: "RAG·Agent·평가·추론 서빙 백엔드 설계",
    slugs: [
      "ai-01-transformer-fundamentals",
      "ai-02-token-context-window",
      "ai-03-prompt-structured-output",
      "ai-04-embedding-vector-search",
      "ai-05-production-rag-design",
      "ai-06-hybrid-retrieval-reranking",
      "ai-07-tool-calling-mcp",
      "ai-08-reliable-agent-workflow",
      "ai-09-evaluation-observability",
      "ai-11-inference-serving-design",
    ],
  },
];

const TRACK_ID_SET = new Set<string>(STUDY_TRACKS.map((t) => t.id));

export function isTrackId(value: unknown): value is TrackId {
  return typeof value === "string" && TRACK_ID_SET.has(value);
}

export function getTrackById(id: TrackId | null | undefined): StudyTrack | undefined {
  if (!id) return undefined;
  return STUDY_TRACKS.find((track) => track.id === id);
}

export function readActiveTrackId(): TrackId | null {
  const raw = readStorage(ACTIVE_TRACK_KEY);
  return isTrackId(raw) ? raw : null;
}

export function writeActiveTrackId(id: TrackId | null): boolean {
  return writeStorage(ACTIVE_TRACK_KEY, id);
}

export interface TrackProgress {
  track: StudyTrack;
  total: number;
  doneCount: number;
  percent: number;
  nextCard: CardSummary | undefined;
  nextIndex: number;
  remainingCount: number;
  completed: boolean;
  orderedCards: CardSummary[];
}

export function computeTrackProgress(
  track: StudyTrack,
  cards: CardSummary[],
  records: Record<string, StudyRecord>,
): TrackProgress {
  const cardsBySlug = new Map<string, CardSummary>();
  for (const card of cards) {
    cardsBySlug.set(card.slug, card);
  }

  const orderedCards: CardSummary[] = [];
  for (const slug of track.slugs) {
    const card = cardsBySlug.get(slug);
    if (card) orderedCards.push(card);
  }

  const total = track.slugs.length;
  let doneCount = 0;
  let nextIndex = -1;

  for (let i = 0; i < orderedCards.length; i++) {
    const card = orderedCards[i];
    if (records[card.id]?.done) {
      doneCount += 1;
    } else if (nextIndex === -1) {
      nextIndex = i;
    }
  }

  const nextCard = nextIndex >= 0 ? orderedCards[nextIndex] : undefined;
  const percent = total > 0 ? Math.round((doneCount / total) * 100) : 0;
  const remainingCount = Math.max(0, total - doneCount);
  const completed =
    orderedCards.length > 0 &&
    doneCount >= orderedCards.length &&
    orderedCards.length === track.slugs.length;

  return {
    track,
    total,
    doneCount,
    percent,
    nextCard,
    nextIndex,
    remainingCount,
    completed,
    orderedCards,
  };
}

export function relatedCardsFor(
  currentSlug: string,
  cards: CardSummary[],
  records: Record<string, StudyRecord>,
  limit = 3,
): CardSummary[] {
  if (limit <= 0 || cards.length === 0) return [];

  const cardsBySlug = new Map<string, CardSummary>();
  for (const card of cards) {
    cardsBySlug.set(card.slug, card);
  }
  const currentCard = cardsBySlug.get(currentSlug);

  const picked: CardSummary[] = [];
  const seen = new Set<string>([currentSlug]);

  const isUnread = (card: CardSummary) => !records[card.id]?.read && !records[card.id]?.done;
  const isUndone = (card: CardSummary) => !records[card.id]?.done;

  // 1. 같은 코스에 포함된 카드: 현재 카드 이후 순서를 최우선(미학습/미완료 우선), 이후 인접 카드
  const containingTracks = STUDY_TRACKS.filter((track) => track.slugs.includes(currentSlug));

  interface TrackCandidate {
    card: CardSummary;
    isAfter: boolean;
    distance: number;
    unread: boolean;
    undone: boolean;
  }

  const trackCandidateMap = new Map<string, TrackCandidate>();
  for (const track of containingTracks) {
    const idx = track.slugs.indexOf(currentSlug);
    for (let i = 0; i < track.slugs.length; i++) {
      if (i === idx) continue;
      const slug = track.slugs[i];
      const card = cardsBySlug.get(slug);
      if (!card || seen.has(slug)) continue;
      const isAfter = i > idx;
      const distance = Math.abs(i - idx);
      const nextCand: TrackCandidate = {
        card,
        isAfter,
        distance,
        unread: isUnread(card),
        undone: isUndone(card),
      };
      const prev = trackCandidateMap.get(slug);
      if (
        !prev ||
        (nextCand.isAfter && !prev.isAfter) ||
        (nextCand.isAfter === prev.isAfter && nextCand.distance < prev.distance)
      ) {
        trackCandidateMap.set(slug, nextCand);
      }
    }
  }

  const sortedTrackCandidates = [...trackCandidateMap.values()].sort((a, b) => {
    if (a.isAfter !== b.isAfter) return a.isAfter ? -1 : 1;
    if (a.unread !== b.unread) return a.unread ? -1 : 1;
    if (a.undone !== b.undone) return a.undone ? -1 : 1;
    return a.distance - b.distance;
  });

  for (const cand of sortedTrackCandidates) {
    if (picked.length >= limit) break;
    picked.push(cand.card);
    seen.add(cand.card.slug);
  }

  // 2. 부족한 슬롯은 같은 영역(area) 또는 겹치는 태그(tags) 카드로 보충 (미완료 우선)
  if (picked.length < limit && currentCard) {
    const currentTags = new Set(currentCard.tags.map((t) => t.toLowerCase()));
    const fallbackCandidates = cards
      .filter((card) => !seen.has(card.slug))
      .map((card) => {
        const sameArea = card.area === currentCard.area ? 1 : 0;
        let tagOverlap = 0;
        for (const tag of card.tags) {
          if (currentTags.has(tag.toLowerCase())) tagOverlap += 1;
        }
        return {
          card,
          sameArea,
          tagOverlap,
          undone: isUndone(card) ? 1 : 0,
        };
      })
      .filter((item) => item.sameArea > 0 || item.tagOverlap > 0)
      .sort((a, b) => {
        if (a.undone !== b.undone) return b.undone - a.undone;
        if (a.tagOverlap !== b.tagOverlap) return b.tagOverlap - a.tagOverlap;
        if (a.sameArea !== b.sameArea) return b.sameArea - a.sameArea;
        return 0;
      });

    for (const item of fallbackCandidates) {
      if (picked.length >= limit) break;
      picked.push(item.card);
      seen.add(item.card.slug);
    }
  }

  return picked;
}

export function recommendTrackForWeakAreas(weakAreas: TopicArea[]): TrackId {
  if (
    weakAreas[0] === "LOGISTICS" ||
    (weakAreas.includes("LOGISTICS") && weakAreas.includes("SYSTEM_DESIGN"))
  ) {
    return "logistics-senior";
  }
  if (weakAreas[0] === "AI" || weakAreas.includes("AI")) {
    return "ai-backend-10";
  }
  if (weakAreas[0] === "DATABASE" || weakAreas[0] === "BACKEND_DEV") {
    return "concurrency-db-10";
  }
  if (weakAreas[0] === "SYSTEM_DESIGN" || weakAreas[0] === "BACKEND_ARCHITECTURE") {
    return "system-design-15";
  }
  return "core-backend";
}
