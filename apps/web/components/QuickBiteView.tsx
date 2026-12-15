"use client";

import { useEffect, useState } from "react";
import "@/styles/quickbite.css";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { readQuizRecords, saveQuizAttempt, type QuizQuestion } from "@/lib/quiz";
import { recordStudyActivity } from "@/lib/dailyRoutine";
import type { QuickBiteSummary } from "@/lib/quickBite";
import CardDiagram from "./CardDiagram";
import QuizCard from "./QuizCard";

export interface QuickBiteViewProps {
  cardId: string;
  cardTitle: string;
  summary: QuickBiteSummary;
  fullStepCount: number;
  done: boolean;
  onToggleDone: () => void;
  onSwitchToDeep: () => void;
}

export default function QuickBiteView({
  cardId,
  cardTitle,
  summary,
  fullStepCount,
  done,
  onToggleDone,
  onSwitchToDeep,
}: QuickBiteViewProps) {
  const warmupQuiz: QuizQuestion | null = summary.warmupQuiz;
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [storageError, setStorageError] = useState(false);

  useEffect(() => {
    setStorageError(false);
    if (!warmupQuiz) {
      setSelectedIndex(null);
      return;
    }
    const records = readQuizRecords();
    const existing = records[warmupQuiz.id];
    setSelectedIndex(existing ? existing.selectedIndex : null);
  }, [warmupQuiz]);

  function handleSelectQuiz(optionIndex: number) {
    if (!warmupQuiz) return;
    setSelectedIndex(optionIndex);
    const { saved } = saveQuizAttempt(warmupQuiz.id, optionIndex, warmupQuiz.answerIndex);
    if (saved) recordStudyActivity();
    setStorageError(!saved);
  }

  function handleRetryQuiz() {
    setSelectedIndex(null);
    setStorageError(false);
  }

  const minutesLabel = summary.estimatedSeconds >= 120 ? "약 2분" : "약 1분 30초";

  return (
    <div
      className="quickbite-view"
      data-card-id={cardId}
      aria-label={`${cardTitle} 2분 핵심 요약`}
    >
      <Card className="quickbite-hero">
        <div className="quickbite-hero-head">
          <Badge variant="info" label="⚡ 약 2분 핵심 요약" />
          <span className="quickbite-time-hint">예상 소요 {minutesLabel}</span>
        </div>
        <p className="quickbite-takeaway">{summary.takeaway}</p>
      </Card>

      <Card className="quickbite-points-card">
        <h2 className="quickbite-section-title">핵심 포인트 3가지</h2>
        <ol className="quickbite-points">
          {summary.keyPoints.map((point, idx) => (
            <li key={`${cardId}-kp-${idx}`} className="quickbite-point">
              <span className="quickbite-point-num" aria-hidden="true">
                {idx + 1}
              </span>
              <span className="quickbite-point-text">{point}</span>
            </li>
          ))}
        </ol>
      </Card>

      {summary.keyDiagramSource && (
        <section className="quickbite-diagram" aria-label="대표 다이어그램">
          <h3 className="quickbite-section-title">한눈에 보는 핵심 구조</h3>
          <CardDiagram source={summary.keyDiagramSource} />
        </section>
      )}

      {warmupQuiz && (
        <section className="quickbite-quiz" aria-label="워밍업 퀴즈">
          <h3 className="quickbite-section-title">워밍업 1퀴즈</h3>
          <QuizCard
            quiz={warmupQuiz}
            index={0}
            total={1}
            selectedIndex={selectedIndex}
            onSelect={handleSelectQuiz}
            onRetry={handleRetryQuiz}
            storageError={storageError}
          />
        </section>
      )}

      <div className="quickbite-actions">
        <Button
          type="button"
          className={`app-control quickbite-cta-primary${done ? " is-done" : ""}`}
          variant="primary"
          label={done ? "✓ 학습 완료됨" : "핵심 감 잡았어요 · 완료 표시"}
          onClick={onToggleDone}
        />
        <Button
          type="button"
          className="app-control quickbite-cta-secondary"
          variant="secondary"
          label={
            fullStepCount > 0
              ? `전체 ${fullStepCount}스텝 심화 학습하기 →`
              : "전체 스텝으로 이동 →"
          }
          onClick={onSwitchToDeep}
        />
      </div>
    </div>
  );
}
