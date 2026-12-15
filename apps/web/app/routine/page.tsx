import type { Metadata } from "next";
import { Suspense } from "react";
import { getFeed, type CardSummary, type TopicArea } from "@/lib/api";
import type { QuizBank, QuizEntry } from "@/lib/quiz";
import quizBankRaw from "@/content/quizzes.json";
import RoutineRunner from "@/components/RoutineRunner";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "오늘의 3분 루틴 — STUDY WITH JOB",
  description: "워밍업 퀴즈 3문제와 핵심 카드 1장으로 매일 가볍게 이어가는 학습 루틴",
};

function inferAreaFromSlug(slug: string): TopicArea {
  if (slug.startsWith("system-design-")) return "SYSTEM_DESIGN";
  if (slug.startsWith("logistics-")) return "LOGISTICS";
  if (slug.startsWith("backend-architecture-")) return "BACKEND_ARCHITECTURE";
  if (slug.startsWith("backend-")) return "BACKEND_DEV";
  if (slug.startsWith("database-")) return "DATABASE";
  if (slug.startsWith("infra-")) return "INFRA";
  if (slug.startsWith("cs-")) return "CS";
  return "AI";
}

async function loadCardSummaries(): Promise<CardSummary[]> {
  const bySlug = new Map<string, CardSummary>();
  try {
    let cursor: string | null = null;
    for (let page = 0; page < 3; page++) {
      const res = await getFeed({ cursor, limit: 100 });
      for (const item of res.items) bySlug.set(item.slug, item);
      if (!res.nextCursor || res.nextCursor === cursor) break;
      cursor = res.nextCursor;
    }
  } catch {
    // API가 일시 지연되어도 정적 퀴즈 기반 3분 루틴은 즉시 동작하도록 유지한다.
  }
  return [...bySlug.values()];
}

export default async function RoutinePage() {
  const bank = quizBankRaw as unknown as QuizBank;
  const cards = await loadCardSummaries();
  const cardsBySlug = new Map<string, CardSummary>();
  for (const card of cards) {
    cardsBySlug.set(card.slug, card);
  }

  const quizEntries: QuizEntry[] = [];
  for (const [slug, questions] of Object.entries(bank)) {
    const card = cardsBySlug.get(slug);
    for (const q of questions) {
      quizEntries.push({
        ...q,
        slug,
        cardId: card?.id ?? "",
        cardTitle: card?.title ?? slug,
        area: card?.area ?? inferAreaFromSlug(slug),
        difficulty: card?.difficulty ?? 3,
      });
    }
  }

  return (
    <Suspense
      fallback={
        <div className="routine-shell">
          <p>오늘의 3분 루틴을 준비하고 있어요...</p>
        </div>
      }
    >
      <RoutineRunner cards={cards} quizEntries={quizEntries} />
    </Suspense>
  );
}
