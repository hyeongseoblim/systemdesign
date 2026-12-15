"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import type { CardSummary } from "@/lib/api";
import type { StudyRecord } from "@/lib/study";
import {
  computeTrackProgress,
  getTrackById,
  STUDY_TRACKS,
  type StudyTrack,
  type TrackId,
} from "@/lib/tracks";
import "@/styles/tracks-routine.css";

export interface TrackSelectorProps {
  cards: CardSummary[];
  records: Record<string, StudyRecord>;
  activeTrackId: TrackId | null;
  onSelectTrack: (id: TrackId) => void;
  onClearTrack?: () => void;
  cardHref: (id: string) => string;
  rememberPosition?: () => void;
}

export default function TrackSelector({
  cards,
  records,
  activeTrackId,
  onSelectTrack,
  onClearTrack,
  cardHref,
  rememberPosition,
}: TrackSelectorProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const activeTrack = getTrackById(activeTrackId);

  function renderTrackOption(track: StudyTrack) {
    const progress = computeTrackProgress(track, cards, records);
    const isCurrent = track.id === activeTrackId;

    return (
      <button
        key={track.id}
        type="button"
        className={`track-option-btn${isCurrent ? " is-active" : ""}`}
        aria-pressed={isCurrent}
        onClick={() => {
          onSelectTrack(track.id);
          setPickerOpen(false);
        }}
      >
        <div className="track-option-top">
          <Badge variant={isCurrent ? "info" : "neutral"} label={track.badge} />
          <span className="track-option-count">
            {track.slugs.length}강 · {track.estimatedLabel}
          </span>
        </div>
        <span className="track-option-title">{track.title}</span>
        <span className="track-option-audience">{track.targetAudience}</span>
        {progress.doneCount > 0 && (
          <div className="track-option-progress">
            <span>
              {progress.doneCount} / {progress.total} 완료 ({progress.percent}%)
            </span>
            <div className="track-option-bar" aria-hidden="true">
              <span style={{ width: `${Math.min(100, progress.percent)}%` }} />
            </div>
          </div>
        )}
      </button>
    );
  }

  if (activeTrack) {
    const progress = computeTrackProgress(activeTrack, cards, records);
    const upcomingLessons = progress.orderedCards
      .map((card, index) => ({ card, number: index + 1 }))
      .filter(({ card }) => !records[card.id]?.done)
      .slice(0, 3);

    return (
      <section className="track-section" aria-label="진행 중인 학습 코스">
        <Card className="track-active-card">
          <div className="track-active-top">
            <div className="track-active-badges">
              <Badge variant="info" label={activeTrack.badge} />
              <span className="track-est-label">{activeTrack.estimatedLabel}</span>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="app-control"
              label={pickerOpen ? "닫기" : "코스 바꾸기"}
              onClick={() => setPickerOpen((open) => !open)}
            />
          </div>

          <div className="track-active-copy">
            <h3>{activeTrack.title}</h3>
            <p>{activeTrack.subtitle}</p>
          </div>

          <div className="track-progress-block">
            <div className="track-progress-meta">
              <span>
                진행률 <strong>{progress.doneCount}</strong> / {progress.total}
              </span>
              <strong>{progress.percent}%</strong>
            </div>
            <div
              className="track-progress-bar"
              role="progressbar"
              aria-label={`${activeTrack.title} 진행률`}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress.percent}
            >
              <span
                className={`track-progress-fill${progress.completed ? " is-complete" : ""}`}
                style={{ width: `${Math.min(100, progress.percent)}%` }}
              />
            </div>
          </div>

          {upcomingLessons.length > 0 && (
            <ol className="track-next-list" aria-label="다음 학습 카드">
              {upcomingLessons.map(({ card, number }) => (
                <li key={card.id}>
                  <Link
                    href={cardHref(card.id)}
                    onClick={rememberPosition}
                    className={`track-next-link a-${card.area}`}
                  >
                    <span className="track-next-num" aria-hidden="true">
                      {number}
                    </span>
                    <span className="track-next-title">{card.title}</span>
                    <span className="track-next-arrow" aria-hidden="true">
                      →
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
          )}

          <div className="track-active-footer">
            {progress.completed ? (
              <>
                <p className="track-complete-note">✓ 이 코스를 모두 완료했어요!</p>
                <Button
                  variant="secondary"
                  className="app-control"
                  label="다른 코스 고르기"
                  onClick={() => setPickerOpen(true)}
                />
              </>
            ) : progress.nextCard ? (
              <Button
                as={Link}
                href={cardHref(progress.nextCard.id)}
                onClick={rememberPosition}
                variant="primary"
                className="app-control"
                label={progress.doneCount === 0 ? "코스 첫 장 시작하기 →" : "다음 장 이어서 학습 →"}
              />
            ) : null}
          </div>

          {pickerOpen && (
            <div className="track-picker-panel">
              <div className="track-picker-head">
                <span>다른 학습 코스로 전환</span>
                {onClearTrack && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="app-control"
                    label="코스 선택 해제"
                    onClick={() => {
                      onClearTrack();
                      setPickerOpen(false);
                    }}
                  />
                )}
              </div>
              <div className="track-grid">{STUDY_TRACKS.map(renderTrackOption)}</div>
            </div>
          )}
        </Card>
      </section>
    );
  }

  return (
    <section className="track-section" aria-label="학습 코스 선택">
      <div className="track-section-head">
        <div>
          <h2>어디부터 시작할지 막막하다면 코스를 골라보세요</h2>
          <p>목표에 맞는 코스를 고르면 핵심 카드만 순서대로 안내해 드려요.</p>
        </div>
      </div>
      <div className="track-grid">{STUDY_TRACKS.map(renderTrackOption)}</div>
    </section>
  );
}
