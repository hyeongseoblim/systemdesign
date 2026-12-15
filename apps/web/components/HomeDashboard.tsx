"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import InstallApp from "@/components/InstallApp";
import StudyBackupControl from "@/components/StudyBackupControl";
import TrackSelector from "@/components/TrackSelector";
import { AreaBadge, StudyStateBadge } from "@/components/StudyBadges";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { AREA_LABELS, stripMd, type CardSummary, type TopicArea } from "@/lib/api";
import { readDailyStreak, type DailyStreakSummary } from "@/lib/dailyRoutine";
import { AreaIcon } from "@/lib/design";
import { readDiagnosticResult, type DiagnosticResult } from "@/lib/diagnostic";
import { homeLearning, randomRecommendation } from "@/lib/home";
import { readQuizRecords, readQuizStreak } from "@/lib/quiz";
import { STARTER_LESSONS } from "@/lib/starterPath";
import {
  computeTrackProgress,
  getTrackById,
  readActiveTrackId,
  writeActiveTrackId,
  type TrackId,
} from "@/lib/tracks";
import { needsReview, type DeckSummary, type StudyRecord } from "@/lib/study";
import "@/styles/tracks-routine.css";

const TOPIC_HINTS: Record<TopicArea, string> = {
  SYSTEM_DESIGN: "분산 시스템 · 확장성 · 일관성",
  LOGISTICS: "주문 · 재고 · 배송 · 풀필먼트",
  BACKEND_DEV: "API · 동시성 · 테스트",
  BACKEND_ARCHITECTURE: "MSA · 이벤트 · 서비스 경계",
  DATABASE: "인덱스 · 트랜잭션 · 저장소",
  INFRA: "컨테이너 · Kubernetes · 운영",
  CS: "네트워크 · 메모리 · 운영체제",
  AI: "LLM · RAG · 평가 · 에이전트",
};

