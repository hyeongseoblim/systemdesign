import { AREA_LABELS, type TopicArea } from "./api";
import type { QuizEntry } from "./quiz";
import { readStorage, writeStorage } from "./study";

export type DiagnosticTrackId =
  | "core-backend"
  | "logistics-senior"
  | "system-design-15"
  | "concurrency-db-10"
  | "ai-backend-10";

export const DIAGNOSTIC_RESULT_KEY = "jobStudy::diagnostic::v1";
export const DIAGNOSTIC_ACTIVE_TRACK_KEY = "jobStudy::activeTrack";

export const DIAGNOSTIC_AREA_ORDER: TopicArea[] = [
  "SYSTEM_DESIGN",
  "LOGISTICS",
  "BACKEND_DEV",
  "BACKEND_ARCHITECTURE",
  "DATABASE",
  "INFRA",
  "CS",
  "AI",
];

export const DIAGNOSTIC_ANCHOR_SLUGS: Record<TopicArea, string> = {
  SYSTEM_DESIGN: "system-design-01-fundamentals",
  LOGISTICS: "logistics-01-oms-order-management",
  BACKEND_DEV: "backend-02-concurrency",
  BACKEND_ARCHITECTURE: "backend-architecture-06-outbox-idempotency",
  DATABASE: "database-01-index-explain",
  INFRA: "infra-04-cicd-deploy-strategy",
  CS: "cs-03-network",
  AI: "ai-05-production-rag-design",
};

export const DIAGNOSTIC_TRACK_INFO: Record<
  DiagnosticTrackId,
  { title: string; subtitle: string; count: number }
> = {
  "core-backend": {
    title: "백엔드 면접 핵심 12강",
    subtitle: "기초부터 설계까지 흔들리지 않는 핵심 루트",
    count: 12,
  },
  "logistics-senior": {
    title: "커머스·물류 시니어 14강",
    subtitle: "OMS·WMS·TMS·재고·배차 도메인 완성",
    count: 14,
  },
  "system-design-15": {
    title: "대규모 시스템 디자인 15강",
    subtitle: "분산 시스템·캐시·큐·합의 실전 대비",
    count: 15,
  },
  "concurrency-db-10": {
    title: "동시성·트랜잭션·DB 장애 10강",
    subtitle: "락·MVCC·인덱스·정합성 집중 방어",
    count: 10,
  },
  "ai-backend-10": {
    title: "백엔드 개발자의 AI/LLM 10강",
    subtitle: "RAG·Agent·평가·서빙 프로덕션 설계",
    count: 10,
  },
};

export interface AreaDiagnosticScore {
  area: TopicArea;
  correct: number;
  total: number;
  scorePct: number;
  level: "strong" | "moderate" | "weak";
  questionId: string;
  cardId: string;
  slug: string;
  cardTitle: string;
}

export interface DiagnosticResult {
  version: 1;
  completedAt: string;
  totalCorrect: number;
  totalQuestions: number;
  overallPct: number;
  areaScores: AreaDiagnosticScore[];
  weakAreas: TopicArea[];
  strongAreas: TopicArea[];
  recommendedTrackId: DiagnosticTrackId;
  recommendedTrackReason: string;
}

const VALID_AREAS = new Set<string>(DIAGNOSTIC_AREA_ORDER);
const VALID_TRACK_IDS = new Set<string>(Object.keys(DIAGNOSTIC_TRACK_INFO));
const VALID_LEVELS = new Set<string>(["strong", "moderate", "weak"]);

function isTopicArea(value: unknown): value is TopicArea {
  return typeof value === "string" && VALID_AREAS.has(value);
}

function isDiagnosticTrackId(value: unknown): value is DiagnosticTrackId {
  return typeof value === "string" && VALID_TRACK_IDS.has(value);
}

function isAreaLevel(value: unknown): value is AreaDiagnosticScore["level"] {
  return typeof value === "string" && VALID_LEVELS.has(value);
}

/**
 * DIAGNOSTIC_AREA_ORDER 순서대로 각 영역에서 대표 1문항씩 최대 8문항 선정한다.
 * 우선순위: 앵커 슬러그 scenario -> 앵커 슬러그 첫 문항 -> 영역 첫 scenario -> 영역 첫 문항
 */
export function selectDiagnosticQuestions(entries: QuizEntry[]): QuizEntry[] {
  const selected: QuizEntry[] = [];

  for (const area of DIAGNOSTIC_AREA_ORDER) {
    const anchorSlug = DIAGNOSTIC_ANCHOR_SLUGS[area];
    const picked =
      entries.find((e) => e.slug === anchorSlug && e.type === "scenario") ??
      entries.find((e) => e.slug === anchorSlug) ??
      entries.find((e) => e.area === area && e.type === "scenario") ??
      entries.find((e) => e.area === area);

    if (picked) {
      selected.push(picked);
    }
  }

  return selected;
}

