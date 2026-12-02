"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { ToggleButton } from "@astryxdesign/core/ToggleButton";
import { readKey, doneKey } from "@/lib/api";
import { Mastery, MASTERY_LABELS, masteryKey, readStudy, writeStorage } from "@/lib/study";

export default function LearnActions({ cardId, step = 3, compact = false }: {
  cardId: string; step?: number; compact?: boolean;
}) {
  const [done, setDone] = useState(false);
  const [mastery, setMastery] = useState<Mastery>();
  const [error, setError] = useState(false);

  useEffect(() => {
    function refresh() {
      const record = readStudy(cardId);
      setDone(!!record.done);
      setMastery(record.mastery);
    }
    refresh();
    window.addEventListener("study-change", refresh);
    window.addEventListener("storage", refresh);
    setError(!writeStorage(readKey(cardId), new Date().toISOString()));
    return () => {
      window.removeEventListener("study-change", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, [cardId]);

  function rate(value: Mastery | undefined) {
    if (!writeStorage(masteryKey(cardId), value ?? null)) { setError(true); return; }
    setMastery(value);
    setError(false);
  }

  function toggle() {
    if (!writeStorage(doneKey(cardId), done ? null : new Date().toISOString())) { setError(true); return; }
    setDone(!done);
    setError(false);
  }

  const nextLinks = done && (
    <div className="completion-next">
      <p role="status">오늘 한 장을 마쳤어요. 여기서 쉬어도 좋아요.</p>
      <div className="completion-next-actions">
        <Button as={Link} href="/" variant="primary" className="app-control" label="다음 학습 고르기 →" />
        <Button as={Link} href="/?view=review" variant="secondary" className="app-control" label="내 복습 목록" />
      </div>
    </div>
  );

  if (compact) {
    const isReview = mastery === "review" || mastery === "hint";
    return (
      <section id="complete" className="starter-record" aria-label="학습 기록">
        <Card className="starter-record-card">
          <div className="learn-actions-copy">
            <span>STEP 3</span>
            <div>
              <h2>오늘의 한 장, 여기까지</h2>
              <p aria-live="polite">
                {done ? "완료를 기록했어요. 홈에서 다음 학습을 확인할 수 있어요." : "답을 비교한 뒤 완료를 표시하면 홈의 다음 학습에 반영됩니다."}
              </p>
            </div>
          </div>
          <div className="starter-record-buttons">
            <ToggleButton
              className="app-control"
              label={done ? "✓ 학습 완료 · 표시 해제" : "학습 완료로 표시"}
              isPressed={done}
              onPressedChange={toggle}
            />
            <ToggleButton
              className="app-control"
              label={isReview ? "✓ 복습에 저장됨 · 해제" : "복습에 저장"}
              isPressed={isReview}
              onPressedChange={() => rate(isReview ? undefined : "review")}
            />
          </div>
          {error && <p className="form-error" role="alert">학습 기록을 저장하지 못했어요. 브라우저의 저장소 설정을 확인해 주세요.</p>}
          {nextLinks}
        </Card>
      </section>
    );
  }

  return (
    <section id="complete" className={`learn-actions ${done ? "is-done" : ""}`}>
      <Card className="learn-actions-card">
        <div className="learn-actions-copy">
          <span>STEP {step}</span>
          <div>
            <h2>본문 없이 설명할 수 있나요?</h2>
            <p>이해도를 선택하면 복습 목록에 반영됩니다. 학습 완료와 별도로 기록해요.</p>
          </div>
        </div>
        <div className="mastery-options" role="group" aria-label="이해도 자기 평가">
          {(Object.keys(MASTERY_LABELS) as Mastery[]).map((value) => (
            <ToggleButton
              key={value}
              className="app-control"
              label={MASTERY_LABELS[value]}
              isPressed={mastery === value}
              onPressedChange={() => rate(value)}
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
            onClick={toggle}
          />
        </div>
        {done && <p className="undo-hint">다시 누르면 완료 표시가 해제됩니다. 이해도 기록은 유지됩니다.</p>}
        {nextLinks}
        {error && <p className="form-error" role="alert">이 브라우저에 기록을 저장하지 못했어요. 저장소 사용 설정을 확인해 주세요.</p>}
      </Card>
    </section>
  );
}
