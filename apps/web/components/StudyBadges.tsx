"use client";

import { Badge, type BadgeVariant } from "@astryxdesign/core/Badge";
import { AREA_LABELS, MODE_LABELS, type LearningMode, type TopicArea } from "@/lib/api";
import { AreaIcon, ModeIcon } from "@/lib/design";

export const AREA_BADGE_VARIANT: Record<TopicArea, BadgeVariant> = {
  SYSTEM_DESIGN: "blue",
  LOGISTICS: "orange",
  BACKEND_DEV: "green",
  BACKEND_ARCHITECTURE: "purple",
  DATABASE: "yellow",
  INFRA: "red",
  CS: "teal",
  AI: "pink",
};

export function AreaBadge({ area, className }: { area: TopicArea; className?: string }) {
  return (
    <Badge
      className={className ? `badge ${className}` : "badge"}
      variant={AREA_BADGE_VARIANT[area]}
      icon={<AreaIcon area={area} size={13} />}
      label={AREA_LABELS[area]}
    />
  );
}

export function ModeBadge({ mode, className }: { mode: LearningMode; className?: string }) {
  return (
    <Badge
      className={className ? `badge mode ${className}` : "badge mode"}
      variant="neutral"
      icon={<ModeIcon mode={mode} size={12} />}
      label={MODE_LABELS[mode] ?? mode}
    />
  );
}

export function StudyStateBadge({
  review,
  done,
  read,
}: {
  review: boolean;
  done: boolean;
  read: boolean;
}) {
  return (
    <Badge
      variant={review ? "warning" : done ? "success" : read ? "info" : "neutral"}
      label={review ? "복습 필요" : done ? "완료" : read ? "학습 중" : "새 학습"}
    />
  );
}
