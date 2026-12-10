"use client";

import CardDiagram, { hasDiagramImage } from "./CardDiagram";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkCjkFriendly from "remark-cjk-friendly";
import rehypeHighlight from "rehype-highlight";
import { stripTrailingQnaSection } from "@/lib/deck";
import { sectionId } from "@/lib/reading";
import { Children, isValidElement, type ReactNode } from "react";

type HtmlNode = { type?: string; tagName?: string; value?: string; children?: HtmlNode[]; properties?: Record<string, unknown> };
function nodeText(node: HtmlNode): string {
  return node.value ?? node.children?.map(nodeText).join("") ?? "";
}
/** Keep real table semantics while providing labels for the narrow-screen layout. */
function labelTableCells() {
  return (tree: HtmlNode) => {
    function visit(node: HtmlNode) {
      if (node.tagName === "table") {
        const head = node.children?.find(child => child.tagName === "thead");
        const headers = head?.children?.find(child => child.tagName === "tr")?.children?.filter(child => child.tagName === "th").map(nodeText) ?? [];
        const body = node.children?.find(child => child.tagName === "tbody");
        for (const row of body?.children ?? []) {
          row.children?.filter(cell => cell.tagName === "td").forEach((cell, index) => {
            cell.properties = { ...cell.properties, "data-label": headers[index]?.trim() || (index === 0 ? "항목" : `${index + 1}번째 항목`) };
          });
        }
      }
      node.children?.forEach(visit);
    }
    visit(tree);
  };
}

/** React 노드 트리에서 텍스트만 평탄화 (callout 분류용) */
function flatText(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(flatText).join("");
  if (typeof node === "object" && "props" in node) {
    return flatText((node as { props: { children?: ReactNode } }).props.children);
  }
  return "";
}

/** 콜아웃 종류 감지 — `> **면접 포인트**` / `> **실무 함정**` / `> **팁**` 패턴 */
function calloutKind(children: ReactNode): string | undefined {
  const head = flatText(children).trim().slice(0, 30);
  if (/면접/.test(head)) return "interview";
  if (/함정|주의|안티패턴|실수|경고/.test(head)) return "warn";
  if (/팁|권장|체크리스트|요령/.test(head)) return "tip";
  return undefined;
}

const CALLOUT_FALLBACK_TITLES: Record<string, string> = {
  interview: "면접 포인트 확인하기",
  warn: "실무 함정 확인하기",
  tip: "핵심 팁 확인하기",
};

function splitCalloutContent(children: ReactNode, kind: string): { summary: string; body: ReactNode } {
  const items = Children.toArray(children).filter((child) => !(typeof child === "string" && child.trim() === ""));
  if (items.length >= 2 && isValidElement(items[0])) {
    const firstText = flatText(items[0]).trim();
    if (firstText.length > 0 && firstText.length <= 90) {
      return { summary: firstText, body: items.slice(1) };
    }
  }
  return { summary: CALLOUT_FALLBACK_TITLES[kind] ?? "핵심 포인트 확인하기", body: items };
}

/** 마크다운 본문 렌더 — 코드 하이라이팅 · Callout · 표 래핑 · Mermaid */
export default function CardBody({
  md: rawMd,
  collapsibleCallouts = false,
}: {
  md: string;
  collapsibleCallouts?: boolean;
}) {
  const md = stripTrailingQnaSection(rawMd);
  return (
    <div className="content">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkCjkFriendly]}
        rehypePlugins={[rehypeHighlight, labelTableCells]}
        components={{
          h2({ children }) { return <h2 id={sectionId(flatText(children))}>{children}</h2>; },
          pre({ children, ...props }) {
            // 코드 블록 언어 라벨 추출
            let lang: string | undefined;
            const child = Array.isArray(children) ? children[0] : children;
            if (
              child &&
              typeof child === "object" &&
              "props" in child &&
              typeof (child as { props: { className?: string } }).props
                .className === "string"
            ) {
              lang = /language-(\w+)/.exec(
                (child as { props: { className: string } }).props.className
              )?.[1];
            }
            const source = flatText(children).trim();
            if (lang === "mermaid" || hasDiagramImage(source)) return <CardDiagram source={source} />;
            return (
              <div className="codeblock">
                {lang && <span className="lang">{lang}</span>}
                <pre {...props}>{children}</pre>
              </div>
            );
          },
          blockquote({ children, ...props }) {
            const kind = calloutKind(children);
            if (collapsibleCallouts && kind) {
              const { summary, body } = splitCalloutContent(children, kind);
              return (
                <details className="step-callout" data-co={kind}>
                  <summary className="step-callout-trigger">
                    <span className="step-callout-title">{summary}</span>
                    <span className="step-callout-hint" aria-hidden="true">탭해서 확인</span>
                  </summary>
                  <div className="step-callout-body">{body}</div>
                </details>
              );
            }
            return (
              <blockquote data-co={kind} {...props}>
                {children}
              </blockquote>
            );
          },
          table({ children, ...props }) {
            return (
              <div className="table-container">
                <div className="table-wrap" role="region" aria-label="학습 내용 표" tabIndex={0}>
                  <table {...props}>{children}</table>
                </div>
              </div>
            );
          },
        }}
      >
        {md}
      </ReactMarkdown>
    </div>
  );
}
