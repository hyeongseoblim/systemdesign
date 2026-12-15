"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkCjkFriendly from "remark-cjk-friendly";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { doneKey, readKey, type CardDetail, type CardSummary, type QuestionItem } from "@/lib/api";
import { recordStudyActivity } from "@/lib/dailyRoutine";
import {
  buildCardDeck,
  buildStarterDeck,
  deckProgressKey,
  formatDurationLabel,
  parseDeckProgress,
  resolveInitialStepIndex,
  type DeckStep,
  type DeckViewMode,
} from "@/lib/deck";
import { extractQuickBite } from "@/lib/quickBite";
import {
  readQuizRecords,
  saveQuizAttempt,
  type QuizQuestion,
} from "@/lib/quiz";
import type { StarterLesson } from "@/lib/starterPath";
import { getTrackById, readActiveTrackId } from "@/lib/tracks";
import {
  MASTERY_LABELS,
  masteryKey,
  parseChecklist,
  readStorage,
  readStudy,
  writeStorage,
  type Mastery,
} from "@/lib/study";
import CardBody from "./CardBody";
import { StarterExampleCard } from "./DetailChrome";
import LearnActions from "./LearnActions";
import LearningDock from "./LearningDock";
import QuestionAnswers, { type AnswerGuide } from "./QuestionAnswers";
import QuickBiteView from "./QuickBiteView";
import QuickQuestion from "./QuickQuestion";
import QuizCard from "./QuizCard";
import ReadingProgress from "./ReadingProgress";
import RecallInput from "./RecallInput";
import RelatedCards from "./RelatedCards";
import StartInterviewFromCard from "./StartInterviewFromCard";

interface StepDeckProps {
  card: CardDetail;
  backHref: string;
  outline: { title: string; id: string }[];
  guide?: AnswerGuide;
  starter?: StarterLesson;
  quizzes?: QuizQuestion[];
  relatedCards?: CardSummary[];
  initialQuickBite?: boolean;
}

