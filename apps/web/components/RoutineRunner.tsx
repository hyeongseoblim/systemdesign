"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import QuizCard from "@/components/QuizCard";
import { AreaBadge } from "@/components/StudyBadges";
import { AREA_LABELS, stripMd, type CardSummary } from "@/lib/api";
import {
  buildDailyRoutine,
  readDailyStreak,
  recordStudyActivity,
  type DailyRoutinePlan,
  type DailyStreakSummary,
} from "@/lib/dailyRoutine";
import {
  dailyQuizSeed,
  readQuizRecords,
  saveQuizAttempt,
  type QuizEntry,
} from "@/lib/quiz";
import { readStudy, type StudyRecord } from "@/lib/study";
import { getTrackById, readActiveTrackId } from "@/lib/tracks";
import "@/styles/tracks-routine.css";

export interface RoutineRunnerProps {
  cards: CardSummary[];
  quizEntries: QuizEntry[];
}

const REASON_LABELS: Record<DailyRoutinePlan["reason"], string> = {
  continue: "이어 학습",
  review: "복습 추천",
  track: "코스 다음 장",
  fresh: "오늘의 추천",
};

const EMPTY_STREAK: DailyStreakSummary = {
  currentDays: 0,
  bestDays: 0,
  studiedToday: false,
  todayCount: 0,
  totalDays: 0,
  recent7Days: [],
};

