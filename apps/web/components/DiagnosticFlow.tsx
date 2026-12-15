"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import "@/styles/diagnostic.css";
import { AREA_LABELS } from "@/lib/api";
import { AreaIcon } from "@/lib/design";
import {
  DIAGNOSTIC_ACTIVE_TRACK_KEY,
  DIAGNOSTIC_AREA_ORDER,
  DIAGNOSTIC_TRACK_INFO,
  evaluateDiagnostic,
  formatDiagnosticShareText,
  readDiagnosticResult,
  saveDiagnosticResult,
  selectDiagnosticQuestions,
  type DiagnosticResult,
} from "@/lib/diagnostic";
import { saveQuizAttempt, type QuizEntry } from "@/lib/quiz";
import { writeStorage } from "@/lib/study";
import QuizCard from "./QuizCard";

type DiagnosticView = "intro" | "running" | "report";

function formatCompletedAt(iso: string): string {
  try {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return iso;
    return new Intl.DateTimeFormat("ko-KR", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }).format(date);
  } catch {
    return iso;
  }
}

function readinessMeta(overallPct: number): {
  label: string;
  variant: "success" | "info" | "warning";
  summary: string;
  barClass: string;
} {
  if (overallPct >= 80) {
    return {
      label: "시니어 준비 탄탄",
      variant: "success",
      summary:
        "핵심 영역 전반에서 안정적인 판단력을 보여줬어요. 심화 설계와 취약 포인트를 다듬으면 면접 완성도를 한 단계 더 높일 수 있어요.",
      barClass: "is-strong",
    };
  }
  if (overallPct >= 50) {
    return {
      label: "핵심 보강 단계",
      variant: "info",
      summary:
        "기본기는 잡혀 있지만 몇 개 핵심 영역에서 실전 함정이 보여요. 취약 영역 2곳과 추천 코스를 우선 공략해 보세요.",
      barClass: "",
    };
  }
  return {
    label: "기초 뼈대 강화 필요",
    variant: "warning",
    summary:
      "아직 빈틈이 있는 영역이 많아요. 가장 출제 빈도가 높은 핵심 루트부터 순서대로 잡으면 점수가 빠르게 올라갑니다.",
    barClass: "is-weak",
  };
}

