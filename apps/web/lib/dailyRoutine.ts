import type { CardSummary } from "./api";
import { needsReview, readStorage, writeStorage, type StudyRecord } from "./study";
import {
  dailyQuizSeed,
  selectQuizSession,
  type QuizEntry,
  type QuizRecord,
} from "./quiz";
import { computeTrackProgress, type StudyTrack } from "./tracks";

export const DAILY_ACTIVITY_KEY = "jobStudy::dailyActivity";

const MAX_ACTIVITY_DATES = 60;
const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const WEEKDAY_LABELS = ["일", "월", "화", "수", "목", "금", "토"] as const;

export interface DailyActivity {
  dates: string[];
  todayCount: number;
  lastDate: string | null;
}

export interface DailyStreakSummary {
  currentDays: number;
  bestDays: number;
  studiedToday: boolean;
  todayCount: number;
  totalDays: number;
  recent7Days: Array<{ date: string; label: string; active: boolean }>;
}

export interface DailyRoutinePlan {
  quizzes: QuizEntry[];
  card: CardSummary | undefined;
  reason: "continue" | "review" | "track" | "fresh";
  estimatedMinutes: number;
}

export function localDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isValidDateKey(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = DATE_KEY_PATTERN.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

function dateKeyToDayNumber(dateKey: string): number {
  const match = DATE_KEY_PATTERN.exec(dateKey);
  if (!match) return Number.NaN;
  return Math.floor(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) / 86_400_000,
  );
}

function shiftLocalDate(base: Date, offsetDays: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + offsetDays);
}

export function parseDailyActivity(raw: string | null): DailyActivity {
  if (!raw) return { dates: [], todayCount: 0, lastDate: null };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { dates: [], todayCount: 0, lastDate: null };
    }
    const obj = parsed as Record<string, unknown>;
    const rawDates = Array.isArray(obj.dates) ? obj.dates : [];
    const uniqueValid = [...new Set(rawDates.filter(isValidDateKey))]
      .sort()
      .slice(-MAX_ACTIVITY_DATES);

    const todayCount =
      typeof obj.todayCount === "number" &&
      Number.isFinite(obj.todayCount) &&
      obj.todayCount >= 0
        ? Math.floor(obj.todayCount)
        : 0;

    const lastDate = isValidDateKey(obj.lastDate)
      ? obj.lastDate
      : uniqueValid.length > 0
        ? uniqueValid[uniqueValid.length - 1]
        : null;

    return { dates: uniqueValid, todayCount, lastDate };
  } catch {
    return { dates: [], todayCount: 0, lastDate: null };
  }
}

export function readDailyActivity(): DailyActivity {
  return parseDailyActivity(readStorage(DAILY_ACTIVITY_KEY));
}

export function recordStudyActivity(date = new Date()): {
  activity: DailyActivity;
  saved: boolean;
} {
  const current = readDailyActivity();
  const today = localDateKey(date);
  const nextDates = [...new Set([...current.dates, today])]
    .sort()
    .slice(-MAX_ACTIVITY_DATES);
  const nextTodayCount = current.lastDate === today ? current.todayCount + 1 : 1;

  const nextActivity: DailyActivity = {
    dates: nextDates,
    todayCount: nextTodayCount,
    lastDate: today,
  };

  const saved = writeStorage(DAILY_ACTIVITY_KEY, JSON.stringify(nextActivity));
  return { activity: nextActivity, saved };
}

export function computeDailyStreak(
  activity: DailyActivity,
  today = new Date(),
): DailyStreakSummary {
  const validDates = [...new Set(activity.dates.filter(isValidDateKey))].sort();
  const datesSet = new Set<string>(validDates);

  const todayKey = localDateKey(today);
  const yesterdayKey = localDateKey(shiftLocalDate(today, -1));
  const studiedToday = datesSet.has(todayKey);

  let currentDays = 0;
  if (studiedToday || datesSet.has(yesterdayKey)) {
    let offset = studiedToday ? 0 : -1;
    while (datesSet.has(localDateKey(shiftLocalDate(today, offset)))) {
      currentDays += 1;
      offset -= 1;
    }
  }

  let bestDays = 0;
  let run = 0;
  let prevDayNum: number | null = null;
  for (const key of validDates) {
    const dayNum = dateKeyToDayNumber(key);
    if (!Number.isFinite(dayNum)) continue;
    if (prevDayNum !== null && dayNum === prevDayNum + 1) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > bestDays) bestDays = run;
    prevDayNum = dayNum;
  }
  bestDays = Math.max(bestDays, currentDays);

  const recent7Days: Array<{ date: string; label: string; active: boolean }> = [];
  for (let offset = -6; offset <= 0; offset++) {
    const d = shiftLocalDate(today, offset);
    const key = localDateKey(d);
    recent7Days.push({
      date: key,
      label: WEEKDAY_LABELS[d.getDay()],
      active: datesSet.has(key),
    });
  }

  const todayCount = studiedToday
    ? activity.lastDate === todayKey
      ? Math.max(1, activity.todayCount)
      : 1
    : 0;

  return {
    currentDays,
    bestDays,
    studiedToday,
    todayCount,
    totalDays: datesSet.size,
    recent7Days,
  };
}