export default function RoutineRunner({ cards, quizEntries }: RoutineRunnerProps) {
  const [ready, setReady] = useState(false);
  const [streak, setStreak] = useState<DailyStreakSummary>(EMPTY_STREAK);
  const [plan, setPlan] = useState<DailyRoutinePlan | null>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [finished, setFinished] = useState(false);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [storageError, setStorageError] = useState(false);
  const planBuiltRef = useRef(false);

  useEffect(() => {
    function syncStreak() {
      setStreak(readDailyStreak());
    }

    syncStreak();

    if (!planBuiltRef.current) {
      planBuiltRef.current = true;
      const records: Record<string, StudyRecord> = {};
      for (const card of cards) {
        records[card.id] = readStudy(card.id);
      }
      const quizRecords = readQuizRecords();
      const activeTrack = getTrackById(readActiveTrackId());
      const built = buildDailyRoutine({
        cards,
        records,
        activeTrack,
        quizEntries,
        quizRecords,
        seed: dailyQuizSeed(),
      });
      setPlan(built);
    }

    setReady(true);
    window.addEventListener("study-change", syncStreak);
    window.addEventListener("storage", syncStreak);
    return () => {
      window.removeEventListener("study-change", syncStreak);
      window.removeEventListener("storage", syncStreak);
    };
  }, [cards, quizEntries]);

  const quizCount = plan?.quizzes.length ?? 0;
  const hasCardStep = Boolean(plan?.card);
  const totalSteps = quizCount + (hasCardStep ? 1 : 0);
  const isQuizStep = !finished && stepIndex < quizCount;
  const isCardStep = !finished && hasCardStep && stepIndex === quizCount;
  const currentQuiz = isQuizStep && plan ? plan.quizzes[stepIndex] : undefined;
  const currentSelected =
    currentQuiz && Object.prototype.hasOwnProperty.call(answers, currentQuiz.id)
      ? answers[currentQuiz.id]
      : null;

  const handleSelectOption = useCallback(
    (optionIndex: number) => {
      if (!currentQuiz) return;
      if (Object.prototype.hasOwnProperty.call(answers, currentQuiz.id)) return;

      const { saved } = saveQuizAttempt(
        currentQuiz.id,
        optionIndex,
        currentQuiz.answerIndex,
      );
      const activityResult = recordStudyActivity();
      if (!saved || !activityResult.saved) {
        setStorageError(true);
      }
      setStreak(readDailyStreak());
      setAnswers((prev) => ({ ...prev, [currentQuiz.id]: optionIndex }));
    },
    [answers, currentQuiz],
  );

  const handleCompleteRoutine = useCallback(() => {
    const activityResult = recordStudyActivity();
    if (!activityResult.saved) setStorageError(true);
    setStreak(readDailyStreak());
    setFinished(true);
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  const goNext = useCallback(() => {
    if (stepIndex < totalSteps - 1) {
      setStepIndex((prev) => prev + 1);
      window.scrollTo({ top: 0, behavior: "instant" });
    } else {
      handleCompleteRoutine();
    }
  }, [handleCompleteRoutine, stepIndex, totalSteps]);

  const goPrev = useCallback(() => {
    if (stepIndex === 0) return;
    setStepIndex((prev) => Math.max(0, prev - 1));
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [stepIndex]);

  useEffect(() => {
    if (!isQuizStep) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "TEXTAREA" ||
          target.tagName === "INPUT" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((event.key === "Enter" || event.key === "ArrowRight") && currentSelected !== null) {
        event.preventDefault();
        goNext();
      } else if (event.key === "ArrowLeft" && stepIndex > 0) {
        event.preventDefault();
        goPrev();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentSelected, goNext, goPrev, isQuizStep, stepIndex]);

  const topbar = (
    <div className="routine-topbar">
      <Button
        as={Link}
        href="/"
        variant="ghost"
        size="sm"
        className="app-control"
        label="← 홈으로"
      />
      <span
        className={`routine-streak-pill${streak.currentDays > 0 ? " is-hot" : ""}`}
        aria-live="polite"
      >
        {streak.currentDays > 0 ? `🔥 ${streak.currentDays}일 연속` : "오늘 첫 3분 시작"}
      </span>
    </div>
  );

  if (!ready || !plan) {
    return (
      <div className="routine-shell">
        {topbar}
        <Card className="routine-empty-card">
          <p>오늘의 3분 루틴을 준비하고 있어요...</p>
        </Card>
      </div>
    );
  }

  if (totalSteps === 0) {
    return (
      <div className="routine-shell">
        {topbar}
        <Card className="routine-empty-card">
          <p>지금 바로 풀 수 있는 루틴 항목을 찾지 못했어요.</p>
          <div className="routine-done-actions">
            <Button as={Link} href="/" variant="primary" className="app-control" label="홈으로 돌아가기" />
            <Button as={Link} href="/quiz" variant="secondary" className="app-control" label="퀴즈 로비로 가기" />
          </div>
        </Card>
      </div>
    );
  }

  const correctCount = plan.quizzes.filter(
    (q) => answers[q.id] === q.answerIndex,
  ).length;
  const answeredCount = Object.keys(answers).length;

  if (finished) {
    return (
      <div className="routine-shell">
        {topbar}
        <Card className="deck-card routine-done-card">
          <Badge variant="success" label="오늘의 3분 루틴 완료!" />
          <h1>수고했어요! 오늘의 루틴을 마쳤어요</h1>
          <p className="routine-done-score">
            {quizCount > 0 ? (
              <>
                워밍업 퀴즈 <strong>{correctCount} / {quizCount}</strong> 정답
                {streak.currentDays > 0 ? ` · 현재 ${streak.currentDays}일 연속` : ""}
              </>
            ) : (
              <>오늘의 핵심 학습 기록이 저장됐어요.</>
            )}
          </p>

          {streak.recent7Days.length > 0 && (
            <div className="routine-week-strip" aria-label="최근 7일 학습 기록">
              {streak.recent7Days.map((day) => (
                <div key={day.date} className="routine-day-cell">
                  <span
                    className={`routine-day-dot${day.active ? " is-active" : ""}`}
                    aria-label={`${day.date} (${day.label}) ${day.active ? "학습 완료" : "미학습"}`}
                  >
                    {day.active ? "✓" : ""}
                  </span>
                  <span className="routine-day-label">{day.label}</span>
                </div>
              ))}
            </div>
          )}

          <div className="routine-done-actions">
            <Button
              as={Link}
              href="/"
              variant="primary"
              className="app-control"
              label="홈으로 돌아가기"
            />
            <Button
              as={Link}
              href="/quiz"
              variant="secondary"
              className="app-control"
              label="퀴즈 더 풀기"
            />
          </div>
        </Card>
      </div>
    );
  }

  const areaClass = isQuizStep && currentQuiz
    ? ` a-${currentQuiz.area}`
    : isCardStep && plan.card
      ? ` a-${plan.card.area}`
      : "";

  return (
    <div className={`routine-shell${areaClass}`}>
      {topbar}

      <div className="deck-progress-shell">
        <div
          className="deck-seg-bar"
          role="progressbar"
          aria-label="오늘의 3분 루틴 진행률"
          aria-valuemin={1}
          aria-valuemax={totalSteps}
          aria-valuenow={stepIndex + 1}
        >
          {Array.from({ length: totalSteps }).map((_, i) => {
            const isCurrent = i === stepIndex;
            let statusClass = "";
            if (isCurrent) {
              statusClass = "is-current";
            } else if (i < quizCount) {
              const quiz = plan.quizzes[i];
              const picked = answers[quiz.id];
              if (picked !== undefined) {
                statusClass = picked === quiz.answerIndex ? "is-done" : "is-confused";
              }
            } else if (i < stepIndex) {
              statusClass = "is-done";
            }
            return (
              <button
                key={`routine-step-${i}`}
                type="button"
                aria-label={i < quizCount ? `워밍업 퀴즈 ${i + 1}번` : "오늘의 핵심 카드"}
                className={`deck-seg ${statusClass}`}
                onClick={() => setStepIndex(i)}
              />
            );
          })}
        </div>
        <div className="deck-progress-caption">
          <span className="deck-step-chip">
            {isQuizStep && currentQuiz
              ? `워밍업 퀴즈 ${stepIndex + 1}/${quizCount} · ${AREA_LABELS[currentQuiz.area]}`
              : "오늘의 핵심 카드 1장"}
          </span>
          <span className="deck-progress-stats">
            {quizCount > 0 ? `퀴즈 정답 ${correctCount}/${answeredCount}` : `약 ${plan.estimatedMinutes}분`}
          </span>
        </div>
      </div>

      {isQuizStep && currentQuiz && (
        <>
          <QuizCard
            key={currentQuiz.id}
            quiz={currentQuiz}
            index={stepIndex}
            total={quizCount}
            selectedIndex={currentSelected}
            onSelect={handleSelectOption}
            cardLink={
              currentQuiz.cardId
                ? {
                    href: `/cards/${currentQuiz.cardId}?returnTo=${encodeURIComponent("/routine")}`,
                    title: currentQuiz.cardTitle,
                  }
                : undefined
            }
            storageError={storageError}
          />

          <nav className="deck-dock" aria-label="루틴 이동">
            <Button
              className="app-control deck-dock-prev"
              variant="secondary"
              label="← 이전"
              isDisabled={stepIndex === 0}
              onClick={goPrev}
            />
            <Button
              className="app-control deck-dock-primary"
              variant={currentSelected !== null ? "primary" : "secondary"}
              label={
                currentSelected !== null
                  ? stepIndex === quizCount - 1 && hasCardStep
                    ? "다음 →"
                    : stepIndex === totalSteps - 1
                      ? "완료하기 →"
                      : "다음 →"
                  : "건너뛰기 →"
              }
              onClick={goNext}
            />
          </nav>
        </>
      )}

      {isCardStep && plan.card && (
        <>
          <Card className="deck-card routine-card-preview">
            <div className="routine-card-badges">
              <Badge variant="info" label={REASON_LABELS[plan.reason]} />
              <AreaBadge area={plan.card.area} />
            </div>
            <h2>{plan.card.title}</h2>
            {plan.card.summary && (
              <p className="routine-card-summary">{stripMd(plan.card.summary)}</p>
            )}
            {plan.card.tags.length > 0 && (
              <div className="routine-card-tags">
                {plan.card.tags.slice(0, 4).map((tag) => (
                  <span key={tag} className="routine-card-tag">
                    #{tag}
                  </span>
                ))}
              </div>
            )}
            <div className="routine-card-actions">
              <Button
                as={Link}
                href={`/cards/${plan.card.id}?mode=quick&returnTo=%2Froutine`}
                variant="primary"
                className="app-control"
                label="2분 훑어보기 열기 →"
                onClick={() => {
                  recordStudyActivity();
                }}
              />
              <Button
                variant="secondary"
                className="app-control"
                label="오늘 루틴 완료하기 ✓"
                onClick={handleCompleteRoutine}
              />
            </div>
          </Card>

          <nav className="deck-dock" aria-label="루틴 이동">
            <Button
              className="app-control deck-dock-prev"
              variant="secondary"
              label="← 이전"
              isDisabled={stepIndex === 0}
              onClick={goPrev}
            />
            <Button
              className="app-control deck-dock-primary"
              variant="primary"
              label="오늘 루틴 완료하기 ✓"
              onClick={handleCompleteRoutine}
            />
          </nav>
        </>
      )}
    </div>
  );
}
