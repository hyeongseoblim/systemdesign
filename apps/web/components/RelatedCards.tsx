"use client";

import Link from "next/link";
import { Card } from "@astryxdesign/core/Card";
import { AreaBadge } from "@/components/StudyBadges";
import { stripMd, type CardSummary } from "@/lib/api";
import "@/styles/tracks-routine.css";

export interface RelatedCardsProps {
  cards: CardSummary[];
  currentTrackTitle?: string;
  returnTo?: string;
}

export default function RelatedCards({
  cards,
  currentTrackTitle,
  returnTo,
}: RelatedCardsProps) {
  if (cards.length === 0) return null;

  const query = returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : "";

  return (
    <section className="related-cards-section" aria-label="이어서 보면 좋은 연관 카드">
      <div className="related-cards-head">
        <h3>이어서 보면 좋은 연관 카드</h3>
        {currentTrackTitle && (
          <span className="related-cards-track-chip">{currentTrackTitle}</span>
        )}
      </div>

      <div className="related-cards-grid">
        {cards.map((card) => {
          const summary = card.summary ? stripMd(card.summary) : "";
          return (
            <Link
              key={card.id}
              href={`/cards/${card.id}${query}`}
              className={`related-card-link a-${card.area}`}
            >
              <Card className="related-card">
                <div className="related-card-top">
                  <AreaBadge area={card.area} />
                  <span className="related-card-arrow" aria-hidden="true">
                    ↗
                  </span>
                </div>
                <h4 className="related-card-title">{card.title}</h4>
                {summary && summary !== card.title && (
                  <p className="related-card-summary">{summary}</p>
                )}
              </Card>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