export default function StepDeck({
  card,
  backHref,
  outline,
  guide,
  starter,
  quizzes = [],
  relatedCards = [],
  initialQuickBite = false,
}: StepDeckProps) {
  const fullDeck = useMemo(
    () => buildCardDeck(card.contentMd, card.questions, card.title, quizzes),
    [card.contentMd, card.questions, card.title, quizzes],
  );
  const quickBite = useMemo(
    () => extractQuickBite(card, quizzes, guide),
    [card, guide, quizzes],
  );
  const starterDeck = useMemo(() => (starter ? buildStarterDeck(starter) : null), [starter]);

  const [viewMode, setViewMode] = useState<DeckViewMode>(initialQuickBite ? "quick" : "step");
  const [activeTrackTitle, setActiveTrackTitle] = useState<string | undefined>(undefined);
  const [starterDeep, setStarterDeep] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [completedIds, setCompletedIds] = useState<Set<string>>(() => new Set());
  const [confusedIds, setConfusedIds] = useState<Set<string>>(() => new Set());
  const [answeredIds, setAnsweredIds] = useState<Set<string>>(() => new Set());
  const [quizSelections, setQuizSelections] = useState<Record<string, number>>({});
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [mastery, setMastery] = useState<Mastery>();
  const [storageError, setStorageError] = useState(false);
  const [ready, setReady] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const activeDeck = starter && !starterDeep && starterDeck ? starterDeck : fullDeck;
  const steps = activeDeck.steps;
  const safeIndex = Math.min(Math.max(0, stepIndex), Math.max(0, steps.length - 1));
  const currentStep = steps[safeIndex] ?? steps[0];

  const persist = useCallback(
    (next: {
      stepIndex: number;
      completedIds: Set<string>;
      confusedIds: Set<string>;
      viewMode: DeckViewMode;
      starterDeep: boolean;
      targetSteps: DeckStep[];
    }) => {
      const clamped = Math.min(Math.max(0, next.stepIndex), Math.max(0, next.targetSteps.length - 1));
      const target = next.targetSteps[clamped];
      if (!target) return;
      const payload = {
        stepId: target.id,
        stepIndex: clamped,
        totalSteps: next.targetSteps.length,
        completedIds: [...next.completedIds],
        confusedIds: [...next.confusedIds],
        viewMode: next.viewMode,
        starterDeep: next.starterDeep,
      };
      const ok = writeStorage(deckProgressKey(card.id), JSON.stringify(payload), false);
      if (!ok) setStorageError(true);
      const legacyAnchor =
        target.kind === "concept"
          ? target.sectionAnchor
          : target.kind === "quiz" || target.kind === "question" || target.kind === "starter-question"
            ? "questions"
            : target.kind === "summary"
              ? "complete"
              : "reading";
      writeStorage(`jobStudy::position::${card.id}`, legacyAnchor, false);
    },
    [card.id],
  );

  useEffect(() => {
    function syncQuizSelections() {
      const storedQuizRecs = readQuizRecords();
      const nextSelections: Record<string, number> = {};
      for (const q of quizzes) {
        if (storedQuizRecs[q.id]) {
          nextSelections[q.id] = storedQuizRecs[q.id].selectedIndex;
        }
      }
      setQuizSelections(nextSelections);
    }

    function refreshStudy() {
      const record = readStudy(card.id);
      setDone(!!record.done);
      setMastery(record.mastery);
      const track = getTrackById(readActiveTrackId());
      setActiveTrackTitle(track && track.slugs.includes(card.slug) ? track.title : undefined);
      syncQuizSelections();
    }
    refreshStudy();
    const readOk = writeStorage(readKey(card.id), new Date().toISOString());
    if (!readOk) setStorageError(true);

    // 답변 상태 복원
    const storedAnswered = new Set<string>();
    for (const q of card.questions) {
      if ((readStorage(`jobStudy::ans::${card.id}::${q.id}`) ?? "").trim()) {
        storedAnswered.add(q.id);
      }
    }
    if (starter && (readStorage(`jobStudy::quick::${card.id}`) ?? "").trim()) {
      storedAnswered.add("starter-quick");
    }
    setAnsweredIds(storedAnswered);

    // 스텝 진행 상태 복원
    const saved = parseDeckProgress(readStorage(deckProgressKey(card.id)));
    const legacySection = readStorage(`jobStudy::position::${card.id}`);
    const restoredDeep = saved?.starterDeep ?? false;
    const hash = typeof window !== "undefined" ? window.location.hash.replace(/^#/, "") : "";
    const restoredMode: DeckViewMode = initialQuickBite
      ? "quick"
      : hash && hash !== "resume"
        ? "step"
        : (saved?.viewMode ?? "step");
    const initialDeck = starter && !restoredDeep && starterDeck ? starterDeck : fullDeck;

    let initialIndex = resolveInitialStepIndex(initialDeck.steps, saved, legacySection);
    if (hash && hash !== "resume") {
      const hashIdx = resolveInitialStepIndex(initialDeck.steps, null, hash);
      if (hashIdx >= 0) initialIndex = hashIdx;
    }

    setStarterDeep(restoredDeep);
    setViewMode(restoredMode);
    setCompletedIds(new Set(saved?.completedIds ?? []));
    setConfusedIds(new Set(saved?.confusedIds ?? []));
    setStepIndex(initialIndex);
    setReady(true);

    window.addEventListener("study-change", refreshStudy);
    window.addEventListener("storage", refreshStudy);
    return () => {
      window.removeEventListener("study-change", refreshStudy);
      window.removeEventListener("storage", refreshStudy);
    };
  }, [card.id, card.questions, card.slug, fullDeck, initialQuickBite, quizzes, starter, starterDeck]);

  const scrollStageToTop = useCallback(() => {
    requestAnimationFrame(() => {
      const el = stageRef.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY - 78;
      if (window.scrollY > Math.max(0, top)) {
        window.scrollTo({ top: Math.max(0, top), behavior: "instant" });
      }
    });
  }, []);

  const goToStep = useCallback(
    (nextIndex: number) => {
      const clamped = Math.min(Math.max(0, nextIndex), steps.length - 1);
      setStepIndex(clamped);
      setDrawerOpen(false);
      persist({
        stepIndex: clamped,
        completedIds,
        confusedIds,
        viewMode,
        starterDeep,
        targetSteps: steps,
      });
      scrollStageToTop();
    },
    [completedIds, confusedIds, persist, scrollStageToTop, starterDeep, steps, viewMode],
  );

  const advanceWithStatus = useCallback(
    (status: "completed" | "confused") => {
      if (!currentStep) return;
      const nextCompleted = new Set(completedIds);
      const nextConfused = new Set(confusedIds);
      if (status === "confused") {
        nextConfused.add(currentStep.id);
        nextCompleted.delete(currentStep.id);
      } else {
        nextCompleted.add(currentStep.id);
        nextConfused.delete(currentStep.id);
      }
      const nextIndex = Math.min(steps.length - 1, safeIndex + 1);
      setCompletedIds(nextCompleted);
      setConfusedIds(nextConfused);
      setStepIndex(nextIndex);
      setDrawerOpen(false);
      persist({
        stepIndex: nextIndex,
        completedIds: nextCompleted,
        confusedIds: nextConfused,
        viewMode,
        starterDeep,
        targetSteps: steps,
      });
      scrollStageToTop();
    },
    [completedIds, confusedIds, currentStep, persist, safeIndex, scrollStageToTop, starterDeep, steps, viewMode],
  );

  const switchViewMode = useCallback(
    (nextMode: DeckViewMode) => {
      setViewMode(nextMode);
      setDrawerOpen(false);
      persist({
        stepIndex: safeIndex,
        completedIds,
        confusedIds,
        viewMode: nextMode,
        starterDeep,
        targetSteps: steps,
      });
    },
    [completedIds, confusedIds, persist, safeIndex, starterDeep, steps],
  );

  const switchStarterTrack = useCallback(
    (deep: boolean) => {
      const nextDeck = starter && !deep && starterDeck ? starterDeck : fullDeck;
      setStarterDeep(deep);
      setStepIndex(0);
      setDrawerOpen(false);
      persist({
        stepIndex: 0,
        completedIds,
        confusedIds,
        viewMode: "step",
        starterDeep: deep,
        targetSteps: nextDeck.steps,
      });
      scrollStageToTop();
    },
    [completedIds, confusedIds, fullDeck, persist, scrollStageToTop, starter, starterDeck],
  );

  // 키보드 좌우 화살표 지원 (입력 중 제외)
  useEffect(() => {
    if (viewMode !== "step") return;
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
      if (event.key === "ArrowLeft" && safeIndex > 0) {
        event.preventDefault();
        goToStep(safeIndex - 1);
      } else if (event.key === "ArrowRight" && safeIndex < steps.length - 1) {
        event.preventDefault();
        goToStep(safeIndex + 1);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goToStep, safeIndex, steps.length, viewMode]);

  function rateMastery(value: Mastery | undefined) {
    if (!writeStorage(masteryKey(card.id), value ?? null)) {
      setStorageError(true);
      return;
    }
    setMastery(value);
    setStorageError(false);
  }

  function toggleDone() {
    const nextDone = !done;
    if (!writeStorage(doneKey(card.id), nextDone ? new Date().toISOString() : null)) {
      setStorageError(true);
      return;
    }
    if (nextDone) recordStudyActivity();
    setDone(nextDone);
    setStorageError(false);
  }

  function handleTouchStart(event: React.TouchEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement | null;
    if (target?.closest(".table-wrap, .codeblock, textarea, input, .diagram-shell")) {
      touchStartRef.current = null;
      return;
    }
    const touch = event.touches[0];
    if (touch) touchStartRef.current = { x: touch.clientX, y: touch.clientY };
  }

  function handleTouchEnd(event: React.TouchEvent<HTMLDivElement>) {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start) return;
    const touch = event.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 64 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx < 0 && safeIndex < steps.length - 1) {
      goToStep(safeIndex + 1);
    } else if (dx > 0 && safeIndex > 0) {
      goToStep(safeIndex - 1);
    }
  }

  const handleQuizSelect = useCallback(
    (stepId: string, quiz: QuizQuestion, optionIndex: number) => {
      setQuizSelections((prev) => ({ ...prev, [quiz.id]: optionIndex }));
      const { saved } = saveQuizAttempt(quiz.id, optionIndex, quiz.answerIndex);
      if (!saved) setStorageError(true);
      else recordStudyActivity();
      const isCorrect = optionIndex === quiz.answerIndex;
      const nextCompleted = new Set(completedIds);
      const nextConfused = new Set(confusedIds);
      if (isCorrect) {
        nextCompleted.add(stepId);
        nextConfused.delete(stepId);
      } else {
        nextConfused.add(stepId);
        nextCompleted.delete(stepId);
      }
      setCompletedIds(nextCompleted);
      setConfusedIds(nextConfused);
      persist({
        stepIndex: safeIndex,
        completedIds: nextCompleted,
        confusedIds: nextConfused,
        viewMode,
        starterDeep,
        targetSteps: steps,
      });
    },
    [completedIds, confusedIds, persist, safeIndex, starterDeep, steps, viewMode],
  );

  const handleQuizRetry = useCallback((quizId: string) => {
    setQuizSelections((prev) => {
      const next = { ...prev };
      delete next[quizId];
      return next;
    });
  }, []);

  const learnableSteps = steps.filter((s) => s.kind !== "summary");
  const completedCount = learnableSteps.filter((s) => completedIds.has(s.id)).length;
  const confusedSteps = learnableSteps
    .map((s, idx) => ({ step: s, idx }))
    .filter(({ step }) => confusedIds.has(step.id));
  const isStarterCompact = !!(starter && !starterDeep);
  const hasQuizSteps = !isStarterCompact && activeDeck.quizCount > 0;
  const correctQuizzesInDeck = hasQuizSteps
    ? quizzes.filter((q) => quizSelections[q.id] === q.answerIndex).length
    : 0;
  const totalQuestionsInDeck = isStarterCompact ? 1 : card.questions.length;
  const answeredInDeck = isStarterCompact
    ? answeredIds.has("starter-quick")
      ? 1
      : 0
    : card.questions.filter((q) => answeredIds.has(q.id)).length;
  const completionStep = card.questions.length > 0 ? 3 : 2;

  return (
    <div className="deck-root">
      <div className="deck-mode-bar" role="region" aria-label="학습 방식 전환">
        <div className="deck-mode-tabs" role="tablist" aria-label="보기 모드">
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "quick"}
            className={`deck-mode-tab ${viewMode === "quick" ? "is-active" : ""}`}
            onClick={() => switchViewMode("quick")}
          >
            2분 요약
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "step"}
            className={`deck-mode-tab ${viewMode === "step" ? "is-active" : ""}`}
            onClick={() => switchViewMode("step")}
          >
            스텝 학습
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "full"}
            className={`deck-mode-tab ${viewMode === "full" ? "is-active" : ""}`}
            onClick={() => switchViewMode("full")}
          >
            전체 보기
          </button>
        </div>

        {viewMode === "step" && (
          <div className="deck-mode-meta">
            {starter && (
              <button
                type="button"
                className="deck-track-btn"
                onClick={() => switchStarterTrack(!starterDeep)}
              >
                {starterDeep ? "짧은 시작 보기" : `심화 ${fullDeck.steps.length - 1}스텝`}
              </button>
            )}
            <button
              type="button"
              className="deck-map-toggle"
              aria-expanded={drawerOpen}
              aria-controls="deck-step-drawer"
              onClick={() => setDrawerOpen((v) => !v)}
            >
              목차 {safeIndex + 1}/{steps.length} {drawerOpen ? "▴" : "▾"}
            </button>
          </div>
        )}
      </div>

      {viewMode === "quick" ? (
        <div className="deck-quick-wrap">
          <QuickBiteView
            cardId={card.id}
            cardTitle={card.title}
            summary={quickBite}
            fullStepCount={fullDeck.steps.length - 1}
            done={done}
            onToggleDone={toggleDone}
            onSwitchToDeep={() => switchViewMode("step")}
          />
          <RelatedCards
            cards={relatedCards}
            currentTrackTitle={activeTrackTitle}
            returnTo={backHref}
          />
        </div>
      ) : viewMode === "step" ? (
        <>
          {!isStarterCompact && steps.length >= 8 && !done && safeIndex === 0 && (
            <div className="deck-quick-nudge">
              <span>⚡ {steps.length}스텝이 부담스럽다면 핵심 3포인트만 먼저 훑어볼 수 있어요.</span>
              <button
                type="button"
                className="deck-quick-nudge-btn"
                onClick={() => switchViewMode("quick")}
              >
                2분 요약 보기 →
              </button>
            </div>
          )}
          <div className="deck-progress-shell" ref={stageRef}>
            <div
              className="deck-seg-bar"
              role="progressbar"
              aria-label="스텝 학습 진행률"
              aria-valuemin={1}
              aria-valuemax={steps.length}
              aria-valuenow={safeIndex + 1}
            >
              {steps.map((step, i) => {
                const isCurrent = i === safeIndex;
                const isConfused = confusedIds.has(step.id);
                const isDone = completedIds.has(step.id) || (step.kind === "summary" && done);
                const isQuiz =
                  step.kind === "quiz" ||
                  step.kind === "question" ||
                  step.kind === "starter-question";
                return (
                  <button
                    key={step.id}
                    type="button"
                    aria-label={`${i + 1}번째 스텝: ${step.title}`}
                    aria-current={isCurrent ? "step" : undefined}
                    title={`${i + 1}. ${step.title}`}
                    className={`deck-seg ${isQuiz ? "is-quiz" : ""} ${
                      isCurrent ? "is-current" : isConfused ? "is-confused" : isDone ? "is-done" : ""
                    }`}
                    onClick={() => goToStep(i)}
                  />
                );
              })}
            </div>

            <div className="deck-progress-caption">
              <span
                className={`deck-step-chip ${
                  currentStep.kind === "quiz" ||
                  currentStep.kind === "question" ||
                  currentStep.kind === "starter-question"
                    ? "is-quiz"
                    : currentStep.kind === "summary"
                      ? "is-summary"
                      : ""
                }`}
              >
                {currentStep.badge}
              </span>
              <span className="deck-progress-stats">
                {currentStep.kind === "concept"
                  ? formatDurationLabel(currentStep.estimatedSeconds)
                  : `${completedCount}/${learnableSteps.length} 스텝 체크`}
              </span>
            </div>

            {drawerOpen && (
              <nav id="deck-step-drawer" className="deck-drawer" aria-label="스텝 목차">
                <ol className="deck-drawer-list">
                  {steps.map((step, i) => {
                    const isConfused = confusedIds.has(step.id);
                    const isDone = completedIds.has(step.id);
                    const isQuiz =
                      step.kind === "quiz" ||
                      step.kind === "question" ||
                      step.kind === "starter-question";
                    const marker = isConfused ? "!" : isDone ? "✓" : isQuiz ? "Q" : String(i + 1);
                    return (
                      <li key={step.id}>
                        <button
                          type="button"
                          className={`deck-drawer-item ${i === safeIndex ? "is-current" : ""} ${
                            isConfused ? "is-confused" : isDone ? "is-done" : ""
                          }`}
                          onClick={() => goToStep(i)}
                        >
                          <span className="deck-drawer-marker" aria-hidden="true">
                            {marker}
                          </span>
                          <span className="deck-drawer-label">
                            {step.kind === "concept" && step.parentTitle ? (
                              <small>{step.parentTitle}</small>
                            ) : null}
                            {step.title}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </nav>
            )}
          </div>

          <section
            className="deck-stage"
            aria-label={currentStep.title}
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            {currentStep.kind === "starter-concept" && (
              <Card className="deck-card starter-lesson">
                <header className="deck-card-head">
                  <h2>{currentStep.title}</h2>
                  <p>처음에는 전체 내용을 외울 필요 없어요. 핵심 한 줄만 잡고 넘어가요.</p>
                </header>
                <p className="starter-takeaway">{currentStep.lesson.takeaway}</p>
                <p className="starter-explanation">{currentStep.lesson.explanation}</p>
                <StarterExampleCard example={currentStep.lesson.example} />
              </Card>
            )}

            {currentStep.kind === "starter-question" && (
              <Card className="deck-card qcard recall-card">
                <header className="deck-card-head">
                  <h2>{currentStep.title}</h2>
                  <p>먼저 내 생각을 짧게 적고, 예시 답과 비교해 보세요.</p>
                </header>
                <p className="quick-question-prompt">{currentStep.lesson.question}</p>
                <RecallInput
                  storageKey={`jobStudy::quick::${card.id}`}
                  label="떠올린 답변"
                  onStoredChange={(value, success) => {
                    if (!success) return;
                    setAnsweredIds((prev) => {
                      const next = new Set(prev);
                      if (value.trim()) next.add("starter-quick");
                      else next.delete("starter-quick");
                      return next;
                    });
                  }}
                />
                <details className="answer-guide">
                  <summary>예시 답과 비교하기</summary>
                  <div className="quick-answer">
                    <strong>예시 답</strong>
                    <p>{currentStep.lesson.answer}</p>
                    <strong>왜 이렇게 답할까요?</strong>
                    <p>{currentStep.lesson.answerExplanation}</p>
                    <p className="hint">내가 떠올린 답과 어떤 점이 같고 다른지 비교해 보세요.</p>
                  </div>
                </details>
              </Card>
            )}

            {currentStep.kind === "concept" && (
              <Card className="deck-card deck-concept-card" key={currentStep.id}>
                <header className="deck-card-head">
                  {currentStep.parentTitle && (
                    <span className="deck-parent-crumb">{currentStep.parentTitle}</span>
                  )}
                  <h2>{currentStep.title}</h2>
                </header>
                <CardBody md={currentStep.md} collapsibleCallouts />
                {safeIndex === 0 && activeDeck.reviewNoteMd && (
                  <details className="deck-review-note">
                    <summary>검수 기준·경계 참고</summary>
                    <CardBody md={activeDeck.reviewNoteMd} />
                  </details>
                )}
              </Card>
            )}

            {currentStep.kind === "quiz" && (
              <QuizCard
                key={currentStep.quiz.id}
                quiz={currentStep.quiz}
                index={currentStep.quizIndex}
                total={currentStep.quizTotal}
                selectedIndex={
                  Object.prototype.hasOwnProperty.call(quizSelections, currentStep.quiz.id)
                    ? quizSelections[currentStep.quiz.id]
                    : null
                }
                onSelect={(optIdx) => handleQuizSelect(currentStep.id, currentStep.quiz, optIdx)}
                onRetry={() => handleQuizRetry(currentStep.quiz.id)}
                storageError={storageError}
              />
            )}

            {currentStep.kind === "question" && (
              <QuestionStepView
                key={currentStep.question.id}
                cardId={card.id}
                question={currentStep.question}
                index={currentStep.questionIndex}
                total={currentStep.questionTotal}
                guide={guide?.questions.find((item) => item.question === currentStep.question.question)}
                onStoredChange={(value, success) => {
                  if (!success) return;
                  setAnsweredIds((prev) => {
                    const next = new Set(prev);
                    if (value.trim()) next.add(currentStep.question.id);
                    else next.delete(currentStep.question.id);
                    return next;
                  });
                }}
              />
            )}

            {currentStep.kind === "summary" && (
              <div className="deck-summary-stack">
                <Card className={`deck-card deck-summary-card ${done ? "is-done" : ""}`}>
                  <header className="deck-card-head">
                    <h2>{currentStep.title}</h2>
                    <p>
                      {isStarterCompact
                        ? "짧은 시작 학습을 마쳤어요. 완료를 기록하거나 심화 스텝으로 이어갈 수 있어요."
                        : "본문 없이 설명할 수 있는지 스스로 점검하고 완료를 기록해 보세요."}
                    </p>
                  </header>

                  <div className="deck-summary-stats" aria-label="이번 카드 학습 요약">
                    <div className="deck-stat">
                      <strong>
                        {ready ? `${completedCount}/${learnableSteps.length}` : "—"}
                      </strong>
                      <span>이해한 스텝</span>
                    </div>
                    <div className="deck-stat">
                      <strong>{ready ? `${confusedSteps.length}개` : "—"}</strong>
                      <span>헷갈린 스텝</span>
                    </div>
                    <div className="deck-stat">
                      <strong>
                        {ready
                          ? hasQuizSteps
                            ? `${correctQuizzesInDeck}/${activeDeck.quizCount}`
                            : `${answeredInDeck}/${totalQuestionsInDeck}`
                          : "—"}
                      </strong>
                      <span>{hasQuizSteps ? "퀴즈 정답" : "작성한 답변"}</span>
                    </div>
                  </div>

                  {confusedSteps.length > 0 && (
                    <div className="deck-confused-review">
                      <p className="deck-confused-title">헷갈림 표시한 스텝 바로 다시 보기</p>
                      <div className="deck-confused-chips">
                        {confusedSteps.map(({ step, idx }) => (
                          <button
                            key={step.id}
                            type="button"
                            className="deck-confused-chip"
                            onClick={() => goToStep(idx)}
                          >
                            {idx + 1}. {step.title} ↗
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {isStarterCompact ? (
                    <div className="starter-record-buttons">
                      <ToggleButton
                        className="app-control"
                        label={done ? "✓ 학습 완료 · 표시 해제" : "학습 완료로 표시"}
                        isPressed={done}
                        onPressedChange={toggleDone}
                      />
                      <ToggleButton
                        className="app-control"
                        label={
                          mastery === "review" || mastery === "hint"
                            ? "✓ 복습에 저장됨 · 해제"
                            : "복습에 저장"
                        }
                        isPressed={mastery === "review" || mastery === "hint"}
                        onPressedChange={() =>
                          rateMastery(mastery === "review" || mastery === "hint" ? undefined : "review")
                        }
                      />
                    </div>
                  ) : (
                    <>
                      <div className="mastery-options" role="group" aria-label="이해도 자기 평가">
                        {(Object.keys(MASTERY_LABELS) as Mastery[]).map((value) => (
                          <ToggleButton
                            key={value}
                            className="app-control"
                            label={MASTERY_LABELS[value]}
                            isPressed={mastery === value}
                            onPressedChange={() => rateMastery(value)}
                          />
                        ))}
                      </div>
                      <p className="learn-hint" aria-live="polite">
                        {mastery === "confident"
                          ? "복습 필요 목록에서 제외됩니다."
                          : mastery
                            ? "홈의 ‘복습 필요’에서 다시 볼 수 있어요."
                            : "선택한 이해도는 이 브라우저에 저장됩니다."}
                      </p>
                      <div className="learn-done-wrap">
                        <Button
                          className="app-control"
                          variant={done ? "secondary" : "primary"}
                          width="100%"
                          label={done ? "✓ 학습 완료됨" : "학습 완료로 표시"}
                          aria-pressed={done}
                          onClick={toggleDone}
                        />
                      </div>
                      {done && (
                        <p className="undo-hint">
                          다시 누르면 완료 표시가 해제됩니다. 이해도 기록은 유지됩니다.
                        </p>
                      )}
                    </>
                  )}

                  {storageError && (
                    <p className="form-error" role="alert">
                      학습 기록을 저장하지 못했어요. 브라우저의 저장소 설정을 확인해 주세요.
                    </p>
                  )}

                  {done && (
                    <div className="completion-next">
                      <p role="status">오늘 한 장을 마쳤어요. 여기서 쉬어도 좋아요.</p>
                      <div className="completion-next-actions">
                        <Button
                          as={Link}
                          href="/"
                          variant="primary"
                          className="app-control"
                          label="다음 학습 고르기 →"
                        />
                        <Button
                          as={Link}
                          href="/?view=review"
                          variant="secondary"
                          className="app-control"
                          label="내 복습 목록"
                        />
                      </div>
                    </div>
                  )}

                  {isStarterCompact && (
                    <div className="deck-deep-cta">
                      <div>
                        <strong>더 깊이 공부하기</strong>
                        <p>
                          전체 개념 {fullDeck.conceptCount}개와 퀴즈 {fullDeck.quizCount || fullDeck.questionCount}개를 스텝 카드로 이어서 학습할 수 있어요.
                        </p>
                      </div>
                      <Button
                        className="app-control"
                        variant="secondary"
                        label={`심화 ${fullDeck.steps.length - 1}스텝 시작 →`}
                        onClick={() => switchStarterTrack(true)}
                      />
                    </div>
                  )}

                  {!isStarterCompact && hasQuizSteps && card.questions.length > 0 && (
                    <details className="deck-essay-questions">
                      <summary>
                        심화 · 서술형 면접 질문 {card.questions.length}개 직접 써보기
                        {answeredInDeck > 0 ? ` (${answeredInDeck}/${card.questions.length} 작성)` : ""}
                      </summary>
                      <QuestionAnswers
                        cardId={card.id}
                        questions={card.questions}
                        guide={guide}
                        id="deep-questions"
                        step={3}
                      />
                    </details>
                  )}

                  {guide && !isStarterCompact && (
                    <details className="guide-sources">
                      <summary>더 확인할 자료</summary>
                      <p>
                        점검 기준 검수: {guide.reviewedAt} · {guide.scope}
                      </p>
                      <ul>
                        {guide.sources.map((source) => (
                          <li key={source.url}>
                            <a href={source.url} target="_blank" rel="noopener noreferrer">
                              {source.label} ↗
                            </a>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </Card>

                <StartInterviewFromCard
                  cardId={card.id}
                  area={card.area}
                  title={card.title}
                  difficulty={card.difficulty}
                />

                <RelatedCards
                  cards={relatedCards}
                  currentTrackTitle={activeTrackTitle}
                  returnTo={backHref}
                />
              </div>
            )}
          </section>

          <nav className="deck-dock" aria-label="스텝 이동">
            <Button
              className="app-control deck-dock-prev"
              variant="secondary"
              label="← 이전"
              isDisabled={safeIndex === 0}
              onClick={() => goToStep(safeIndex - 1)}
            />
            {currentStep.kind === "summary" ? (
              done ? (
                <Button
                  as={Link}
                  href="/"
                  variant="primary"
                  className="app-control deck-dock-primary"
                  label="다음 학습 고르기 →"
                />
              ) : (
                <Button
                  className="app-control deck-dock-primary"
                  variant="primary"
                  label="학습 완료로 표시"
                  onClick={toggleDone}
                />
              )
            ) : currentStep.kind === "quiz" ? (
              <div className="deck-dock-actions">
                {Object.prototype.hasOwnProperty.call(quizSelections, currentStep.quiz.id) ? (
                  <Button
                    className="app-control deck-dock-primary"
                    variant="primary"
                    label={safeIndex === steps.length - 2 ? "마무리로 →" : "다음 스텝 →"}
                    onClick={() => goToStep(safeIndex + 1)}
                  />
                ) : (
                  <>
                    <Button
                      className={`app-control deck-dock-confused ${
                        confusedIds.has(currentStep.id) ? "is-marked" : ""
                      }`}
                      variant="secondary"
                      label="헷갈려요"
                      onClick={() => advanceWithStatus("confused")}
                    />
                    <Button
                      className="app-control deck-dock-primary"
                      variant="secondary"
                      label="건너뛰기 →"
                      onClick={() => goToStep(safeIndex + 1)}
                    />
                  </>
                )}
              </div>
            ) : (
              <div className="deck-dock-actions">
                <Button
                  className={`app-control deck-dock-confused ${
                    confusedIds.has(currentStep.id) ? "is-marked" : ""
                  }`}
                  variant="secondary"
                  label={confusedIds.has(currentStep.id) ? "헷갈림 표시됨" : "헷갈려요"}
                  onClick={() => advanceWithStatus("confused")}
                />
                <Button
                  className="app-control deck-dock-primary"
                  variant="primary"
                  label={
                    safeIndex === steps.length - 2
                      ? "마무리로 →"
                      : currentStep.kind === "question" || currentStep.kind === "starter-question"
                        ? "확인 완료 · 다음 →"
                        : "이해했어요 · 다음 →"
                  }
                  onClick={() => advanceWithStatus("completed")}
                />
              </div>
            )}
          </nav>
        </>
      ) : (
        <div className="deck-full-view">
          <LearningDock
            key={`dock-${card.id}`}
            backHref={backHref}
            hasQuestions={!!starter || card.questions.length > 0}
          />
          <ReadingProgress key={`position-${card.id}`} cardId={card.id} />

          <div className="detail-nav-strip">
            <nav className="study-roadmap" aria-label="이 카드 학습 순서">
              <span className="roadmap-title">학습 순서</span>
              <ol className={starter || card.questions.length === 0 ? "two-steps" : undefined}>
                <li>
                  <b>1</b>
                  <a href="#reading">{starter ? "짧은 설명" : "핵심 읽기"}</a>
                </li>
                {(card.questions.length > 0 || starter) && (
                  <li>
                    <b>2</b>
                    <a href="#questions">
                      {starter ? "떠올리고 비교하기" : `질문 ${card.questions.length}개 답하기`}
                    </a>
                  </li>
                )}
                {!starter && (
                  <li>
                    <b>{completionStep}</b>
                    <a href="#complete">이해도 기록</a>
                  </li>
                )}
              </ol>
            </nav>

            {!starter && outline.length > 0 && (
              <details className="reading-outline">
                <summary>목차 · {outline.length}개 섹션</summary>
                <nav aria-label="본문 목차">
                  <ol>
                    {outline.map((item) => (
                      <li key={item.id}>
                        <a href={`#${item.id}`}>{item.title}</a>
                      </li>
                    ))}
                  </ol>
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
              <QuickQuestion
                cardId={card.id}
                question={starter.question}
                answer={starter.answer}
                explanation={starter.answerExplanation}
              />
              <LearnActions cardId={card.id} compact />
              <details className="starter-deep-dive">
                <summary>더 깊이 공부하기 · 전체 본문과 면접 질문 {card.questions.length}개</summary>
                <p>짧은 학습을 마친 뒤 필요할 때 펼쳐보세요.</p>
                {outline.length > 0 && (
                  <nav aria-label="본문 목차">
                    <ol>
                      {outline.map((item) => (
                        <li key={item.id}>
                          <a href={`#${item.id}`}>{item.title}</a>
                        </li>
                      ))}
                    </ol>
                  </nav>
                )}
                <CardBody md={card.contentMd} />
                <QuestionAnswers
                  cardId={card.id}
                  questions={card.questions}
                  guide={guide}
                  id="deep-questions"
                  step={3}
                />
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
            step={starter ? (card.questions.length > 0 ? 4 : 3) : completionStep + 1}
          />

          <RelatedCards
            cards={relatedCards}
            currentTrackTitle={activeTrackTitle}
            returnTo={backHref}
          />
        </div>
      )}
    </div>
  );
}

function QuestionStepView({
  cardId,
  question,
  index,
  total,
  guide,
  onStoredChange,
}: {
  cardId: string;
  question: QuestionItem;
  index: number;
  total: number;
  guide?: AnswerGuide["questions"][number];
  onStoredChange: (value: string, success: boolean) => void;
}) {
  const checksKey = `jobStudy::checks::${cardId}::${question.id}`;
  const [checked, setChecked] = useState<string[]>([]);
  const [error, setError] = useState(false);

  useEffect(() => {
    setChecked(parseChecklist(readStorage(checksKey), guide?.points ?? []));
  }, [checksKey, guide]);

  return (
    <Card className="deck-card qcard recall-card">
      <header className="deck-card-head">
        <p className="recall-number" tabIndex={-1}>
          질문 {index + 1} <span>/ {total}</span>
        </p>
        <h2>방금 본 내용, 내 말로 꺼내보기</h2>
        <p>완벽한 문장이 아니어도 괜찮아요. 핵심 키워드 1~2줄만 적어보세요.</p>
      </header>
      <div className="qtext">
        <ReactMarkdown remarkPlugins={[remarkCjkFriendly]}>{question.question}</ReactMarkdown>
      </div>
      <RecallInput
        storageKey={`jobStudy::ans::${cardId}::${question.id}`}
        label={`Q${index + 1} 답변`}
        onStoredChange={onStoredChange}
      />
      {guide && (
        <details className="answer-guide">
          <summary>
            내 답과 점검 기준 비교하기
            {checked.length > 0 ? ` (${checked.length}/${guide.points.length})` : ""}
          </summary>
          <p>내 답에서 설명한 항목을 체크해 보세요. 체크는 이 브라우저에 저장돼요.</p>
          <div className="guide-checklist">
            {guide.points.map((point) => (
              <label key={point}>
                <input
                  type="checkbox"
                  checked={checked.includes(point)}
                  onChange={(event) => {
                    const next = event.target.checked
                      ? [...checked, point]
                      : checked.filter((value) => value !== point);
                    setChecked(next);
                    setError(!writeStorage(checksKey, JSON.stringify(next), false));
                  }}
                />
                <span>{point}</span>
              </label>
            ))}
          </div>
          {error && (
            <p role="alert">점검 항목을 저장하지 못했어요. 답변 저장 상태도 확인해 주세요.</p>
          )}
          <p>
            <strong>놓치기 쉬운 점</strong> {guide.pitfall}
          </p>
          <p>
            <strong>한 번 더 생각하기</strong> {guide.followUp}
          </p>
        </details>
      )}
      <p className="recall-reassurance">
        막히는 질문은 ‘헷갈려요’로 표시하고 넘어가도 마무리에서 바로 다시 볼 수 있어요.
      </p>
    </Card>
  );
}
