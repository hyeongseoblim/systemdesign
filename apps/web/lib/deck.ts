import type { QuestionItem } from "./api";
import type { QuizQuestion } from "./quiz";
import { sectionId } from "./reading";
import type { StarterLesson } from "./starterPath";

export type DeckViewMode = "quick" | "step" | "full";

export type DeckStep =
  | {
      id: string;
      kind: "starter-concept";
      badge: string;
      title: string;
      lesson: StarterLesson;
    }
  | {
      id: string;
      kind: "starter-question";
      badge: string;
      title: string;
      lesson: StarterLesson;
    }
  | {
      id: string;
      kind: "concept";
      badge: string;
      title: string;
      parentTitle?: string;
      sectionAnchor: string;
      md: string;
      estimatedSeconds: number;
    }
  | {
      id: string;
      kind: "quiz";
      badge: string;
      title: string;
      quiz: QuizQuestion;
      quizIndex: number;
      quizTotal: number;
    }
  | {
      id: string;
      kind: "question";
      badge: string;
      title: string;
      question: QuestionItem;
      questionIndex: number;
      questionTotal: number;
    }
  | {
      id: string;
      kind: "summary";
      badge: string;
      title: string;
    };

export interface BuiltDeck {
  steps: DeckStep[];
  reviewNoteMd: string | null;
  conceptCount: number;
  questionCount: number;
  quizCount: number;
}

export interface DeckProgress {
  stepId: string;
  stepIndex: number;
  totalSteps: number;
  completedIds: string[];
  confusedIds: string[];
  viewMode: DeckViewMode;
  starterDeep?: boolean;
}

const LONG_SECTION_LINE_THRESHOLD = 55;