export function readDailyStreak(today = new Date()): DailyStreakSummary {
  return computeDailyStreak(readDailyActivity(), today);
}

export function buildDailyRoutine(params: {
  cards: CardSummary[];
  records: Record<string, StudyRecord>;
  activeTrack?: StudyTrack | null;
  quizEntries: QuizEntry[];
  quizRecords: Record<string, QuizRecord>;
  seed?: number;
}): DailyRoutinePlan {
  const { cards, records, activeTrack, quizEntries, quizRecords } = params;
  const seed = params.seed ?? dailyQuizSeed();

  const quizzes: QuizEntry[] = [];
  const seenQuizIds = new Set<string>();
  const targetQuizCount = 3;

  const pushQuiz = (entry: QuizEntry) => {
    if (quizzes.length >= targetQuizCount || seenQuizIds.has(entry.id)) return;
    quizzes.push(entry);
    seenQuizIds.add(entry.id);
  };

  // 1. 오답 퀴즈 우선
  const wrongQuizzes = quizEntries
    .filter((q) => quizRecords[q.id] && !quizRecords[q.id].correct)
    .sort((a, b) =>
      (quizRecords[b.id]?.updatedAt ?? "").localeCompare(
        quizRecords[a.id]?.updatedAt ?? "",
      ),
    );
  for (const q of wrongQuizzes) {
    if (quizzes.length >= targetQuizCount) break;
    pushQuiz(q);
  }

  // 2. 현재 활성 코스 내 미풀이 퀴즈 우선
  if (quizzes.length < targetQuizCount && activeTrack) {
    const slugOrder = new Map<string, number>();
    activeTrack.slugs.forEach((slug, index) => slugOrder.set(slug, index));

    const trackUnattempted = quizEntries
      .filter((q) => slugOrder.has(q.slug) && !quizRecords[q.id])
      .sort((a, b) => (slugOrder.get(a.slug) ?? 0) - (slugOrder.get(b.slug) ?? 0));

    const seenTrackSlugs = new Set<string>();
    for (const q of trackUnattempted) {
      if (quizzes.length >= targetQuizCount) break;
      if (seenTrackSlugs.has(q.slug)) continue;
      seenTrackSlugs.add(q.slug);
      pushQuiz(q);
    }
    for (const q of trackUnattempted) {
      if (quizzes.length >= targetQuizCount) break;
      pushQuiz(q);
    }
  }

  // 3. 일반 오늘의 퀴즈로 3문제까지 보충
  if (quizzes.length < targetQuizCount && quizEntries.length > 0) {
    const dailyFallback = selectQuizSession(quizEntries, quizRecords, {
      mode: "daily",
      count: Math.max(targetQuizCount, targetQuizCount + quizzes.length),
      seed,
    });
    for (const q of dailyFallback) {
      if (quizzes.length >= targetQuizCount) break;
      pushQuiz(q);
    }
  }

  // 카드 1장 선정: 1) 최근 읽던 미완료 → 2) 복습 필요 → 3) 활성 코스 다음 미완료 → 4) 첫 미완료
  let card: CardSummary | undefined;
  let reason: DailyRoutinePlan["reason"] = "fresh";

  const readingCard = cards
    .filter((c) => records[c.id]?.read && !records[c.id]?.done)
    .sort((a, b) => (records[b.id]?.read ?? "").localeCompare(records[a.id]?.read ?? ""))[0];

  if (readingCard) {
    card = readingCard;
    reason = "continue";
  } else {
    const reviewCard = cards.find((c) => needsReview(records[c.id] ?? {}));
    if (reviewCard) {
      card = reviewCard;
      reason = "review";
    } else if (activeTrack) {
      const trackNext = computeTrackProgress(activeTrack, cards, records).nextCard;
      if (trackNext) {
        card = trackNext;
        reason = "track";
      }
    }
    if (!card) {
      card = cards.find((c) => !records[c.id]?.done);
      reason = "fresh";
    }
  }

  const estimatedMinutes =
    quizzes.length === 0 && !card
      ? 0
      : quizzes.length > 0 && card
        ? 3
        : quizzes.length > 0
          ? Math.max(1, Math.round(quizzes.length * 0.5))
          : 2;

  return {
    quizzes,
    card,
    reason,
    estimatedMinutes,
  };
}