function recommendTrack(allWeakAreas: TopicArea[]): {
  recommendedTrackId: DiagnosticTrackId;
  recommendedTrackReason: string;
} {
  if (allWeakAreas.length === 0) {
    return {
      recommendedTrackId: "system-design-15",
      recommendedTrackReason:
        "전 영역 탄탄합니다! 대규모 시스템 디자인 15강으로 시니어 심화 감각을 유지해 보세요.",
    };
  }

  if (allWeakAreas.length >= 4) {
    return {
      recommendedTrackId: "core-backend",
      recommendedTrackReason:
        "가장 출제 빈도가 높은 핵심 12강으로 뼈대를 먼저 잡는 것을 추천합니다.",
    };
  }

  if (
    allWeakAreas.includes("LOGISTICS") &&
    (allWeakAreas.includes("SYSTEM_DESIGN") || allWeakAreas[0] === "LOGISTICS")
  ) {
    return {
      recommendedTrackId: "logistics-senior",
      recommendedTrackReason:
        "물류·커머스 도메인 감각을 빠르게 끌어올릴 수 있는 코스입니다.",
    };
  }

  if (allWeakAreas.includes("AI") && allWeakAreas[0] === "AI") {
    return {
      recommendedTrackId: "ai-backend-10",
      recommendedTrackReason:
        "AI/LLM 서빙·RAG·에이전트 핵심을 10강으로 압축해 채워보세요.",
    };
  }

  if (
    (allWeakAreas.includes("DATABASE") || allWeakAreas.includes("BACKEND_DEV")) &&
    allWeakAreas.length <= 3
  ) {
    return {
      recommendedTrackId: "concurrency-db-10",
      recommendedTrackReason:
        "동시성·트랜잭션·DB 인덱스 약점을 실무 사례 중심으로 보강할 수 있습니다.",
    };
  }

  if (
    allWeakAreas.includes("SYSTEM_DESIGN") ||
    allWeakAreas.includes("BACKEND_ARCHITECTURE")
  ) {
    return {
      recommendedTrackId: "system-design-15",
      recommendedTrackReason:
        "시스템 디자인과 아키텍처 경계 판단력을 집중적으로 보완해 보세요.",
    };
  }

  return {
    recommendedTrackId: "core-backend",
    recommendedTrackReason:
      "가장 출제 빈도가 높은 핵심 12강으로 뼈대를 먼저 잡는 것을 추천합니다.",
  };
}

export function evaluateDiagnostic(
  questions: QuizEntry[],
  answers: Record<string, number>,
  now = new Date().toISOString(),
): DiagnosticResult {
  const byArea = new Map<TopicArea, QuizEntry[]>();
  for (const q of questions) {
    const bucket = byArea.get(q.area);
    if (bucket) bucket.push(q);
    else byArea.set(q.area, [q]);
  }

  const areaScores: AreaDiagnosticScore[] = [];
  let totalCorrect = 0;

  for (const area of DIAGNOSTIC_AREA_ORDER) {
    const areaQuestions = byArea.get(area);
    if (!areaQuestions || areaQuestions.length === 0) continue;

    let correct = 0;
    let firstMissed: QuizEntry | undefined;

    for (const q of areaQuestions) {
      const answeredIdx = Object.prototype.hasOwnProperty.call(answers, q.id)
        ? answers[q.id]
        : undefined;
      if (answeredIdx === q.answerIndex) {
        correct += 1;
        totalCorrect += 1;
      } else if (!firstMissed) {
        firstMissed = q;
      }
    }

    const total = areaQuestions.length;
    const scorePct = Math.round((correct / total) * 100);
    const level: AreaDiagnosticScore["level"] =
      scorePct >= 80 ? "strong" : scorePct >= 50 ? "moderate" : "weak";
    const rep = firstMissed ?? areaQuestions[0];

    areaScores.push({
      area,
      correct,
      total,
      scorePct,
      level,
      questionId: rep.id,
      cardId: rep.cardId,
      slug: rep.slug,
      cardTitle: rep.cardTitle,
    });
  }

  const totalQuestions = questions.length;
  const overallPct =
    totalQuestions > 0 ? Math.round((totalCorrect / totalQuestions) * 100) : 0;

  const allWeakOrdered = areaScores
    .filter((s) => s.level === "weak")
    .sort((a, b) => {
      if (a.scorePct !== b.scorePct) return a.scorePct - b.scorePct;
      return (
        DIAGNOSTIC_AREA_ORDER.indexOf(a.area) -
        DIAGNOSTIC_AREA_ORDER.indexOf(b.area)
      );
    })
    .map((s) => s.area);

  const weakAreas = allWeakOrdered.slice(0, 2);
  const strongAreas = areaScores
    .filter((s) => s.level === "strong")
    .map((s) => s.area);

  const { recommendedTrackId, recommendedTrackReason } =
    recommendTrack(allWeakOrdered);

  return {
    version: 1,
    completedAt: now,
    totalCorrect,
    totalQuestions,
    overallPct,
    areaScores,
    weakAreas,
    strongAreas,
    recommendedTrackId,
    recommendedTrackReason,
  };
}

