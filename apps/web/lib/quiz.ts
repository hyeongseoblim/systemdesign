import type { TopicArea } from "./api";
import { readStorage, shuffleRank, writeStorage } from "./study";

export type QuizType = "scenario" | "blank";

export interface QuizQuestion {
  id: string;
  type: QuizType;
  topic: string;
  prompt: string;
  options: [string, string, string, string];
  answerIndex: 0 | 1 | 2 | 3;
  explanation: string;
}

export type QuizBank = Record<string, QuizQuestion[]>;

export interface QuizEntry extends QuizQuestion {
  slug: string;
  cardId: string;
  cardTitle: string;
  area: TopicArea;
  difficulty: number;
}

export interface QuizRecord {
  selectedIndex: number;
  correct: boolean;
  attempts: number;
  wrongCount: number;
  updatedAt: string;
}

export interface QuizStreak {
  current: number;
  best: number;
}

export interface AreaQuizStats {
  total: number;
  solved: number;
  correct: number;
  wrong: number;
}

export interface QuizStats {
  total: number;
  solved: number;
  correct: number;
  wrongCount: number;
  accuracy: number;
  currentStreak: number;
  bestStreak: number;
  byArea: Partial<Record<TopicArea, AreaQuizStats>>;
}

export const QUIZ_RECORDS_KEY = "jobStudy::quiz::records";
export const QUIZ_STREAK_KEY = "jobStudy::quiz::streak";

export const QUIZ_TYPE_LABELS: Record<QuizType, string> = {
  scenario: "실전 시나리오",
  blank: "빈칸 키워드",
};

export function splitBlankPrompt(prompt: string): { before: string; after: string } | null {
  const idx = prompt.indexOf("___");
  if (idx < 0) return null;
  return {
    before: prompt.slice(0, idx),
    after: prompt.slice(idx + 3),
  };
}

export function parseQuizRecords(raw: string | null): Record<string, QuizRecord> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, QuizRecord> = {};
    for (const [id, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (!entry || typeof entry !== "object") continue;
      const obj = entry as Record<string, unknown>;
      if (
        typeof obj.selectedIndex !== "number" ||
        !Number.isInteger(obj.selectedIndex) ||
        obj.selectedIndex < 0 ||
        obj.selectedIndex > 3 ||
        typeof obj.correct !== "boolean"
      ) {
        continue;
      }
      out[id] = {
        selectedIndex: obj.selectedIndex,
        correct: obj.correct,
        attempts: typeof obj.attempts === "number" && obj.attempts >= 1 ? Math.floor(obj.attempts) : 1,
        wrongCount: typeof obj.wrongCount === "number" && obj.wrongCount >= 0 ? Math.floor(obj.wrongCount) : obj.correct ? 0 : 1,
        updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : "",
      };
    }
    return out;
  } catch {
    return {};
  }
}

export function parseQuizStreak(raw: string | null): QuizStreak {
  if (!raw) return { current: 0, best: 0 };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return { current: 0, best: 0 };
    const obj = parsed as Record<string, unknown>;
    const current = typeof obj.current === "number" && Number.isFinite(obj.current) && obj.current >= 0 ? Math.floor(obj.current) : 0;
    const best = typeof obj.best === "number" && Number.isFinite(obj.best) && obj.best >= 0 ? Math.floor(obj.best) : 0;
    return { current, best: Math.max(current, best) };
  } catch {
    return { current: 0, best: 0 };
  }
}

export function readQuizRecords(): Record<string, QuizRecord> {
  return parseQuizRecords(readStorage(QUIZ_RECORDS_KEY));
}

export function readQuizStreak(): QuizStreak {
  return parseQuizStreak(readStorage(QUIZ_STREAK_KEY));
}

export function saveQuizAttempt(
  quizId: string,
  selectedIndex: number,
  answerIndex: number,
  now = new Date().toISOString(),
): { records: Record<string, QuizRecord>; streak: QuizStreak; saved: boolean } {
  const records = readQuizRecords();
  const prev = records[quizId];
  const correct = selectedIndex === answerIndex;
  const nextRecords: Record<string, QuizRecord> = {
    ...records,
    [quizId]: {
      selectedIndex,
      correct,
      attempts: (prev?.attempts ?? 0) + 1,
      wrongCount: (prev?.wrongCount ?? 0) + (correct ? 0 : 1),
      updatedAt: now,
    },
  };

  const prevStreak = readQuizStreak();
  const nextCurrent = correct ? prevStreak.current + 1 : 0;
  const nextStreak: QuizStreak = {
    current: nextCurrent,
    best: Math.max(prevStreak.best, nextCurrent),
  };

  const ok1 = writeStorage(QUIZ_RECORDS_KEY, JSON.stringify(nextRecords));
  const ok2 = writeStorage(QUIZ_STREAK_KEY, JSON.stringify(nextStreak), false);
  return { records: nextRecords, streak: nextStreak, saved: ok1 && ok2 };
}