export default function DiagnosticFlow({ entries }: { entries: QuizEntry[] }) {
  const router = useRouter();
  const questions = useMemo(() => selectDiagnosticQuestions(entries), [entries]);

  const [view, setView] = useState<DiagnosticView>("intro");
  const [savedResult, setSavedResult] = useState<DiagnosticResult | null>(null);
  const [activeResult, setActiveResult] = useState<DiagnosticResult | null>(null);
  const [ready, setReady] = useState(false);

  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [storageError, setStorageError] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<"idle" | "copied" | "error">("idle");
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    function refresh() {
      setSavedResult(readDiagnosticResult());
    }
    refresh();
    setReady(true);
    window.addEventListener("study-change", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("study-change", refresh);
      window.removeEventListener("storage", refresh);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const currentItem = questions[index];
  const currentSelected =
    currentItem && Object.prototype.hasOwnProperty.call(answers, currentItem.id)
      ? answers[currentItem.id]
      : null;

  const startDiagnostic = useCallback(() => {
    if (!questions.length) return;
    setAnswers({});
    setIndex(0);
    setStorageError(false);
    setCopyFeedback("idle");
    setView("running");
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [questions.length]);

  const openSavedReport = useCallback(() => {
    if (!savedResult) return;
    setActiveResult(savedResult);
    setCopyFeedback("idle");
    setView("report");
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [savedResult]);

  const finishDiagnostic = useCallback(
    (finalAnswers: Record<string, number>) => {
      const result = evaluateDiagnostic(questions, finalAnswers);
      const saved = saveDiagnosticResult(result);
      if (!saved) setStorageError(true);
      setSavedResult(result);
      setActiveResult(result);
      setCopyFeedback("idle");
      setView("report");
      window.scrollTo({ top: 0, behavior: "instant" });
    },
    [questions],
  );

  const handleSelectOption = useCallback(
    (optionIndex: number) => {
      if (!currentItem) return;
      if (Object.prototype.hasOwnProperty.call(answers, currentItem.id)) return;
      const { saved } = saveQuizAttempt(
        currentItem.id,
        optionIndex,
        currentItem.answerIndex,
      );
      if (!saved) setStorageError(true);
      setAnswers((prev) => ({ ...prev, [currentItem.id]: optionIndex }));
    },
    [answers, currentItem],
  );

  const goNext = useCallback(() => {
    if (index < questions.length - 1) {
      setIndex((prev) => prev + 1);
      window.scrollTo({ top: 0, behavior: "instant" });
    } else {
      finishDiagnostic(answers);
    }
  }, [answers, finishDiagnostic, index, questions.length]);

  const goPrev = useCallback(() => {
    if (index === 0) return;
    setIndex((prev) => prev - 1);
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [index]);

  // 풀이 완료 후 Enter / ArrowRight로 다음 문항 이동, ArrowLeft로 이전 문항 이동
  useEffect(() => {
    if (view !== "running" || !currentItem) return;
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
      if (event.key === "Enter" && currentSelected !== null) {
        if (
          target &&
          (target.tagName === "A" ||
            (target.tagName === "BUTTON" && !(target as HTMLButtonElement).disabled))
        ) {
          return;
        }
        event.preventDefault();
        goNext();
      } else if (event.key === "ArrowRight" && currentSelected !== null) {
        event.preventDefault();
        goNext();
      } else if (event.key === "ArrowLeft" && index > 0) {
        event.preventDefault();
        goPrev();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentItem, currentSelected, goNext, goPrev, index, view]);

  const handleStartRecommendedTrack = useCallback(
    (result: DiagnosticResult) => {
      const ok = writeStorage(DIAGNOSTIC_ACTIVE_TRACK_KEY, result.recommendedTrackId);
      if (!ok) setStorageError(true);
      router.push("/");
    },
    [router],
  );

  const handleCopyShareText = useCallback(async (result: DiagnosticResult) => {
    const text = formatDiagnosticShareText(result);
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(text);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = text;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }
      setCopyFeedback("copied");
    } catch {
      setCopyFeedback("error");
    }
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopyFeedback("idle"), 2500);
  }, []);

  if (view === "running" && currentItem) {
    const isLast = index === questions.length - 1;
    const answeredCount = Object.keys(answers).length;
    const cardHref = currentItem.cardId
      ? `/cards/${currentItem.cardId}?returnTo=${encodeURIComponent("/diagnostic")}`
      : `/?view=explore&area=${currentItem.area}`;

    return (
      <div className={`diag-shell a-${currentItem.area}`}>
        <div className="diag-topbar">
          <Button
            variant="ghost"
            size="sm"
            className="app-control"
            label="← 진단 중단"
            onClick={() => setView("intro")}
          />
          <div className="diag-topbar-right">
            <span className="diag-area-pill">
              <AreaIcon area={currentItem.area} size={14} />
              <span>{AREA_LABELS[currentItem.area]}</span>
            </span>
            <span className="diag-counter">
              {index + 1} / {questions.length}
            </span>
          </div>
        </div>

        <div className="diag-progress-box">
          <div
            className="diag-seg-bar"
            role="progressbar"
            aria-label="실력 진단 진행률"
            aria-valuemin={1}
            aria-valuemax={questions.length}
            aria-valuenow={index + 1}
          >
            {questions.map((q, i) => {
              const hasAnswer = Object.prototype.hasOwnProperty.call(answers, q.id);
              const isCurrent = i === index;
              const statusClass = isCurrent
                ? "is-current"
                : !hasAnswer
                  ? ""
                  : answers[q.id] === q.answerIndex
                    ? "is-done"
                    : "is-wrong";
              return (
                <button
                  key={q.id}
                  type="button"
                  aria-label={`${i + 1}번 ${AREA_LABELS[q.area]} 문항`}
                  className={`diag-seg ${statusClass}`}
                  onClick={() => setIndex(i)}
                />
              );
            })}
          </div>
          <div className="diag-progress-caption">
            <span className="diag-progress-topic">{currentItem.cardTitle}</span>
            <span className="diag-progress-count">
              풀이 {answeredCount} / {questions.length}
            </span>
          </div>
        </div>

        <QuizCard
          key={currentItem.id}
          quiz={currentItem}
          index={index}
          total={questions.length}
          selectedIndex={currentSelected}
          onSelect={handleSelectOption}
          cardLink={{ href: cardHref, title: currentItem.cardTitle }}
          storageError={storageError}
        />

        <nav className="deck-dock" aria-label="진단 문항 이동">
          <Button
            className="app-control deck-dock-prev"
            variant="secondary"
            label="← 이전"
            isDisabled={index === 0}
            onClick={goPrev}
          />
          <Button
            className="app-control deck-dock-primary"
            variant={currentSelected !== null ? "primary" : "secondary"}
            label={
              currentSelected !== null
                ? isLast
                  ? "진단 리포트 보기 →"
                  : "다음 문항 →"
                : isLast
                  ? "건너뛰고 리포트 보기"
                  : "건너뛰기 →"
            }
            onClick={goNext}
          />
        </nav>

        <p className="diag-keyboard-hint">
          키보드 단축키: 1~4 보기 선택 · Enter 다음 문항
        </p>
      </div>
    );
  }

  if (view === "report" && activeResult) {
    const readiness = readinessMeta(activeResult.overallPct);
    const trackInfo = DIAGNOSTIC_TRACK_INFO[activeResult.recommendedTrackId];
    const scoreByArea = new Map(activeResult.areaScores.map((s) => [s.area, s]));

    return (
      <div className="diag-shell">
        <div className="diag-topbar">
          <Button
            variant="ghost"
            size="sm"
            className="app-control"
            label="← 진단 홈"
            onClick={() => setView("intro")}
          />
          <span className="diag-topbar-title">3분 실력 진단 리포트</span>
        </div>

        <Card className="diag-hero-card">
          <div className="diag-hero-top">
            <Badge variant={readiness.variant} label={readiness.label} />
            <span className="diag-completed-at">
              진단 완료 · {formatCompletedAt(activeResult.completedAt)}
            </span>
          </div>

          <div className="diag-score-row">
            <h1 className="diag-score-pct">{activeResult.overallPct}%</h1>
            <span className="diag-score-fraction">
              {activeResult.totalCorrect} / {activeResult.totalQuestions} 문항 정답
            </span>
          </div>

          <div
            className="diag-overall-bar"
            role="progressbar"
            aria-label="종합 준비도 점수"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={activeResult.overallPct}
          >
            <div
              className={`diag-overall-fill ${readiness.barClass}`}
              style={{ width: `${Math.max(4, activeResult.overallPct)}%` }}
            />
          </div>

          <p className="diag-hero-summary">{readiness.summary}</p>
          {storageError && (
            <p className="form-error" role="alert">
              브라우저 저장소에 진단 결과를 기록하지 못했어요. 리포트 내용은 복사해서 보관할 수 있어요.
            </p>
          )}
        </Card>

        <Card
          className={`diag-weak-card ${
            activeResult.weakAreas.length === 0 ? "is-perfect" : ""
          }`}
        >
          <div className="diag-section-head">
            <h2>
              {activeResult.weakAreas.length === 0
                ? "전 영역 만점 달성!"
                : `취약 영역 TOP ${activeResult.weakAreas.length}`}
            </h2>
            <span className="diag-section-sub">
              {activeResult.weakAreas.length === 0
                ? "8개 영역 모두 정답"
                : "지금 가장 먼저 보강할 영역"}
            </span>
          </div>

          {activeResult.weakAreas.length === 0 ? (
            <p className="diag-perfect-text">
              8개 핵심 백엔드 영역 대표 문항을 모두 정확히 맞혔어요. 아래 추천 심화 코스로
              시니어 설계·장애 대응 감각을 계속 끌어올려 보세요.
            </p>
          ) : (
            <div className="diag-weak-grid">
              {activeResult.weakAreas.map((area, idx) => {
                const score = scoreByArea.get(area);
                const href = score?.cardId
                  ? `/cards/${score.cardId}?returnTo=${encodeURIComponent("/diagnostic")}`
                  : `/?view=explore&area=${area}`;
                return (
                  <div key={area} className={`diag-weak-item a-${area}`}>
                    <div className="diag-weak-item-head">
                      <AreaIcon area={area} size={18} />
                      <strong>
                        {idx + 1}. {AREA_LABELS[area]}
                      </strong>
                    </div>
                    <Link href={href} className="diag-weak-item-link">
                      {score?.cardTitle
                        ? `대표 카드 복습: ${score.cardTitle} ↗`
                        : `${AREA_LABELS[area]} 카드 보러가기 ↗`}
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card className="diag-track-card">
          <div className="diag-track-badges">
            <Badge variant="info" label="맞춤 추천 코스" />
            <span className="diag-track-count">총 {trackInfo.count}강</span>
          </div>
          <h2>{trackInfo.title}</h2>
          <p className="diag-track-subtitle">{trackInfo.subtitle}</p>
          <p className="diag-track-reason">{activeResult.recommendedTrackReason}</p>
          <div className="diag-track-cta">
            <Button
              className="app-control"
              variant="primary"
              size="lg"
              label="이 코스 시작하기 →"
              onClick={() => handleStartRecommendedTrack(activeResult)}
            />
          </div>
        </Card>

        <Card className="diag-areas-card">
          <div className="diag-section-head">
            <h2>8개 영역 준비도</h2>
            <span className="diag-section-sub">
              탄탄함 {activeResult.strongAreas.length} · 보완 필요{" "}
              {activeResult.areaScores.filter((s) => s.level === "weak").length}
            </span>
          </div>

          <ul className="diag-area-list">
            {activeResult.areaScores.map((score) => {
              const href = score.cardId
                ? `/cards/${score.cardId}?returnTo=${encodeURIComponent("/diagnostic")}`
                : `/?view=explore&area=${score.area}`;
              const levelLabel =
                score.level === "strong"
                  ? "탄탄함"
                  : score.level === "moderate"
                    ? "보통"
                    : "보완 필요";
              const badgeVariant =
                score.level === "strong"
                  ? "success"
                  : score.level === "moderate"
                    ? "info"
                    : "warning";
              const barWidth = score.scorePct > 0 ? score.scorePct : 6;

              return (
                <li key={score.area} className={`diag-area-row a-${score.area}`}>
                  <div className="diag-area-row-top">
                    <div className="diag-area-name">
                      <AreaIcon area={score.area} size={18} />
                      <strong>{AREA_LABELS[score.area]}</strong>
                    </div>
                    <div className="diag-area-status">
                      <Badge variant={badgeVariant} label={levelLabel} />
                      <span className="diag-area-pct">{score.scorePct}%</span>
                    </div>
                  </div>

                  <div
                    className="diag-bar-track"
                    role="progressbar"
                    aria-label={`${AREA_LABELS[score.area]} 준비도`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={score.scorePct}
                  >
                    <div
                      className={`diag-bar-fill ${
                        score.level === "strong"
                          ? "is-strong"
                          : score.level === "weak"
                            ? "is-weak"
                            : ""
                      }`}
                      style={{ width: `${barWidth}%` }}
                    />
                  </div>

                  <div className="diag-area-row-foot">
                    <Link href={href} className="diag-area-card-link">
                      대표 카드: {score.cardTitle} ↗
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>

        <div className="diag-report-actions">
          <Button
            className="app-control"
            variant="secondary"
            label={copyFeedback === "copied" ? "복사했어요 ✓" : "결과 텍스트 복사"}
            onClick={() => handleCopyShareText(activeResult)}
          />
          <Button
            className="app-control"
            variant="secondary"
            label="다시 진단하기"
            onClick={startDiagnostic}
          />
          <Button
            as={Link}
            href="/"
            className="app-control"
            variant="ghost"
            label="홈으로"
          />
        </div>

        <p className="diag-copy-status" role="status" aria-live="polite">
          {copyFeedback === "copied"
            ? "진단 리포트 요약을 클립보드에 복사했어요."
            : copyFeedback === "error"
              ? "클립보드 복사에 실패했어요. 브라우저 권한을 확인해 주세요."
              : ""}
        </p>
      </div>
    );
  }

  return (
    <div className="diag-shell">
      <div className="diag-topbar">
        <Button
          as={Link}
          href="/"
          variant="ghost"
          size="sm"
          className="app-control"
          label="← 홈으로"
        />
        <span className="diag-topbar-title">3분 실력 진단</span>
      </div>

      <Card className="diag-intro-card">
        <div className="diag-intro-head">
          <div className="diag-intro-badges">
            <Badge variant="info" label="3분 백엔드 실력 진단" />
            <Badge variant="neutral" label="8개 영역 · 총 8문항" />
          </div>
          <h1>내가 아는 것과 약한 영역, 3분 안에 정확히 짚어드려요</h1>
          <p>
            시스템 디자인부터 동시성, DB, 물류 도메인, AI/LLM까지 8개 핵심 영역의 대표 실전
            시나리오를 1문항씩 풀고 맞춤 학습 코스를 바로 추천받으세요.
          </p>
        </div>

        <div className="diag-meta-row" aria-label="진단 구성 안내">
          <div className="diag-meta-item">
            <strong>8개 영역</strong>
            <span>각 영역 대표 1문항</span>
          </div>
          <div className="diag-meta-item">
            <strong>총 {questions.length}문항</strong>
            <span>실전 시나리오 중심</span>
          </div>
          <div className="diag-meta-item">
            <strong>약 3분</strong>
            <span>즉시 리포트·코스 추천</span>
          </div>
        </div>

        <div className="diag-area-preview" aria-label="진단 포함 영역">
          {DIAGNOSTIC_AREA_ORDER.map((area) => (
            <div key={area} className={`diag-area-chip a-${area}`}>
              <AreaIcon area={area} size={15} />
              <span>{AREA_LABELS[area]}</span>
            </div>
          ))}
        </div>

        {ready && savedResult ? (
          <div className="diag-saved-banner">
            <div className="diag-saved-copy">
              <strong>
                최근 진단 결과: {savedResult.overallPct}% ({savedResult.totalCorrect}/
                {savedResult.totalQuestions})
              </strong>
              <span>
                {formatCompletedAt(savedResult.completedAt)} · 추천 코스:{" "}
                {DIAGNOSTIC_TRACK_INFO[savedResult.recommendedTrackId].title}
              </span>
            </div>
            <div className="diag-saved-actions">
              <Button
                className="app-control"
                variant="primary"
                label="지난 리포트 보기"
                onClick={openSavedReport}
              />
              <Button
                className="app-control"
                variant="secondary"
                label="새로 진단하기"
                isDisabled={!questions.length}
                onClick={startDiagnostic}
              />
            </div>
          </div>
        ) : (
          <div className="diag-intro-actions">
            <Button
              className="app-control"
              variant="primary"
              size="lg"
              label={`진단 시작하기 (${questions.length}문항) →`}
              isDisabled={!questions.length}
              onClick={startDiagnostic}
            />
            <Button
              as={Link}
              href="/"
              className="app-control"
              variant="ghost"
              label="← 홈으로"
            />
          </div>
        )}
      </Card>
    </div>
  );
}
