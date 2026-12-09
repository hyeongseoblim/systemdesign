"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "@astryxdesign/core";
import images from "@/content/diagrams.json";

type DiagramImage = { src: string; width: number; height: number; panels: { offset: number; width: number; height: number }[] };
const diagrams = images as Record<string, DiagramImage>;
export const diagramSource = (source: string) => source.trim().replace(/\r\n/g, "\n");
export const hasDiagramImage = (source: string) => !!diagrams[diagramSource(source)];

function diagramKindLabel(code: string): string {
  const head = code.split("\n")[0].trim();
  if (head.startsWith("sequenceDiagram")) return "시퀀스 다이어그램";
  if (head.startsWith("stateDiagram")) return "상태 다이어그램";
  if (head.startsWith("erDiagram")) return "ER 다이어그램";
  if (head.startsWith("classDiagram")) return "클래스 다이어그램";
  if (head.startsWith("flowchart") || head.startsWith("graph")) return "흐름도";
  return "구조도";
}

function normalizeFallbackMermaid(src: string): string {
  let code = src
    .replace(/^(\s*(?:flowchart|graph))\s+(?:LR|RL)\b/m, "$1 TB")
    .replace(/^(\s*direction\s+)(?:LR|RL)\b/gm, "$1TB")
    .replace(/\|""\|/g, "");
  if (/^\s*(?:flowchart|graph)\b/m.test(code) && /\bsubgraph\b/.test(code)) {
    const lines = code.split("\n");
    const out: string[] = [];
    for (let i = 0; i < lines.length; i++) {
      out.push(lines[i]);
      if (/^\s*subgraph\b/.test(lines[i])) {
        let j = i + 1;
        while (j < lines.length && !lines[j].trim()) j++;
        if (j < lines.length && !/^\s*direction\s+/i.test(lines[j])) {
          const indent = (lines[i].match(/^(\s*)/)?.[1] || "") + "  ";
          out.push(`${indent}direction TB`);
        }
      }
    }
    code = out.join("\n");
  }
  return code;
}