export function computeQuizStats(
  pool: Pick<QuizEntry, "id" | "area">[],
  records: Record<string, QuizRecord>,
  streak: QuizStreak,
): QuizStats {
  let solved = 0;
  let correct = 0;
  let wrongCount = 0;
  const byArea: Partial<Record<TopicArea, AreaQuizStats>> = {};

  for (const q of pool) {
    const bucket = byArea[q.area] ?? { total: 0, solved: 0, correct: 0, wrong: 0 };
    bucket.total += 1;
    const rec = records[q.id];
    if (rec) {
      solved += 1;
      bucket.solved += 1;
      if (rec.correct) {
        correct += 1;
        bucket.correct += 1;
      } else {
        wrongCount += 1;
        bucket.wrong += 1;
      }
    }
    byArea[q.area] = bucket;
  }

  return {
    total: pool.length,
    solved,
    correct,
    wrongCount,
    accuracy: solved > 0 ? Math.round((correct / solved) * 100) : 0,
    currentStreak: streak.current,
    bestStreak: streak.best,
    byArea,
  };
}

export function dailyQuizSeed(date = new Date()): number {
  const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  return shuffleRank(key, 20261210);
}

export type QuizSessionMode = "daily" | "wrong" | "area" | "random";

export function selectQuizSession(
  pool: QuizEntry[],
  records: Record<string, QuizRecord>,
  options: {
    mode: QuizSessionMode;
    area?: TopicArea;
    type?: "all" | QuizType;
    count?: number;
    seed?: number;
  },
): QuizEntry[] {
  const count = options.count ?? 10;
  const seed = options.seed ?? dailyQuizSeed();
  let candidates = pool;

  if (options.type && options.type !== "all") {
    candidates = candidates.filter((q) => q.type === options.type);
  }
  if (options.mode === "area" && options.area) {
    candidates = candidates.filter((q) => q.area === options.area);
  }
  if (options.mode === "wrong") {
    return candidates
      .filter((q) => records[q.id] && !records[q.id].correct)
      .sort((a, b) => (records[b.id]?.updatedAt ?? "").localeCompare(records[a.id]?.updatedAt ?? ""))
      .slice(0, Math.max(count, 20));
  }

  // 오답 우선 → 미풀이 → 오래된 풀이 순으로 정렬하되, 같은 그룹 내에선 시드로 섞어 영역 다양성 확보
  const priority = (q: QuizEntry) => {
    const rec = records[q.id];
    if (rec && !rec.correct) return 0;
    if (!rec) return 1;
    return 2;
  };

  const ordered = [...candidates].sort((a, b) => {
    const pDiff = priority(a) - priority(b);
    if (pDiff !== 0) return pDiff;
    return shuffleRank(a.id, seed) - shuffleRank(b.id, seed);
  });

  if (options.mode === "daily") {
    // 오늘의 10문제는 여러 영역을 고르게 섞어 출제
    const picked: QuizEntry[] = [];
    const seenSlugs = new Set<string>();
    const areaCounts = new Map<TopicArea, number>();
    // 1차 패스: 카드 중복 없이, 영역당 최대 2문제
    for (const q of ordered) {
      if (picked.length >= count) break;
      if (seenSlugs.has(q.slug)) continue;
      if ((areaCounts.get(q.area) ?? 0) >= 2) continue;
      picked.push(q);
      seenSlugs.add(q.slug);
      areaCounts.set(q.area, (areaCounts.get(q.area) ?? 0) + 1);
    }
    // 부족하면 남은 후보에서 보충
    for (const q of ordered) {
      if (picked.length >= count) break;
      if (picked.some((p) => p.id === q.id)) continue;
      picked.push(q);
    }
    return picked;
  }

  // area / random 모드: 같은 카드가 연속 몰리지 않게 카드 분산 우선
  const picked: QuizEntry[] = [];
  const seenSlugs = new Set<string>();
  for (const q of ordered) {
    if (picked.length >= count) break;
    if (seenSlugs.has(q.slug)) continue;
    picked.push(q);
    seenSlugs.add(q.slug);
  }
  for (const q of ordered) {
    if (picked.length >= count) break;
    if (picked.some((p) => p.id === q.id)) continue;
    picked.push(q);
  }
  return picked;
}
