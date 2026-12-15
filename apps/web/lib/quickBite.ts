import { stripMd } from "./api";
import type { QuizQuestion } from "./quiz";

export interface QuickBiteGuideInput {
  questions?: Array<{ points?: string[] }>;
}

export interface QuickBiteSummary {
  takeaway: string;
  keyPoints: string[];
  keyDiagramSource: string | null;
  warmupQuiz: QuizQuestion | null;
  estimatedSeconds: number;
}

const MAX_TAKEAWAY_LENGTH = 220;

function normalizeText(value: string): string {
  return stripMd(value).replace(/\s+/g, " ").trim();
}

function truncateText(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength - 1).trimEnd()}…`;
}

function extractFirstParagraph(contentMd: string): string {
  const lines = contentMd.split(/\r?\n/);
  let inFence = false;
  const collected: string[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (/^(```|~~~)/.test(trimmed)) {
      inFence = !inFence;
      if (collected.length > 0) break;
      continue;
    }
    if (inFence) continue;

    const isStructural =
      trimmed.length === 0 ||
      trimmed.startsWith(">") ||
      trimmed.startsWith("#") ||
      trimmed.startsWith("|") ||
      /^(-{3,}|\*{3,}|_{3,})$/.test(trimmed);

    if (isStructural) {
      if (collected.length > 0) break;
      continue;
    }

    collected.push(trimmed);
  }

  return normalizeText(collected.join(" "));
}

function extractSectionHeadings(contentMd: string): string[] {
  const lines = contentMd.split(/\r?\n/);
  let inFence = false;
  const result: string[] = [];

  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence || !/^##\s+/.test(line)) continue;
    const rawTitle = line.replace(/^##\s+/, "");
    const cleaned = normalizeText(rawTitle)
      .replace(/[*`]/g, "")
      .replace(/^\d+\.\s*/, "")
      .trim();
    if (!cleaned || /이해도 확인/.test(cleaned)) continue;
    result.push(cleaned);
  }

  return result;
}

function extractFirstMermaid(contentMd: string): string | null {
  const match = contentMd.match(/```mermaid\r?\n([\s\S]*?)```/);
  if (!match) return null;
  const source = match[1].trim();
  return source.length > 0 ? source : null;
}

export function extractQuickBite(
  card: { title: string; summary: string | null; contentMd: string },
  quizzes: QuizQuestion[],
  guide?: QuickBiteGuideInput,
): QuickBiteSummary {
  const summaryText = card.summary ? normalizeText(card.summary) : "";
  const paragraphText = summaryText ? "" : extractFirstParagraph(card.contentMd);
  const fallbackTitle = normalizeText(card.title) || card.title.trim();

  const takeaway = summaryText
    ? summaryText
    : paragraphText
      ? truncateText(paragraphText, MAX_TAKEAWAY_LENGTH)
      : fallbackTitle;

  const keyPoints: string[] = [];
  const seenPoints = new Set<string>();

  const pushPoint = (candidate: string | undefined) => {
    if (!candidate || keyPoints.length >= 3) return;
    const cleaned = normalizeText(candidate);
    if (!cleaned || seenPoints.has(cleaned)) return;
    seenPoints.add(cleaned);
    keyPoints.push(cleaned);
  };

  if (guide?.questions) {
    for (const item of guide.questions) {
      pushPoint(item.points?.[0]);
      if (keyPoints.length >= 3) break;
    }
  }

  if (keyPoints.length < 3) {
    for (const heading of extractSectionHeadings(card.contentMd)) {
      pushPoint(heading);
      if (keyPoints.length >= 3) break;
    }
  }

  if (keyPoints.length === 0) {
    keyPoints.push(card.title);
  }

  const keyDiagramSource = extractFirstMermaid(card.contentMd);
  const warmupQuiz = quizzes.find((q) => q.type === "blank") ?? quizzes[0] ?? null;
  const estimatedSeconds = keyDiagramSource ? 120 : 90;

  return {
    takeaway,
    keyPoints,
    keyDiagramSource,
    warmupQuiz,
    estimatedSeconds,
  };
}