/** 본문 끝의 보일러플레이트 "이해도 확인" 섹션 제거 — 질문 UI가 별도로 렌더됨 */
export function stripTrailingQnaSection(md: string): string {
  return md.replace(/\n#{2,3}\s*(?:\d+\.\s*)?이해도 확인[^\n]*\n[\s\S]*$/, "\n");
}

function cleanHeadingTitle(raw: string): string {
  return raw.replace(/[*`]/g, "").trim();
}

function estimateReadingSeconds(md: string): number {
  const plain = md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[#>*`|_-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const fences = (md.match(/```/g)?.length ?? 0) / 2;
  const tables = (md.match(/^\|.+\|$/gm)?.length ?? 0) > 2 ? 1 : 0;
  const textSeconds = Math.ceil((plain.length / 420) * 60);
  const mediaSeconds = Math.round(fences * 18 + tables * 15);
  return Math.min(180, Math.max(25, textSeconds + mediaSeconds));
}

export function formatDurationLabel(seconds: number): string {
  if (seconds < 45) return "약 30초";
  const minutes = Math.max(1, Math.round(seconds / 60));
  return `약 ${minutes}분`;
}

interface RawSection {
  title: string;
  lines: string[];
}

function splitByHeading(lines: string[], level: 2 | 3): { preamble: string[]; sections: RawSection[] } {
  const prefix = level === 2 ? "## " : "### ";
  let fence = false;
  const preamble: string[] = [];
  const sections: RawSection[] = [];
  let current: RawSection | null = null;

  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    if (!fence && line.startsWith(prefix)) {
      if (current) sections.push(current);
      current = { title: cleanHeadingTitle(line.slice(prefix.length)), lines: [] };
    } else if (current) {
      current.lines.push(line);
    } else {
      preamble.push(line);
    }
  }
  if (current) sections.push(current);
  return { preamble, sections };
}

/**
 * 카드 마크다운 본문과 질문을 한 화면 1스텝 단위의 학습 덱으로 자동 분해한다.
 * - `##` 섹션 단위로 분할하며, 55줄 초과이면서 `###` 소제목이 2개 이상인 긴 섹션은 한 번 더 분할한다.
 * - 면접 질문(보통 3개)은 개념 스텝 사이사이에 균등 인터리빙 배치한다.
 */
export function buildCardDeck(
  rawMd: string,
  questions: QuestionItem[],
  cardTitle: string,
  quizzes: QuizQuestion[] = [],
): BuiltDeck {
  const stripped = stripTrailingQnaSection(rawMd).trim();
  const { preamble, sections: h2Sections } = splitByHeading(stripped.split("\n"), 2);
  const preambleText = preamble.join("\n").trim();
  const reviewNoteMd = preambleText.length > 0 && /^>\s*\*\*검수/.test(preambleText) ? preambleText : null;
  const leadMd = reviewNoteMd ? "" : preambleText;

  const rawConcepts: Array<{ title: string; parentTitle?: string; anchor: string; md: string }> = [];

  if (h2Sections.length === 0) {
    const body = (leadMd || stripped).trim();
    if (body) {
      rawConcepts.push({
        title: cardTitle,
        anchor: "reading",
        md: body,
      });
    }
  } else {
    h2Sections.forEach((sec, secIndex) => {
      const anchor = sectionId(sec.title);
      const secBody = sec.lines.join("\n").trim();
      const nonEmptyLines = sec.lines.filter((l) => l.trim().length > 0).length;

      if (nonEmptyLines > LONG_SECTION_LINE_THRESHOLD) {
        const sub = splitByHeading(sec.lines, 3);
        if (sub.sections.length >= 2) {
          const subLead = sub.preamble.join("\n").trim();
          sub.sections.forEach((subSec, subIndex) => {
            const parts: string[] = [];
            if (secIndex === 0 && subIndex === 0 && leadMd) parts.push(leadMd);
            if (subIndex === 0 && subLead) parts.push(subLead);
            const subBody = subSec.lines.join("\n").trim();
            if (subBody) parts.push(subBody);
            const combined = parts.join("\n\n").trim();
            if (combined) {
              rawConcepts.push({
                title: subSec.title,
                parentTitle: sec.title,
                anchor,
                md: combined,
              });
            }
          });
          return;
        }
      }

      const combined = secIndex === 0 && leadMd ? `${leadMd}\n\n${secBody}`.trim() : secBody;
      if (combined) {
        rawConcepts.push({
          title: sec.title,
          anchor,
          md: combined,
        });
      }
    });
  }

  // Fallback if everything was empty
  if (rawConcepts.length === 0 && stripped) {
    rawConcepts.push({ title: cardTitle, anchor: "reading", md: stripped });
  }

  const usedIds = new Map<string, number>();
  function uniqueId(base: string): string {
    const count = usedIds.get(base) ?? 0;
    usedIds.set(base, count + 1);
    return count === 0 ? base : `${base}-${count + 1}`;
  }

  const conceptSteps: Extract<DeckStep, { kind: "concept" }>[] = rawConcepts.map((item, idx) => ({
    id: uniqueId(`concept-${item.anchor}`),
    kind: "concept",
    badge: `개념 ${idx + 1}/${rawConcepts.length}`,
    title: item.title,
    parentTitle: item.parentTitle,
    sectionAnchor: item.anchor,
    md: item.md,
    estimatedSeconds: estimateReadingSeconds(item.md),
  }));

  const sortedQuestions = [...questions].sort((a, b) => a.displayOrder - b.displayOrder);
  const questionSteps: Extract<DeckStep, { kind: "question" }>[] = sortedQuestions.map((q, idx) => ({
    id: `question-${q.id}`,
    kind: "question",
    badge: `중간 확인 · 질문 ${idx + 1}/${sortedQuestions.length}`,
    title: `기억에서 꺼내보기 (${idx + 1}/${sortedQuestions.length})`,
    question: q,
    questionIndex: idx,
    questionTotal: sortedQuestions.length,
  }));

  // 퀴즈가 있으면 빈칸/시나리오를 번갈아 개념 스텝 사이에 인터리빙 배치
  const blanks = quizzes.filter((q) => q.type === "blank");
  const scenarios = quizzes.filter((q) => q.type === "scenario");
  const orderedQuizzes: QuizQuestion[] = [];
  const maxPairs = Math.max(blanks.length, scenarios.length);
  for (let i = 0; i < maxPairs; i++) {
    if (blanks[i]) orderedQuizzes.push(blanks[i]);
    if (scenarios[i]) orderedQuizzes.push(scenarios[i]);
  }
  const quizSteps: Extract<DeckStep, { kind: "quiz" }>[] = orderedQuizzes.map((quiz, idx) => ({
    id: `quiz-${quiz.id}`,
    kind: "quiz",
    badge:
      quiz.type === "blank"
        ? `빈칸 퀴즈 · ${idx + 1}/${orderedQuizzes.length}`
        : `시나리오 퀴즈 · ${idx + 1}/${orderedQuizzes.length}`,
    title: `퀴즈 ${idx + 1}: ${quiz.topic}`,
    quiz,
    quizIndex: idx,
    quizTotal: orderedQuizzes.length,
  }));

  const checkSteps: DeckStep[] = quizSteps.length > 0 ? quizSteps : questionSteps;

  // 개념 스텝 사이에 퀴즈(또는 질문)를 균등 인터리빙 배치
  const interleaved: DeckStep[] = [];
  if (conceptSteps.length === 0) {
    interleaved.push(...checkSteps);
  } else if (checkSteps.length === 0) {
    interleaved.push(...conceptSteps);
  } else {
    const C = conceptSteps.length;
    const Q = checkSteps.length;
    const insertAfter = new Map<number, DeckStep[]>();
    checkSteps.forEach((checkStep, k) => {
      const targetConceptIndex = Math.min(C - 1, Math.max(0, Math.ceil(((k + 1) * C) / Q) - 1));
      const list = insertAfter.get(targetConceptIndex) ?? [];
      list.push(checkStep);
      insertAfter.set(targetConceptIndex, list);
    });

    conceptSteps.forEach((cStep, idx) => {
      interleaved.push(cStep);
      const checks = insertAfter.get(idx);
      if (checks) interleaved.push(...checks);
    });
  }

  interleaved.push({
    id: "summary",
    kind: "summary",
    badge: "마무리 · 이해도 기록",
    title: "오늘의 한 장 마무리",
  });

  return {
    steps: interleaved,
    reviewNoteMd,
    conceptCount: conceptSteps.length,
    questionCount: questionSteps.length,
    quizCount: quizSteps.length,
  };
}

/** 스타터 5장용 간결한 3스텝 덱 */
export function buildStarterDeck(lesson: StarterLesson): BuiltDeck {
  return {
    steps: [
      {
        id: "starter-concept",
        kind: "starter-concept",
        badge: "시작 개념 · 1/2",
        title: "먼저 이것만 알아두기",
        lesson,
      },
      {
        id: "starter-question",
        kind: "starter-question",
        badge: "떠올려 보기 · 2/2",
        title: "한 가지만 떠올려 보기",
        lesson,
      },
      {
        id: "summary",
        kind: "summary",
        badge: "마무리 · 학습 기록",
        title: "오늘의 한 장, 여기까지",
      },
    ],
    reviewNoteMd: null,
    conceptCount: 1,
    questionCount: 1,
    quizCount: 0,
  };
}

export const deckProgressKey = (cardId: string) => `jobStudy::deck::${cardId}`;

export function parseDeckProgress(raw: string | null): DeckProgress | null {
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return null;
    const obj = value as Record<string, unknown>;
    if (typeof obj.stepId !== "string" || !obj.stepId) return null;
    if (typeof obj.stepIndex !== "number" || !Number.isInteger(obj.stepIndex) || obj.stepIndex < 0) return null;
    if (typeof obj.totalSteps !== "number" || !Number.isInteger(obj.totalSteps) || obj.totalSteps < 1) return null;
    const completedIds = Array.isArray(obj.completedIds)
      ? [...new Set(obj.completedIds.filter((v): v is string => typeof v === "string"))]
      : [];
    const confusedIds = Array.isArray(obj.confusedIds)
      ? [...new Set(obj.confusedIds.filter((v): v is string => typeof v === "string"))]
      : [];
    const viewMode: DeckViewMode =
      obj.viewMode === "full" ? "full" : obj.viewMode === "quick" ? "quick" : "step";
    const starterDeep = obj.starterDeep === true;
    return {
      stepId: obj.stepId,
      stepIndex: Math.min(obj.stepIndex, obj.totalSteps - 1),
      totalSteps: obj.totalSteps,
      completedIds,
      confusedIds,
      viewMode,
      starterDeep,
    };
  } catch {
    return null;
  }
}

export function resolveInitialStepIndex(
  steps: DeckStep[],
  saved: DeckProgress | null,
  legacySectionId?: string | null,
): number {
  if (!steps.length) return 0;
  if (saved) {
    const byId = steps.findIndex((s) => s.id === saved.stepId);
    if (byId >= 0) return byId;
    if (saved.stepIndex >= 0 && saved.stepIndex < steps.length) return saved.stepIndex;
  }
  if (legacySectionId) {
    if (legacySectionId === "complete") {
      const idx = steps.findIndex((s) => s.kind === "summary");
      if (idx >= 0) return idx;
    }
    if (legacySectionId === "questions" || legacySectionId === "deep-questions") {
      const idx = steps.findIndex(
        (s) => s.kind === "quiz" || s.kind === "question" || s.kind === "starter-question",
      );
      if (idx >= 0) return idx;
    }
    const anchorIdx = steps.findIndex((s) => s.kind === "concept" && s.sectionAnchor === legacySectionId);
    if (anchorIdx >= 0) return anchorIdx;
  }
  return 0;
}
