"use client";

import Link from "next/link";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { AreaBadge, ModeBadge } from "@/components/StudyBadges";
import DifficultyDots from "@/components/DifficultyDots";
import SaveOfflineCard from "@/components/SaveOfflineCard";
import type { LearningMode, TopicArea } from "@/lib/api";

export function DetailTopBar({ backHref, cardId }: { backHref: string; cardId: string }) {
  return (
    <div className="detail-topbar">
      <Button as={Link} href={backHref} variant="ghost" size="sm" className="app-control back" label="← 목록으로" />
      <SaveOfflineCard key={cardId} cardId={cardId} />
    </div>
  );
}

export function DetailHero({
  area,
  mode,
  difficulty,
  title,
  summary,
  isAI,
  qualityScore,
  published,
}: {
  area: TopicArea;
  mode: LearningMode;
  difficulty: number;
  title: string;
  summary: string | null;
  isAI: boolean;
  qualityScore: number | null;
  published: string | null;
}) {
  return (
    <header>
      <Card className="detail-hero">
        <div className="meta">
          <AreaBadge area={area} />
          <ModeBadge mode={mode} />
          <DifficultyDots level={difficulty} />
        </div>
        <h1>{title}</h1>
        {summary && summary !== title && <p className="lede">{summary}</p>}
        <div className="byline">
          <span>{isAI ? "AI 생성" : "직접 큐레이션"}</span>
          {isAI && qualityScore != null && <span>품질 {qualityScore}점</span>}
          {published && <span>{published}</span>}
        </div>
      </Card>
    </header>
  );
}

export function StarterExampleCard({ example }: { example: string }) {
  return (
    <Card className="starter-example">
      <strong>예를 들면</strong>
      <p>{example}</p>
    </Card>
  );
}
