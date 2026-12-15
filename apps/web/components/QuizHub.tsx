"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { AREA_LABELS, type TopicArea } from "@/lib/api";
import { recordStudyActivity } from "@/lib/dailyRoutine";
import { AreaIcon } from "@/lib/design";
import {
  computeQuizStats,
  dailyQuizSeed,
  QUIZ_TYPE_LABELS,
  readQuizRecords,
  readQuizStreak,
  saveQuizAttempt,
  selectQuizSession,
  type QuizEntry,
  type QuizRecord,
  type QuizSessionMode,
  type QuizStreak,
  type QuizType,
} from "@/lib/quiz";
import QuizCard from "./QuizCard";

const AREA_ORDER: TopicArea[] = [
  "SYSTEM_DESIGN",
  "LOGISTICS",
  "BACKEND_DEV",
  "BACKEND_ARCHITECTURE",
  "DATABASE",
  "INFRA",
  "CS",
  "AI",
];

type QuizView = "lobby" | "running" | "result";

interface ActiveSession {
  mode: QuizSessionMode;
  label: string;
  area?: TopicArea;
  items: QuizEntry[];
  index: number;
  answers: Record<string, number>;
  sessionCorrect: number;
  sessionWrong: number;
  sessionStreak: number;
  sessionBestStreak: number;
}