export default function HomeDashboard({ cards, records, decks = {}, ready, loading, error, cardHref, rememberPosition }: {
  cards: CardSummary[]; records: Record<string, StudyRecord>; decks?: Record<string, DeckSummary | undefined>;
  ready: boolean; loading: boolean; error: boolean;
  cardHref: (id: string) => string; rememberPosition: () => void;
}) {
  const state = homeLearning(cards, records);
  const [randomId, setRandomId] = useState<string>();
  const [quizSummary, setQuizSummary] = useState<{ solved: number; wrong: number; streak: number } | null>(null);
  const [activeTrackId, setActiveTrackId] = useState<TrackId | null>(null);
  const [dailyStreak, setDailyStreak] = useState<DailyStreakSummary | null>(null);
  const [diagnosticResult, setDiagnosticResult] = useState<DiagnosticResult | null>(null);
  const randomCard = cards.find(card => card.id === randomId);

  useEffect(() => {
    function refreshHomeMeta() {
      const recs = Object.values(readQuizRecords());
      const st = readQuizStreak();
      setQuizSummary({
        solved: recs.length,
        wrong: recs.filter((r) => !r.correct).length,
        streak: st.current,
      });
      setActiveTrackId(readActiveTrackId());
      setDailyStreak(readDailyStreak());
      setDiagnosticResult(readDiagnosticResult());
    }
    refreshHomeMeta();
    window.addEventListener("study-change", refreshHomeMeta);
    window.addEventListener("storage", refreshHomeMeta);
    return () => {
      window.removeEventListener("study-change", refreshHomeMeta);
      window.removeEventListener("storage", refreshHomeMeta);
    };
  }, []);
  const settled = ready && !loading && !error;
  const activeTrack = getTrackById(activeTrackId);
  const trackProgress = activeTrack ? computeTrackProgress(activeTrack, cards, records) : undefined;
  const trackOverride =
    activeTrack && trackProgress?.nextCard && state.action !== "continue"
      ? trackProgress.nextCard
      : undefined;
  const effectivePrimary = trackOverride ?? state.primary;
  const effectiveAction = trackOverride
    ? needsReview(records[trackOverride.id] ?? {})
      ? "review"
      : "track"
    : state.action;
  const primaryTitle = effectiveAction === "continue"
    ? "이어서 학습"
    : effectiveAction === "review"
      ? "지금 복습할 한 장"
      : effectiveAction === "track" && activeTrack && trackProgress
        ? `${activeTrack.title} · ${trackProgress.doneCount}/${trackProgress.total}`
        : effectiveAction === "starter"
          ? "첫 학습 시작하기"
          : "다음 학습";

  function lessonCard(card: CardSummary, label?: string) {
    const record = records[card.id] ?? {};
    const deck = decks[card.id];
    const review = record.mastery === "review" || record.mastery === "hint";
    const starterLesson = label ? STARTER_LESSONS.find(lesson => lesson.slug === card.slug) : undefined;
    const summary = starterLesson?.takeaway ?? (card.summary ? stripMd(card.summary) : "");
    return (
      <Link key={card.id} href={cardHref(card.id)} onClick={rememberPosition} className={`home-lesson-link a-${card.area}`}>
        <Card className="home-lesson-card">
          <div className="home-lesson-top">
            <AreaBadge area={card.area} />
            {label && !review && !record.done && !record.read
              ? <Badge variant="neutral" label={label} />
              : <StudyStateBadge review={review} done={!!record.done} read={!!record.read} />}
          </div>
          <h3>{starterLesson?.label ?? card.title}</h3>
          {summary && summary !== card.title && <p>{summary}</p>}
          {deck && !record.done && (
            <div className="card-deck-progress">
              <div className="card-deck-bar">
                <span style={{ width: `${Math.max(8, Math.round((deck.completedCount / Math.max(1, deck.totalSteps)) * 100))}%` }} />
              </div>
              <span>{deck.stepIndex + 1}/{deck.totalSteps} 스텝</span>
            </div>
          )}
          <div className="home-lesson-bottom">
            <span>{review || record.done ? "다시 학습하기" : record.read ? "이어서 학습하기" : "학습 시작하기"}</span>
            <span aria-hidden="true">↗</span>
          </div>
        </Card>
      </Link>
    );
  }

  const starters = STARTER_LESSONS.map((lesson, i) => {
    const card = cards.find((item) => item.slug === lesson.slug);
    return card ? lessonCard(card, `시작 ${i + 1}`) : null;
  });

  const primary = ready && (settled || effectiveAction === "continue" || effectivePrimary?.slug === STARTER_LESSONS[0].slug)
    ? effectivePrimary
    : undefined;
  const primaryStarter = STARTER_LESSONS.find(lesson => lesson.slug === primary?.slug);
  const primaryDeck = primary ? decks[primary.id] : undefined;
  const primaryHref = primary ? `${cardHref(primary.id)}${effectiveAction === "continue" ? "#resume" : ""}` : "/?view=explore";
  const primaryLabel = !primary
    ? "전체 카드 보기"
    : effectiveAction === "continue"
      ? "이어서 학습하기"
      : effectiveAction === "review"
        ? "한 장 복습하기"
        : effectiveAction === "track"
          ? "코스 다음 장 시작하기"
          : "이 한 장 시작하기";

  return (
    <div className="home-dashboard">
      <header className="home-heading">
        <h2>오늘의 학습</h2>
        {dailyStreak && dailyStreak.currentDays > 0 && (
          <span className="home-streak-pill" aria-label={`연속 학습 ${dailyStreak.currentDays}일`}>
            🔥 {dailyStreak.currentDays}일 연속
          </span>
        )}
      </header>

      <section className="home-focus" aria-label="지금 학습할 한 장" aria-busy={!primary && (!ready || loading)}>
        <Card className="home-focus-card">
          {loading && !error && (
            <div className="inline-loading-bar home-focus-loading" aria-hidden="true">
              <span />
            </div>
          )}
          <div className="home-focus-caption">
            <Badge
              variant={primary ? (effectiveAction === "review" ? "warning" : "info") : error ? "error" : "neutral"}
              label={primary ? primaryTitle : error ? "목록을 다시 확인해 주세요" : "학습 준비 중"}
            />
            <span>{primary ? AREA_LABELS[primary.area] : "내 학습 기록 확인"}</span>
          </div>
          <h3>
            {primary
              ? primaryStarter?.label ?? primary.title
              : error
                ? "목록 일부를 불러오지 못했어요"
                : "나에게 맞는 한 장을 찾고 있어요"}
          </h3>
          <p>
            {primary
              ? primaryStarter?.takeaway ?? stripMd(primary.summary ?? primary.title)
              : error
                ? "아래의 다시 시도를 누르거나 전체 카드에서 골라보세요."
                : settled
                  ? "관심 있는 주제를 골라 오늘의 학습을 시작해 보세요."
                  : "이전에 읽던 카드와 복습 기록을 확인합니다."}
          </p>
          <div className="home-focus-footer">
            <span>
              {primaryDeck && effectiveAction === "continue"
                ? `${primaryDeck.stepIndex + 1}/${primaryDeck.totalSteps} 스텝 진행 중${primaryDeck.confusedCount > 0 ? ` · 헷갈림 ${primaryDeck.confusedCount}` : ""}`
                : <>2분 요약 <b aria-hidden="true">→</b> 스텝 학습 <b aria-hidden="true">→</b> 마무리</>}
            </span>
            <Button
              as={Link}
              href={primaryHref}
              onClick={rememberPosition}
              className="app-control home-focus-cta"
              label={primaryLabel}
              variant="primary"
              size="lg"
              endContent={<span aria-hidden="true">→</span>}
            />
          </div>
        </Card>
      </section>

      <div className="home-utility-bar">
        <form action="/" className="home-search" role="search">
          <input type="hidden" name="view" value="explore" />
          <label htmlFor="home-search" className="sr-only">배우고 싶은 주제 찾기</label>
          <input id="home-search" name="q" type="search" placeholder="배우고 싶은 주제 검색" />
          <button type="submit" aria-label="검색">→</button>
        </form>
        <nav className="home-metrics" aria-label="학습 현황">
          <Link href="/?view=explore&study=complete">완료 <strong>{settled ? state.completeCount : "—"}</strong></Link>
          <Link href="/?view=review">복습 <strong>{settled ? state.review.length : "—"}</strong></Link>
          <Link href="/?view=explore">전체 카드 <strong>{settled ? cards.length : "—"}</strong></Link>
        </nav>
      </div>

      <section className="home-quiz-banner" aria-label="오늘의 3분 루틴과 퀴즈">
        <Card className="home-quiz-card">
          <div className="home-quiz-copy">
            <div className="home-quiz-badges">
              <Badge variant="info" label="오늘의 3분 루틴" />
              {dailyStreak && dailyStreak.currentDays > 0 && (
                <span className="quiz-streak-pill">🔥 {dailyStreak.currentDays}일 연속</span>
              )}
              {quizSummary && quizSummary.streak >= 2 && (
                <span className="quiz-streak-pill">⚡ {quizSummary.streak}연속 정답</span>
              )}
              {quizSummary && quizSummary.wrong > 0 && (
                <span className="home-quiz-wrong-note">오답 {quizSummary.wrong}개</span>
              )}
            </div>
            <h2>부담 없이 3분만, 퀴즈 3문제 + 핵심 1장</h2>
            <p>워밍업 퀴즈 3문제와 추천 카드 핵심 요약으로 이동 중에도 가볍게 감각을 유지해 보세요.</p>
          </div>
          <div className="home-quiz-actions">
            <Button
              as={Link}
              href="/routine"
              className="app-control"
              variant="primary"
              label="오늘의 3분 루틴 →"
            />
            <Button
              as={Link}
              href="/quiz?start=daily"
              className="app-control"
              variant="secondary"
              label="오늘의 10문제 →"
            />
            {quizSummary && quizSummary.wrong > 0 && (
              <Button
                as={Link}
                href="/quiz?start=wrong"
                className="app-control"
                variant="ghost"
                label={`오답 ${quizSummary.wrong}문제`}
              />
            )}
          </div>
        </Card>
      </section>

      <section className="home-diagnostic-banner" aria-label="3분 백엔드 실력 진단">
        <Card className="home-diagnostic-card">
          <div className="home-diagnostic-copy">
            <div className="home-quiz-badges">
              <Badge
                variant={diagnosticResult ? (diagnosticResult.overallPct >= 80 ? "success" : "info") : "neutral"}
                label={diagnosticResult ? `진단 점수 ${diagnosticResult.overallPct}%` : "3분 실력 진단"}
              />
              {diagnosticResult && diagnosticResult.weakAreas.length > 0 && (
                <span className="home-diag-weak">
                  보완 추천: {diagnosticResult.weakAreas.map((area) => AREA_LABELS[area]).join(" · ")}
                </span>
              )}
            </div>
            <h2>
              {diagnosticResult
                ? "내 백엔드 영역별 준비도 리포트"
                : "어디서부터 시작할지 막막하다면?"}
            </h2>
            <p>
              {diagnosticResult
                ? diagnosticResult.recommendedTrackReason
                : "8개 영역 실전 시나리오 8문항을 3분 만에 풀고 약점과 맞춤 코스를 찾아보세요."}
            </p>
          </div>
          <div className="home-diagnostic-actions">
            <Button
              as={Link}
              href="/diagnostic"
              className="app-control"
              variant="secondary"
              label={diagnosticResult ? "진단 리포트 보기 →" : "3분 실력 진단 시작 →"}
            />
          </div>
        </Card>
      </section>

      {settled && (
        <TrackSelector
          cards={cards}
          records={records}
          activeTrackId={activeTrackId}
          onSelectTrack={(id) => {
            writeActiveTrackId(id);
            setActiveTrackId(id);
          }}
          onClearTrack={() => {
            writeActiveTrackId(null);
            setActiveTrackId(null);
          }}
          cardHref={cardHref}
          rememberPosition={rememberPosition}
        />
      )}

      {settled && !state.started && !activeTrackId && (
        <section aria-label="초기 학습 안내">
          <div className="home-section-title">
            <h2>처음이라면, 이 5장부터</h2>
            <span>순서대로 한 장씩</span>
          </div>
          <Card className="starter-route-card">
            <ol className="starter-route-list">
              {STARTER_LESSONS.map((lesson, i) => {
                const card = cards.find(item => item.slug === lesson.slug);
                return card ? (
                  <li key={lesson.slug}>
                    <Link href={cardHref(card.id)} onClick={rememberPosition}>
                      <span className="starter-route-number">{i + 1}</span>
                      <span>{lesson.label}</span>
                      <span>{i === 0 ? "여기서 시작 →" : "읽어보기 →"}</span>
                    </Link>
                  </li>
                ) : null;
              })}
            </ol>
          </Card>
        </section>
      )}

      {settled && state.review.length > 0 && (
        <section aria-label="다시 떠올려 볼 카드">
          <div className="home-section-title">
            <h2>다시 떠올려 볼 카드</h2>
            <Button as={Link} href="/?view=review" variant="ghost" size="sm" label="모두 보기 →" />
          </div>
          <div className="home-lesson-grid">
            {state.review.slice(0, 3).map(card => lessonCard(card))}
          </div>
        </section>
      )}

      {settled && state.started && (
        <details className="home-starter-archive">
          <summary>
            처음 5장 이어보기
            <span>{state.starterDone}/{STARTER_LESSONS.length} 완료</span>
          </summary>
          <div className="home-lesson-grid">{starters}</div>
        </details>
      )}

      <section className="home-topics" aria-label="주제별 카테고리">
        <div className="home-section-title">
          <h2>주제별 탐색</h2>
          <Button as={Link} href="/?view=explore" variant="ghost" size="sm" label="전체 보기 →" />
        </div>
        <div className="home-area-grid">
          {(Object.keys(AREA_LABELS) as TopicArea[]).map(area => (
            <Link key={area} className={`home-area-link a-${area}`} href={`/?view=explore&area=${area}`}>
              <Card className="home-area">
                <div className="home-area-title">
                  <AreaIcon area={area} size={16} />
                  <strong>{AREA_LABELS[area]}</strong>
                  <span aria-hidden="true">↗</span>
                </div>
                <p>{TOPIC_HINTS[area]}</p>
                <span className="home-area-count">
                  {settled ? `${cards.filter(card => card.area === area).length}개 카드` : "카드 탐색"}
                </span>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      {settled && (
        <section aria-label="랜덤 학습 추천">
          <Card className="home-random-card">
            <div className="home-random-head">
              <div>
                <h2>새로운 주제를 만나고 싶다면</h2>
                <p>아직 읽지 않은 카드부터 골라드려요.</p>
              </div>
              <Button
                className="app-control"
                variant="secondary"
                label={randomCard ? "다시 추천" : "랜덤으로 한 장 추천"}
                isDisabled={!cards.length}
                onClick={() => setRandomId(randomRecommendation(cards, records, randomId)?.id)}
              />
            </div>
            <div aria-live="polite" aria-atomic="true">
              {randomCard && <div className="home-random-result">{lessonCard(randomCard)}</div>}
            </div>
          </Card>
        </section>
      )}

      <footer className="home-footer">
        <InstallApp />
        <StudyBackupControl />
        <p className="home-storage-note">학습 기록은 이 브라우저에 저장돼요. 잠깐 멈춰도 다음에 이어갈 수 있어요.</p>
      </footer>
    </div>
  );
}
