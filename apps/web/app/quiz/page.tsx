import { Suspense } from "react";
import { getFeed, type CardSummary, type TopicArea } from "@/lib/api";
import type { QuizBank, QuizEntry } from "@/lib/quiz";
import quizBankRaw from "@/content/quizzes.json";
import QuizHub from "@/components/QuizHub";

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

async function loadAllCardSummaries(): Promise<Map<string, CardSummary>> {
  const map = new Map<string, CardSummary>();
  try {
    let cursor: string | null = null;
    for (let page = 0; page < 5; page++) {
      const res = await getFeed({ cursor, limit: 100 });
      for (const item of res.items) map.set(item.slug, item);
      if (!res.nextCursor || res.nextCursor === cursor) break;
      cursor = res.nextCursor;
    }
  } catch {
    // API가 일시 지연되어도 정적 퀴즈 풀이 자체는 즉시 동작하도록 유지한다.
  }
  return map;
}

export default async function QuizPage() {
  const bank = quizBankRaw as unknown as QuizBank;
  const cardsBySlug = await loadAllCardSummaries();

  const entries: QuizEntry[] = [];
  for (const [slug, questions] of Object.entries(bank)) {
    const card = cardsBySlug.get(slug);
    for (const q of questions) {
      entries.push({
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
    <Suspense fallback={<div className="quiz-lobby"><p>퀴즈를 준비하고 있어요...</p></div>}>
      <QuizHub entries={entries} />
    </Suspense>
  );
}