/** Crisp adaptive diagram viewer with non-distorting scaling, inline scroll, and fullscreen zoom lightbox. */
export default function CardDiagram({ source }: { source: string }) {
  const code = diagramSource(source);
  const image = diagrams[code];
  const kind = diagramKindLabel(code);
  const [generated, setGenerated] = useState<DiagramImage>();
  const [failed, setFailed] = useState(false);
  const [width, setWidth] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [zoom, setZoom] = useState(1);
  const ref = useRef<HTMLElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragState = useRef<{ active: boolean; x: number; y: number; scrollLeft: number; scrollTop: number }>({
    active: false, x: 0, y: 0, scrollLeft: 0, scrollTop: 0,
  });
  const id = useId().replace(/:/g, "");

  useEffect(() => {
    const target = viewportRef.current ?? ref.current;
    if (!target) return;
    const update = () => setWidth(target.clientWidth);
    update();
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (image) return;
    let active = true;
    setGenerated(undefined);
    setFailed(false);
    (async () => {
      try {
        const mermaid = (await import("mermaid")).default;
        const font = '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Segoe UI", sans-serif';
        mermaid.initialize({
          startOnLoad: false,
          securityLevel: "strict",
          theme: "base",
          htmlLabels: false,
          fontFamily: font,
          themeVariables: {
            fontFamily: font,
            fontSize: "14.5px",
            background: "#ffffff",
            primaryColor: "#f8fafc",
            primaryTextColor: "#0f172a",
            primaryBorderColor: "#94a3b8",
            lineColor: "#475569",
            clusterBkg: "#f1f5f9",
            clusterBorder: "#cbd5e1",
            edgeLabelBackground: "#ffffff",
          },
          flowchart: { htmlLabels: false, useMaxWidth: false, curve: "basis", padding: 14, wrappingWidth: 175 },
        });
        const svgId = `fallback-${id}`;
        const { svg } = await mermaid.render(svgId, normalizeFallbackMermaid(code));
        const container = document.createElement("div");
        container.innerHTML = svg;
        const el = container.querySelector("svg");
        if (!el) throw new Error("Missing diagram image");
        const box = el.getAttribute("viewBox")!.split(/[ ,]+/).map(Number);
        const pad = 16;
        box[0] = Math.floor(box[0] - pad);
        box[1] = Math.floor(box[1] - pad);
        box[2] = Math.ceil(box[2] + pad * 2);
        box[3] = Math.ceil(box[3] + pad * 2);
        el.setAttribute("viewBox", box.join(" "));
        el.setAttribute("width", String(box[2]));
        el.setAttribute("height", String(box[3]));
        el.removeAttribute("style");
        for (const rect of el.querySelectorAll(".node rect, rect.basic")) {
          if (!rect.getAttribute("rx")) { rect.setAttribute("rx", "8"); rect.setAttribute("ry", "8"); }
        }
        const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        for (const [k, v] of Object.entries({ x: box[0], y: box[1], width: box[2], height: box[3], class: "dm-bg" })) {
          bg.setAttribute(k, String(v));
        }
        el.insertBefore(bg, el.firstChild);
        const styleEl = document.createElementNS("http://www.w3.org/2000/svg", "style");
        styleEl.textContent = `#${svgId} .dm-bg{fill:#ffffff}@media(prefers-color-scheme:dark){#${svgId} .dm-bg{fill:#16191f}#${svgId} .node rect,#${svgId} .node circle,#${svgId} .node polygon,#${svgId} .basic.label-container{fill:#222731;stroke:#4b5568}#${svgId} .cluster rect{fill:#1b2028;stroke:#384152}#${svgId} text,#${svgId} tspan{fill:#edf2f7}#${svgId} .edgeLabel rect,#${svgId} .labelBkg{fill:#16191f!important}#${svgId} .flowchart-link,#${svgId} .transition,#${svgId} line{stroke:#94a3b8}#${svgId} .marker,#${svgId} marker path{fill:#94a3b8!important;stroke:#94a3b8!important}}`;
        el.appendChild(styleEl);

        const w = box[2], h = box[3];
        const panels: DiagramImage["panels"] = [];
        if (w > 320) {
          const count = Math.ceil((w - 300) / 150) + 1;
          for (let i = 0; i < count; i++) {
            panels.push({ offset: (w - 300) * i / (count - 1), width: 300, height: h });
          }
        }
        const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(el))}`;
        if (active) setGenerated({ src, width: w, height: h, panels });
      } catch {
        if (active) setFailed(true);
      }
    })();
    return () => { active = false; };
  }, [code, id, image]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxOpen(false);
      else if (e.key === "+" || e.key === "=") setZoom(z => Math.min(3, +(z + 0.25).toFixed(2)));
      else if (e.key === "-") setZoom(z => Math.max(0.5, +(z - 0.25).toFixed(2)));
      else if (e.key === "0") setZoom(1);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [lightboxOpen]);

  const diagram = image ?? generated;
  const isScaledDown = !!(diagram && width > 0 && diagram.width > width * 1.15);
  const showDetails = !!(diagram && width > 0 && diagram.width > width * 1.25);

  // Never clip diagrams horizontally and never stretch narrow SVGs past their crisp natural width
  const imgStyle = diagram
    ? width > 0
      ? { width: `${Math.min(Math.round(diagram.width), Math.round(width))}px`, maxWidth: "100%" as const }
      : { width: `min(100%, ${Math.round(diagram.width)}px)`, maxWidth: "100%" as const }
    : undefined;

  function openLightbox() {
    if (!diagram) return;
    const vw = typeof window !== "undefined" ? window.innerWidth : 800;
    const availW = Math.max(320, vw - 40);
    if (vw < 640) {
      // On phones (e.g. Galaxy S26 Ultra), open at crisp 100%+ readable scale right away
      setZoom(diagram.width > availW ? 1.1 : 1);
    } else {
      const fit = Math.min(1.15, availW / diagram.width);
      setZoom(diagram.width <= availW ? 1 : Math.max(0.85, +fit.toFixed(2)));
    }
    setLightboxOpen(true);
  }

  function toggleQuickZoom() {
    if (!diagram || !stageRef.current) return;
    const availW = Math.max(240, stageRef.current.clientWidth - 28);
    const fitRatio = Math.max(0.5, Math.min(1.2, +(availW / diagram.width).toFixed(2)));
    setZoom(z => (z > fitRatio + 0.25 ? fitRatio : Math.max(1.4, +(fitRatio * 1.65).toFixed(2))));
  }

  function fitToLightbox() {
    if (!diagram || !stageRef.current) return;
    const availW = Math.max(240, stageRef.current.clientWidth - 40);
    const availH = Math.max(240, stageRef.current.clientHeight - 40);
    const ratio = Math.min(availW / diagram.width, availH / diagram.height, 1.5);
    setZoom(Math.max(0.5, +ratio.toFixed(2)));
  }

  function onStagePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === "touch") return; // Native touch scrolling is smoother
    const stage = stageRef.current;
    if (!stage) return;
    dragState.current = {
      active: true,
      x: e.clientX,
      y: e.clientY,
      scrollLeft: stage.scrollLeft,
      scrollTop: stage.scrollTop,
    };
    stage.setPointerCapture(e.pointerId);
  }

  function onStagePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragState.current.active || !stageRef.current) return;
    stageRef.current.scrollLeft = dragState.current.scrollLeft - (e.clientX - dragState.current.x);
    stageRef.current.scrollTop = dragState.current.scrollTop - (e.clientY - dragState.current.y);
  }

  function onStagePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!dragState.current.active) return;
    dragState.current.active = false;
    stageRef.current?.releasePointerCapture(e.pointerId);
  }

  return (
    <>
      <figure className="diagram-image" ref={ref} aria-label={`${kind} 다이어그램`}>
        {diagram ? (
          <>
            <div className="diagram-toolbar">
              <span className="diagram-kind">
                {kind}
                {isScaledDown && <span className="diagram-scroll-hint">· 눌러서 확대</span>}
              </span>
              <Button
                type="button"
                className="app-control"
                variant="ghost"
                size="sm"
                label="확대 보기"
                onClick={openLightbox}
                aria-label={`${kind} 크게 보기`}
              />
            </div>
            <div className="diagram-viewport" ref={viewportRef}>
              <img
                className="diagram-overview"
                src={diagram.src}
                width={diagram.width}
                height={diagram.height}
                style={imgStyle}
                alt={`${kind} 전체 보기`}
                loading="lazy"
                decoding="async"
                onClick={openLightbox}
                title="눌러서 크게 보기"
              />
            </div>
            {showDetails && (
              <p className="diagram-help">
                <a href={diagram.src} target="_blank" rel="noopener noreferrer">
                  새 탭에서 원본 보기 ↗
                </a>
              </p>
            )}
            <details className="diagram-description">
              <summary>다이어그램 텍스트 설명</summary>
              <pre>{code}</pre>
            </details>
          </>
        ) : failed ? (
          <>
            <figcaption>다이어그램을 표시하지 못했어요. 텍스트 설명으로 확인해 주세요.</figcaption>
            <pre>{code}</pre>
          </>
        ) : (
          <p role="status">다이어그램 이미지를 준비하고 있어요.</p>
        )}
      </figure>

      {lightboxOpen && diagram && typeof document !== "undefined" && createPortal(
        <div
          className="diagram-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`${kind} 확대 보기`}
          onClick={e => { if (e.target === e.currentTarget) setLightboxOpen(false); }}
        >
          <div className="diagram-lightbox-bar">
            <span className="diagram-lightbox-title">{kind}</span>
            <div className="diagram-lightbox-controls">
              <Button
                type="button"
                className="app-control"
                variant="secondary"
                size="sm"
                label="−"
                onClick={() => setZoom(z => Math.max(0.5, +(z - 0.25).toFixed(2)))}
                aria-label="축소"
              />
              <Button
                type="button"
                className="app-control"
                variant="ghost"
                size="sm"
                label={`${Math.round(zoom * 100)}%`}
                onClick={() => setZoom(1)}
                aria-label="원본 크기"
              />
              <Button
                type="button"
                className="app-control"
                variant="secondary"
                size="sm"
                label="+"
                onClick={() => setZoom(z => Math.min(3, +(z + 0.25).toFixed(2)))}
                aria-label="확대"
              />
              <Button
                type="button"
                className="app-control"
                variant="secondary"
                size="sm"
                label="맞춤"
                onClick={fitToLightbox}
              />
              <Button
                type="button"
                className="app-control"
                variant="primary"
                size="sm"
                label="닫기"
                onClick={() => setLightboxOpen(false)}
              />
            </div>
          </div>
          <div
            className="diagram-lightbox-stage"
            ref={stageRef}
            onPointerDown={onStagePointerDown}
            onPointerMove={onStagePointerMove}
            onPointerUp={onStagePointerUp}
            onPointerCancel={onStagePointerUp}
            onDoubleClick={toggleQuickZoom}
          >
            <div className="diagram-lightbox-canvas">
              <img
                src={diagram.src}
                width={Math.round(diagram.width * zoom)}
                height={Math.round(diagram.height * zoom)}
                style={{ width: `${Math.round(diagram.width * zoom)}px`, height: "auto" }}
                alt={`${kind} 확대 이미지`}
                draggable={false}
              />
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
}
