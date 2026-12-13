"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Card } from "@astryxdesign/core/Card";
import { Button } from "@astryxdesign/core/Button";
import { QUIZ_TYPE_LABELS, splitBlankPrompt, type QuizQuestion } from "@/lib/quiz";

const OPTION_KEYS = ["1", "2", "3", "4"] as const;

export interface QuizCardProps {
  quiz: QuizQuestion;
  index: number;
  total: number;
  selectedIndex: number | null;
  onSelect: (optionIndex: number) => void;
  onRetry?: () => void;
  cardLink?: { href: string; title: string };
  enableNumberKeys?: boolean;
  storageError?: boolean;
}

export default function QuizCard({
  quiz,
  index,
  total,
  selectedIndex,
  onSelect,
  onRetry,
  cardLink,
  enableNumberKeys = true,
  storageError = false,
}: QuizCardProps) {
  const answered = selectedIndex !== null;
  const isCorrect = answered && selectedIndex === quiz.answerIndex;
  const blankParts = quiz.type === "blank" ? splitBlankPrompt(quiz.prompt) : null;

  useEffect(() => {
    if (!enableNumberKeys || answered) return;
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
      const keyIdx = OPTION_KEYS.indexOf(event.key as (typeof OPTION_KEYS)[number]);
      if (keyIdx >= 0 && keyIdx < quiz.options.length) {
        event.preventDefault();
        onSelect(keyIdx);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [answered, enableNumberKeys, onSelect, quiz.options.length]);

  return (
    <Card className="deck-card quiz-card">
      <header className="quiz-card-head">
        <div className="quiz-card-badges">
          <span className={`quiz-type-badge is-${quiz.type}`}>
            {quiz.type === "blank" ? "⚡ " : "🎯 "}
            {QUIZ_TYPE_LABELS[quiz.type]}
          </span>
          <span className="quiz-topic-label">{quiz.topic}</span>
        </div>
        <span className="quiz-index-label">
          {index + 1} / {total}
        </span>
      </header>

      <div className="quiz-prompt">
        {blankParts ? (
          <p className="quiz-blank-sentence">
            {blankParts.before}
            <span
              className={`quiz-blank-slot ${
                !answered ? "is-empty" : isCorrect ? "is-correct" : "is-revealed"
              }`}
            >
              {answered ? quiz.options[quiz.answerIndex] : "빈칸 선택"}
            </span>
            {blankParts.after}
          </p>
        ) : (
          <p className="quiz-scenario-text">{quiz.prompt}</p>
        )}
      </div>

      <div className="quiz-options" role="radiogroup" aria-label="퀴즈 보기 선택">
        {quiz.options.map((option, optIdx) => {
          const isPicked = selectedIndex === optIdx;
          const isRightOption = optIdx === quiz.answerIndex;
          const stateClass = !answered
            ? ""
            : isRightOption
              ? "is-correct"
              : isPicked
                ? "is-wrong"
                : "is-dimmed";
          return (
            <button
              key={`${quiz.id}-opt-${optIdx}`}
              type="button"
              role="radio"
              aria-checked={isPicked}
              disabled={answered}
              className={`quiz-option ${stateClass}`}
              onClick={() => onSelect(optIdx)}
            >
              <span className="quiz-option-key" aria-hidden="true">
                {answered && isRightOption
                  ? "✓"
                  : answered && isPicked
                    ? "✕"
                    : OPTION_KEYS[optIdx]}
              </span>
              <span className="quiz-option-text">{option}</span>
            </button>
          );
        })}
      </div>

      {answered && (
        <div
          className={`quiz-feedback ${isCorrect ? "is-correct" : "is-wrong"}`}
          role="status"
          aria-live="polite"
        >
          <div className="quiz-feedback-head">
            <strong>{isCorrect ? "✓ 정답이에요!" : "✕ 아쉬워요 — 정답을 확인해 보세요"}</strong>
            {!isCorrect && onRetry && (
              <button type="button" className="quiz-retry-btn" onClick={onRetry}>
                다시 풀기
              </button>
            )}
          </div>
          <p className="quiz-explanation">{quiz.explanation}</p>
          {storageError && (
            <p className="form-error" role="alert">
              퀴즈 기록을 브라우저에 저장하지 못했어요.
            </p>
          )}
          {cardLink && (
            <div className="quiz-card-link-row">
              <Button
                as={Link}
                href={cardLink.href}
                variant="ghost"
                size="sm"
                className="app-control"
                label={`개념 카드 보기: ${cardLink.title} ↗`}
              />
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
