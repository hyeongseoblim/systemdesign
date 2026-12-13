import { getCard, CardFetchError, AREA_LABELS, MODE_LABELS, stripMd } from "@/lib/api";
import { headings } from "@/lib/reading";
import answerGuides from "@/content/answer-guides.json";
import quizBankRaw from "@/content/quizzes.json";
import { DetailHero, DetailTopBar } from "@/components/DetailChrome";
import StepDeck from "@/components/StepDeck";
import type { QuizBank } from "@/lib/quiz";
import { starterLesson } from "@/lib/starterPath";
import { notFound } from "next/navigation";

export default async function CardPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ area?: string; mode?: string; difficulty?: string; returnTo?: string }>;
}) {
  const { id } = await params;
  const origin = await searchParams;

  let card;
  try {
    card = await getCard(id);
  } catch (error) {
    if (error instanceof CardFetchError && error.status === 404) notFound();
    throw error;
  }

  const published = card.publishedAt
    ? new Date(card.publishedAt).toLocaleDateString("ko-KR", {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : null;
  const isAI = card.source === "AI_GENERATED";
  const backParams = new URLSearchParams();
  if (origin.area && Object.prototype.hasOwnProperty.call(AREA_LABELS, origin.area)) {
    backParams.set("area", origin.area);
  }
  if (origin.mode && Object.prototype.hasOwnProperty.call(MODE_LABELS, origin.mode)) {
    backParams.set("mode", origin.mode);
  }
  if (["1", "2", "3", "4", "5"].includes(origin.difficulty ?? "")) {
    backParams.set("difficulty", origin.difficulty!);
  }
  const backQuery = backParams.toString();
  const fallbackHref = backQuery ? `/?${backQuery}` : "/";
  const backHref = origin.returnTo === "/" || origin.returnTo?.startsWith("/?") ? origin.returnTo : fallbackHref;
  const outline = headings(card.contentMd);
  const guide = (answerGuides as Record<string, typeof answerGuides[keyof typeof answerGuides]>)[card.slug];
  const cardQuizzes = (quizBankRaw as unknown as QuizBank)[card.slug] ?? [];
  const starter = starterLesson(card.slug);
  const cleanSummary = card.summary ? stripMd(card.summary) : null;

  return (
    <article className={`detail a-${card.area}`}>
      <DetailTopBar backHref={backHref} cardId={card.id} />
      <DetailHero
        area={card.area}
        mode={card.mode}
        difficulty={card.difficulty}
        title={card.title}
        summary={cleanSummary}
        isAI={isAI}
        qualityScore={card.qualityScore}
        published={published}
      />
      <StepDeck
        key={`deck-${card.id}`}
        card={card}
        backHref={backHref}
        outline={outline}
        guide={guide}
        starter={starter}
        quizzes={cardQuizzes}
      />
    </article>
  );
}