export default function QuizHub({ entries }: { entries: QuizEntry[] }) {
  const searchParams = useSearchParams();
  const [records, setRecords] = useState<Record<string, QuizRecord>>({});
  const [streak, setStreak] = useState<QuizStreak>({ current: 0, best: 0 });
  const [typeFilter, setTypeFilter] = useState<"all" | QuizType>("all");
  const [view, setView] = useState<QuizView>("lobby");
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [storageError, setStorageError] = useState(false);
  const [ready, setReady] = useState(false);
  const autoStarted = useRef(false);

  useEffect(() => {
    function refresh() {
      setRecords(readQuizRecords());
      setStreak(readQuizStreak());
    }
    refresh();
    setReady(true);
    window.addEventListener("study-change", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("study-change", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  const stats = useMemo(() => computeQuizStats(entries, records, streak), [entries, records, streak]);

  const startSession = useCallback(
    (
      mode: QuizSessionMode,
      options?: { area?: TopicArea; seed?: number; customItems?: QuizEntry[]; label?: string },
    ) => {
      const currentRecords = readQuizRecords();
      const items =
        options?.customItems ??
        selectQuizSession(entries, currentRecords, {
          mode,
          area: options?.area,
          type: typeFilter,
          count: 10,
          seed:
            options?.seed ??
            (mode === "daily" ? dailyQuizSeed() : Math.floor(Math.random() * 2147483646) + 1),
        });
      if (!items.length) return;
      const defaultLabel =
        mode === "daily"
          ? "오늘의 10문제"
          : mode === "wrong"
            ? "오답 노트 집중 복습"
            : mode === "area" && options?.area
              ? `${AREA_LABELS[options.area]} 퀴즈`
              : "랜덤 10문제 챌린지";
      setSession({
        mode,
        label: options?.label ?? defaultLabel,
        area: options?.area,
        items,
        index: 0,
        answers: {},
        sessionCorrect: 0,
        sessionWrong: 0,
        sessionStreak: 0,
        sessionBestStreak: 0,
      });
      setView("running");
      window.scrollTo({ top: 0, behavior: "instant" });
    },
    [entries, typeFilter],
  );

  // URL 파라미터로 바로 퀴즈 진입 지원 (?start=daily | ?start=wrong | ?area=...)
  useEffect(() => {
    if (!ready || autoStarted.current || !entries.length) return;
    const start = searchParams.get("start");
    const areaParam = searchParams.get("area") as TopicArea | null;
    if (start === "daily") {
      autoStarted.current = true;
      startSession("daily");
    } else if (start === "wrong") {
      autoStarted.current = true;
      if (stats.wrongCount > 0) startSession("wrong");
    } else if (areaParam && Object.prototype.hasOwnProperty.call(AREA_LABELS, areaParam)) {
      autoStarted.current = true;
      startSession("area", { area: areaParam });
    }
  }, [entries.length, ready, searchParams, startSession, stats.wrongCount]);

  const currentItem = session ? session.items[session.index] : undefined;
  const currentSelected =
    session && currentItem && Object.prototype.hasOwnProperty.call(session.answers, currentItem.id)
      ? session.answers[currentItem.id]
      : null;

  const handleSelectOption = useCallback(
    (optionIndex: number) => {
      if (!session || !currentItem) return;
      if (Object.prototype.hasOwnProperty.call(session.answers, currentItem.id)) return;
      const isCorrect = optionIndex === currentItem.answerIndex;
      const { records: nextRecords, streak: nextStreak, saved } = saveQuizAttempt(
        currentItem.id,
        optionIndex,
        currentItem.answerIndex,
      );
      if (!saved) setStorageError(true);
      if (saved) recordStudyActivity();
      setRecords(nextRecords);
      setStreak(nextStreak);

      setSession((prev) => {
        if (!prev) return prev;
        const nextStreakVal = isCorrect ? prev.sessionStreak + 1 : 0;
        return {
          ...prev,
          answers: { ...prev.answers, [currentItem.id]: optionIndex },
          sessionCorrect: prev.sessionCorrect + (isCorrect ? 1 : 0),
          sessionWrong: prev.sessionWrong + (isCorrect ? 0 : 1),
          sessionStreak: nextStreakVal,
          sessionBestStreak: Math.max(prev.sessionBestStreak, nextStreakVal),
        };
      });
    },
    [currentItem, session],
  );

  const goNext = useCallback(() => {
    if (!session) return;
    if (session.index < session.items.length - 1) {
      setSession((prev) => (prev ? { ...prev, index: prev.index + 1 } : prev));
      window.scrollTo({ top: 0, behavior: "instant" });
    } else {
      setView("result");
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }, [session]);

  const goPrev = useCallback(() => {
    if (!session || session.index === 0) return;
    setSession((prev) => (prev ? { ...prev, index: prev.index - 1 } : prev));
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [session]);

  // 풀이 완료 후 Enter / ArrowRight로 다음 문제 이동
  useEffect(() => {
    if (view !== "running" || !session) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if ((event.key === "Enter" || event.key === "ArrowRight") && currentSelected !== null) {
        event.preventDefault();
        goNext();
      } else if (event.key === "ArrowLeft" && session && session.index > 0) {
        event.preventDefault();
        goPrev();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [currentSelected, goNext, goPrev, session, view]);

  if (view === "running" && session && currentItem) {
    const isLast = session.index === session.items.length - 1;
    const cardHref = currentItem.cardId
      ? `/cards/${currentItem.cardId}?returnTo=${encodeURIComponent("/quiz")}`
      : `/?view=explore&q=${encodeURIComponent(currentItem.cardTitle)}`;

    return (
      <div className={`quiz-runner a-${currentItem.area}`}>
        <div className="quiz-runner-topbar">
          <Button
            variant="ghost"
            size="sm"
            className="app-control"
            label="← 퀴즈 로비"
            onClick={() => setView("lobby")}
          />
          <div className="quiz-runner-meta">
            <span className="quiz-runner-title">{session.label}</span>
            {session.sessionStreak >= 2 && (
              <span className="quiz-streak-pill" aria-live="polite">
                🔥 {session.sessionStreak}연속
              </span>
            )}
          </div>
        </div>

        <div className="deck-progress-shell">
          <div
            className="deck-seg-bar"
            role="progressbar"
            aria-label="퀴즈 진행률"
            aria-valuemin={1}
            aria-valuemax={session.items.length}
            aria-valuenow={session.index + 1}
          >
            {session.items.map((item, i) => {
              const picked = session.answers[item.id];
              const isCurrent = i === session.index;
              const statusClass = isCurrent
                ? "is-current"
                : picked === undefined
                  ? ""
                  : picked === item.answerIndex
                    ? "is-done"
                    : "is-confused";
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-label={`${i + 1}번 문제`}
                  className={`deck-seg ${statusClass}`}
                  onClick={() => setSession((prev) => (prev ? { ...prev, index: i } : prev))}
                />
              );
            })}
          </div>
          <div className="deck-progress-caption">
            <span className="deck-step-chip">
              {AREA_LABELS[currentItem.area]} · {currentItem.cardTitle}
            </span>
            <span className="deck-progress-stats">
              정답 {session.sessionCorrect} / {Object.keys(session.answers).length}
            </span>
          </div>
        </div>

        <QuizCard
          key={currentItem.id}
          quiz={currentItem}
          index={session.index}
          total={session.items.length}
          selectedIndex={currentSelected}
          onSelect={handleSelectOption}
          cardLink={{ href: cardHref, title: currentItem.cardTitle }}
          storageError={storageError}
        />

        <nav className="deck-dock" aria-label="퀴즈 이동">
          <Button
            className="app-control deck-dock-prev"
            variant="secondary"
            label="← 이전"
            isDisabled={session.index === 0}
            onClick={goPrev}
          />
          <Button
            className="app-control deck-dock-primary"
            variant={currentSelected !== null ? "primary" : "secondary"}
            label={
              currentSelected !== null
                ? isLast
                  ? "결과 보기 →"
                  : "다음 문제 →"
                : isLast
                  ? "건너뛰고 결과 보기"
                  : "건너뛰기 →"
            }
            onClick={goNext}
          />
        </nav>
      </div>
    );
  }

  if (view === "result" && session) {
    const total = session.items.length;
    const scorePct = total > 0 ? Math.round((session.sessionCorrect / total) * 100) : 0;
    const missedItems = session.items.filter(
      (item) => session.answers[item.id] !== item.answerIndex,
    );

    return (
      <div className="quiz-result">
        <div className="quiz-runner-topbar">
          <Button
            variant="ghost"
            size="sm"
            className="app-control"
            label="← 퀴즈 로비"
            onClick={() => setView("lobby")}
          />
          <span className="quiz-runner-title">{session.label}</span>
        </div>

        <Card className="deck-card quiz-result-card">
          <div className="quiz-result-hero">
            <Badge
              variant={scorePct >= 80 ? "success" : scorePct >= 50 ? "info" : "warning"}
              label={scorePct >= 80 ? "탄탄한 이해!" : scorePct >= 50 ? "좋은 흐름이에요" : "복습 포인트 발견!"}
            />
            <h1>
              {session.sessionCorrect} / {total} <span>({scorePct}%)</span>
            </h1>
            <p>
              최고 연속 정답 <strong>{session.sessionBestStreak}연속</strong> · 틀린 문제는 자동으로 오답 노트에 저장됐어요.
            </p>
          </div>

          <div className="quiz-result-actions">
            {missedItems.length > 0 && (
              <Button
                className="app-control"
                variant="primary"
                label={`틀린 ${missedItems.length}문제 바로 다시 풀기`}
                onClick={() =>
                  startSession("wrong", {
                    customItems: missedItems,
                    label: "방금 틀린 문제 다시 풀기",
                  })
                }
              />
            )}
            <Button
              className="app-control"
              variant={missedItems.length > 0 ? "secondary" : "primary"}
              label="새 10문제 도전 →"
              onClick={() => startSession("random")}
            />
            <Button
              className="app-control"
              variant="ghost"
              label="퀴즈 로비로"
              onClick={() => setView("lobby")}
            />
          </div>

          {missedItems.length > 0 && (
            <section className="quiz-missed-section" aria-label="틀린 문제 복습">
              <h2>틀리거나 건너뛴 문제 ({missedItems.length})</h2>
              <ul className="quiz-missed-list">
                {missedItems.map((item) => {
                  const href = item.cardId
                    ? `/cards/${item.cardId}?returnTo=${encodeURIComponent("/quiz")}`
                    : `/?view=explore&q=${encodeURIComponent(item.cardTitle)}`;
                  return (
                    <li key={item.id} className="quiz-missed-item">
                      <div className="quiz-missed-meta">
                        <span>{AREA_LABELS[item.area]}</span>
                        <span>·</span>
                        <span>{item.topic}</span>
                      </div>
                      <p className="quiz-missed-prompt">{item.prompt}</p>
                      <p className="quiz-missed-answer">
                        <strong>정답:</strong> {item.options[item.answerIndex]}
                      </p>
                      <p className="quiz-missed-explanation">{item.explanation}</p>
                      <Link href={href} className="quiz-missed-link">
                        개념 카드 복습하기: {item.cardTitle} ↗
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </Card>
      </div>
    );
  }

  return (
    <div className="quiz-lobby">
      <header className="quiz-lobby-head">
        <h1>퀴즈 풀이</h1>
        <p>읽기만 하면 흘러가는 개념을 실전 시나리오와 빈칸 퀴즈로 빠르게 점검해 보세요.</p>
      </header>

      <section className="quiz-stats-bar" aria-label="내 퀴즈 현황">
        <Card className="quiz-stat-card">
          <strong>
            {ready ? stats.solved : "—"}
            <span>/{stats.total}</span>
          </strong>
          <small>풀이 완료</small>
        </Card>
        <Card className="quiz-stat-card">
          <strong>{ready ? `${stats.accuracy}%` : "—"}</strong>
          <small>정답률</small>
        </Card>
        <Card className="quiz-stat-card">
          <strong>{ready ? `${stats.currentStreak}` : "—"}</strong>
          <small>연속 정답</small>
        </Card>
        <Card className="quiz-stat-card">
          <strong>{ready ? stats.wrongCount : "—"}</strong>
          <small>오답 노트</small>
        </Card>
      </section>

      <div className="quiz-type-filter" role="tablist" aria-label="퀴즈 유형 선택">
        {(["all", "scenario", "blank"] as const).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={typeFilter === t}
            className={`quiz-filter-pill ${typeFilter === t ? "is-active" : ""}`}
            onClick={() => setTypeFilter(t)}
          >
            {t === "all" ? "전체 유형" : QUIZ_TYPE_LABELS[t]}
          </button>
        ))}
      </div>

      <section className="quiz-primary-grid" aria-label="빠른 퀴즈 시작">
        <Card className="quiz-hero-card">
          <div className="quiz-hero-top">
            <Badge variant="info" label="오늘의 10문제" />
            <span>전 영역 균형 출제</span>
          </div>
          <h2>오늘의 10문제 풀기</h2>
          <p>오답과 아직 안 푼 문제를 우선 골라 8개 영역에서 고르게 10문제를 구성해 드려요.</p>
          <Button
            className="app-control"
            variant="primary"
            size="lg"
            width="100%"
            label="오늘의 10문제 시작 →"
            isDisabled={!entries.length}
            onClick={() => startSession("daily")}
          />
        </Card>

        <Card className="quiz-hero-card quiz-wrong-card">
          <div className="quiz-hero-top">
            <Badge variant={stats.wrongCount > 0 ? "warning" : "neutral"} label="오답 노트" />
            <span>{ready ? `${stats.wrongCount}문제 대기` : "확인 중"}</span>
          </div>
          <h2>틀린 문제 집중 복습</h2>
          <p>
            {stats.wrongCount > 0
              ? `지금 ${stats.wrongCount}개의 오답이 쌓여 있어요. 다시 맞히면 오답 노트에서 졸업해요.`
              : "아직 쌓인 오답이 없어요. 오늘의 10문제나 랜덤 챌린지로 약점을 찾아보세요."}
          </p>
          <div className="quiz-hero-btn-row">
            <Button
              className="app-control"
              variant={stats.wrongCount > 0 ? "primary" : "secondary"}
              width="100%"
              label={stats.wrongCount > 0 ? `오답 ${stats.wrongCount}문제 풀기 →` : "랜덤 10문제 도전 →"}
              isDisabled={!entries.length}
              onClick={() => startSession(stats.wrongCount > 0 ? "wrong" : "random")}
            />
          </div>
        </Card>
      </section>

      <section className="quiz-areas-section" aria-label="영역별 퀴즈">
        <div className="home-section-title">
          <h2>영역별 10문제 챌린지</h2>
          <Button
            variant="ghost"
            size="sm"
            className="app-control"
            label="전 영역 랜덤 →"
            onClick={() => startSession("random")}
          />
        </div>
        <div className="quiz-area-grid">
          {AREA_ORDER.map((area) => {
            const areaStat = stats.byArea[area];
            const total = areaStat?.total ?? 0;
            const solved = areaStat?.solved ?? 0;
            const pct = total > 0 ? Math.round((solved / total) * 100) : 0;
            return (
              <button
                key={area}
                type="button"
                className={`quiz-area-btn a-${area}`}
                disabled={total === 0}
                onClick={() => startSession("area", { area })}
              >
                <div className="quiz-area-head">
                  <AreaIcon area={area} size={16} />
                  <strong>{AREA_LABELS[area]}</strong>
                  <span aria-hidden="true">→</span>
                </div>
                <div className="quiz-area-meta">
                  <span>{total}문항</span>
                  <span>
                    {ready
                      ? areaStat?.wrong
                        ? `오답 ${areaStat.wrong}`
                        : `${solved}/${total} 풀이`
                      : "—"}
                  </span>
                </div>
                <div className="card-deck-bar" aria-hidden="true">
                  <span style={{ width: `${Math.max(0, pct)}%` }} />
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