export function parseDiagnosticResult(raw: string | null): DiagnosticResult | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const obj = parsed as Record<string, unknown>;
    if (obj.version !== 1) return null;
    if (typeof obj.completedAt !== "string" || obj.completedAt.trim().length === 0) {
      return null;
    }
    if (
      typeof obj.totalCorrect !== "number" ||
      !Number.isInteger(obj.totalCorrect) ||
      obj.totalCorrect < 0 ||
      typeof obj.totalQuestions !== "number" ||
      !Number.isInteger(obj.totalQuestions) ||
      obj.totalQuestions < 0 ||
      obj.totalCorrect > obj.totalQuestions ||
      typeof obj.overallPct !== "number" ||
      !Number.isFinite(obj.overallPct) ||
      obj.overallPct < 0 ||
      obj.overallPct > 100
    ) {
      return null;
    }

    if (!Array.isArray(obj.areaScores)) return null;
    const areaScores: AreaDiagnosticScore[] = [];
    for (const item of obj.areaScores) {
      if (!item || typeof item !== "object" || Array.isArray(item)) return null;
      const s = item as Record<string, unknown>;
      if (
        !isTopicArea(s.area) ||
        typeof s.correct !== "number" ||
        !Number.isInteger(s.correct) ||
        s.correct < 0 ||
        typeof s.total !== "number" ||
        !Number.isInteger(s.total) ||
        s.total < 1 ||
        s.correct > s.total ||
        typeof s.scorePct !== "number" ||
        !Number.isFinite(s.scorePct) ||
        s.scorePct < 0 ||
        s.scorePct > 100 ||
        !isAreaLevel(s.level) ||
        typeof s.questionId !== "string" ||
        typeof s.cardId !== "string" ||
        typeof s.slug !== "string" ||
        typeof s.cardTitle !== "string"
      ) {
        return null;
      }
      areaScores.push({
        area: s.area,
        correct: s.correct,
        total: s.total,
        scorePct: Math.round(s.scorePct),
        level: s.level,
        questionId: s.questionId,
        cardId: s.cardId,
        slug: s.slug,
        cardTitle: s.cardTitle,
      });
    }

    if (!Array.isArray(obj.weakAreas) || !obj.weakAreas.every(isTopicArea)) {
      return null;
    }
    if (!Array.isArray(obj.strongAreas) || !obj.strongAreas.every(isTopicArea)) {
      return null;
    }
    if (!isDiagnosticTrackId(obj.recommendedTrackId)) return null;
    if (typeof obj.recommendedTrackReason !== "string") return null;

    return {
      version: 1,
      completedAt: obj.completedAt,
      totalCorrect: obj.totalCorrect,
      totalQuestions: obj.totalQuestions,
      overallPct: Math.round(obj.overallPct),
      areaScores,
      weakAreas: [...obj.weakAreas],
      strongAreas: [...obj.strongAreas],
      recommendedTrackId: obj.recommendedTrackId,
      recommendedTrackReason: obj.recommendedTrackReason,
    };
  } catch {
    return null;
  }
}

export function readDiagnosticResult(): DiagnosticResult | null {
  return parseDiagnosticResult(readStorage(DIAGNOSTIC_RESULT_KEY));
}

export function saveDiagnosticResult(result: DiagnosticResult): boolean {
  return writeStorage(DIAGNOSTIC_RESULT_KEY, JSON.stringify(result));
}

export function clearDiagnosticResult(): boolean {
  return writeStorage(DIAGNOSTIC_RESULT_KEY, null);
}

export function formatDiagnosticShareText(result: DiagnosticResult): string {
  const track = DIAGNOSTIC_TRACK_INFO[result.recommendedTrackId];
  const weakText =
    result.weakAreas.length > 0
      ? result.weakAreas.map((area) => AREA_LABELS[area]).join(", ")
      : "없음 (전 영역 통과)";
  const strongText =
    result.strongAreas.length > 0
      ? result.strongAreas.map((area) => AREA_LABELS[area]).join(", ")
      : "없음";

  const areaLines = result.areaScores.map((s) => {
    const mark = s.level === "strong" ? "✓" : s.level === "moderate" ? "△" : "!";
    const status =
      s.level === "strong"
        ? "탄탄함"
        : s.level === "moderate"
          ? "보통"
          : "보완 필요";
    return `  ${mark} ${AREA_LABELS[s.area]}: ${s.scorePct}% (${status})`;
  });

  return [
    "[STUDY WITH JOB] 3분 백엔드 실력 진단 리포트",
    `• 종합 점수: ${result.overallPct}% (${result.totalCorrect}/${result.totalQuestions})`,
    `• 탄탄한 영역: ${strongText}`,
    `• 우선 보완 영역: ${weakText}`,
    `• 추천 코스: ${track.title} (${track.count}강)`,
    `  → ${result.recommendedTrackReason}`,
    "",
    "영역별 준비도:",
    ...areaLines,
  ].join("\n");
}
