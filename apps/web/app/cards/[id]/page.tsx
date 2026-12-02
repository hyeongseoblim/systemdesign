import { getCard, CardFetchError, AREA_LABELS, MODE_LABELS, stripMd } from "@/lib/api";
import { headings } from "@/lib/reading";
import answerGuides from "@/content/answer-guides.json";
import CardBody from "@/components/CardBody";
import QuestionAnswers from "@/components/QuestionAnswers";
import ReadingProgress from "@/components/ReadingProgress";
import LearningDock from "@/components/LearningDock";
import LearnActions from "@/components/LearnActions";
import StartInterviewFromCard from "@/components/StartInterviewFromCard";
import QuickQuestion from "@/components/QuickQuestion";
import { DetailHero, DetailTopBar, StarterExampleCard } from "@/components/DetailChrome";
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
  const starter = starterLesson(card.slug);
  const hasQuestions = card.questions.length > 0;
  const completionStep = hasQuestions ? 3 : 2;
  const cleanSummary = card.summary ? stripMd(card.summary) : null;

  return (
    <article className={`detail a-${card.area}`}>
      <LearningDock key={`dock-${card.id}`} backHref={backHref} hasQuestions={!!starter || hasQuestions} />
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

      <ReadingProgress key={`position-${card.id}`} cardId={card.id} />

      <div className="detail-nav-strip">
        <nav className="study-roadmap" aria-label="이 카드 학습 순서">
          <span className="roadmap-title">학습 순서</span>
          <ol className={starter || !hasQuestions ? "two-steps" : undefined}>
            <li><b>1</b><a href="#reading">{starter ? "짧은 설명" : "핵심 읽기"}</a></li>
            {(hasQuestions || starter) && <li><b>2</b><a href="#questions">{starter ? "떠올리고 비교하기" : `질문 ${card.questions.length}개 답하기`}</a></li>}
            {!starter && <li><b>{completionStep}</b><a href="#complete">이해도 기록</a></li>}
          </ol>
        </nav>

        {!starter && outline.length > 0 && (
          <details className="reading-outline">
            <summary>목차 · {outline.length}개 섹션</summary>
            <nav aria-label="본문 목차">
              <ol>{outline.map((item) => <li key={item.id}><a href={`#${item.id}`}>{item.title}</a></li>)}</ol>
            </nav>
          </details>
        )}
      </div>

      {starter ? (
        <>
          <section id="reading" className="study-section starter-lesson">
            <div className="study-section-head">
              <span>STEP 1</span>
              <div>
                <h2>먼저 이것만 알아두기</h2>
                <p>처음에는 전체 내용을 외울 필요 없어요.</p>
              </div>
            </div>
            <p className="starter-takeaway">{starter.takeaway}</p>
            <p className="starter-explanation">{starter.explanation}</p>
            <StarterExampleCard example={starter.example} />
          </section>
          <QuickQuestion cardId={card.id} question={starter.question} answer={starter.answer} explanation={starter.answerExplanation} />
          <LearnActions cardId={card.id} compact />
          <details className="starter-deep-dive">
            <summary>더 깊이 공부하기 · 전체 본문과 면접 질문 {card.questions.length}개</summary>
            <p>짧은 학습을 마친 뒤 필요할 때 펼쳐보세요.</p>
            {outline.length > 0 && (
              <nav aria-label="본문 목차">
                <ol>{outline.map((item) => <li key={item.id}><a href={`#${item.id}`}>{item.title}</a></li>)}</ol>
              </nav>
            )}
            <CardBody md={card.contentMd} />
            <QuestionAnswers cardId={card.id} questions={card.questions} guide={guide} id="deep-questions" step={3} />
          </details>
        </>
      ) : (
        <>
          <section id="reading" className="study-section">
            <div className="study-section-head">
              <span>STEP 1</span>
              <div>
                <h2>핵심 내용 이해하기</h2>
                <p>중요한 이유와 적용 맥락을 연결하며 읽어보세요.</p>
              </div>
            </div>
            <CardBody md={card.contentMd} />
          </section>
          <QuestionAnswers cardId={card.id} questions={card.questions} guide={guide} />
          <LearnActions cardId={card.id} step={completionStep} />
        </>
      )}

      <StartInterviewFromCard
        cardId={card.id}
        area={card.area}
        title={card.title}
        difficulty={card.difficulty}
        step={starter ? (hasQuestions ? 4 : 3) : completionStep + 1}
      />
    </article>
  );
}
