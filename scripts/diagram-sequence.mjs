// Executed in the generation browser. Renders Mermaid sequence diagrams as clean,
// high-contrast visual swimlane SVGs with automatic light/dark mode support.
export function sequenceSvg(actors, messages, types, title) {
  const escape = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const clean = value => {
    const text = String(value ?? '')
      .replace(/<br\s*\/?\s*>/gi, '\n')
      .replace(/\\n/g, '\n')
      .replace(/(?<!&)#(\d+);/g, '&#$1;')
      .replace(/ﬂ°°/g, '&#')
      .replace(/ﬂ°/g, '&')
      .replace(/¶ß/g, ';');
    const decoder = document.createElement('textarea');
    decoder.innerHTML = text;
    return decoder.value.trim();
  };

  const FONT_SANS = '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Segoe UI", sans-serif';
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  function measure(text, size, weight = 500) {
    ctx.font = `${weight} ${size}px ${FONT_SANS}`;
    return ctx.measureText(text).width;
  }

  function wrapLines(text, maxWidth, size = 13, weight = 500) {
    const result = [];
    for (const rawPara of clean(text).split('\n')) {
      const para = rawPara.trim();
      if (!para) continue;
      let line = '';
      // Prefer breaking on spaces or punctuation (/, ?, &, ,) when possible, fallback to char wrap
      const tokens = para.split(/(\s+|(?<=[/?&,·]))/);
      for (const token of tokens) {
        if (!token) continue;
        if (measure(line + token, size, weight) <= maxWidth) {
          line += token;
        } else if (!line.trim()) {
          // Single token wider than maxWidth: wrap by char
          for (const ch of token) {
            if (line && measure(line + ch, size, weight) > maxWidth) {
              result.push(line.trimEnd());
              line = '';
            }
            line += ch;
          }
        } else {
          result.push(line.trimEnd());
          const next = token.trimStart();
          if (measure(next, size, weight) <= maxWidth) {
            line = next;
          } else {
            line = '';
            for (const ch of next) {
              if (line && measure(line + ch, size, weight) > maxWidth) {
                result.push(line.trimEnd());
                line = '';
              }
              line += ch;
            }
          }
        }
      }
      if (line.trim()) result.push(line.trimEnd());
    }
    return result.length ? result : [''];
  }

  // Normalize actor list (preserve order, guarantee unique ids)
  const actorList = [];
  const actorIndex = new Map();
  for (const [id, info] of actors) {
    if (actorIndex.has(id)) continue;
    const labelText = (info?.box?.name ? clean(info.box.name) + '\n' : '') + clean(info?.description ?? id ?? '');
    actorIndex.set(id, actorList.length);
    actorList.push({ id, label: labelText || id });
  }
  const count = Math.max(actorList.length, 1);

  function actorIdx(id) {
    if (Array.isArray(id)) return actorIdx(id[0]);
    return actorIndex.has(id) ? actorIndex.get(id) : 0;
  }

  function actorName(id) {
    if (Array.isArray(id)) return id.map(actorName).join(' · ');
    const idx = actorIndex.get(id);
    return idx != null ? actorList[idx].label.replace(/\n/g, ' ') : clean(id ?? '');
  }

  // Dynamic column spacing so 2-4 actor diagrams are comfortably wide and 5-7 stay compact
  const colGap = count <= 2 ? 220 : count === 3 ? 190 : count === 4 ? 172 : count === 5 ? 156 : 142;
  const actorBoxMaxW = colGap - 18;
  const padX = 28;
  const leftMargin = padX + Math.ceil(actorBoxMaxW / 2);

  // Measure whether the rightmost actor has self-messages that need extra right margin
  let extraRight = 0;
  for (const msg of messages) {
    if (msg.from && msg.to && msg.from === msg.to && actorIdx(msg.from) === count - 1) {
      const txt = typeof msg.message === 'string' ? clean(msg.message) : '';
      const selfLines = wrapLines(txt, 175, 12.5, 500);
      const maxW = Math.max(...selfLines.map(l => measure(l, 12.5, 500)), 80);
      extraRight = Math.max(extraRight, Math.ceil(46 + maxW + 14 - actorBoxMaxW / 2));
    }
  }

  const colX = actorList.map((_, i) => leftMargin + i * colGap);
  const totalWidth = Math.ceil(leftMargin + (count - 1) * colGap + actorBoxMaxW / 2 + padX + Math.max(0, extraRight));

  // Prepare actor header boxes
  const actorHeaders = actorList.map((a, i) => {
    const lines = wrapLines(a.label, actorBoxMaxW - 20, 13, 600);
    const maxLineW = Math.max(...lines.map(l => measure(l, 13, 600)), 52);
    const w = Math.min(actorBoxMaxW, Math.max(92, Math.ceil(maxLineW + 24)));
    const h = Math.max(38, lines.length * 18 + 16);
    return { ...a, i, x: colX[i], w, h, lines };
  });
  const headerH = Math.max(...actorHeaders.map(a => a.h), 40);

  let y = 18;
  const titleParts = [];
  if (title) {
    const tLines = wrapLines(title, totalWidth - 48, 15, 700);
    tLines.forEach((line, idx) => {
      titleParts.push(`<text x="${totalWidth / 2}" y="${y + 16 + idx * 20}" text-anchor="middle" class="seq-title">${escape(line)}</text>`);
    });
    y += tLines.length * 20 + 14;
  }

  const headerTop = y;
  const lifelineStartY = headerTop + headerH;
  y = lifelineStartY + 26;

  // Scope definitions
  const starts = new Map([
    [types.LOOP_START, 'LOOP'],
    [types.ALT_START, 'ALT'],
    [types.OPT_START, 'OPT'],
    [types.PAR_START, 'PAR'],
    [types.PAR_OVER_START, 'PAR'],
    [types.CRITICAL_START, 'CRITICAL'],
    [types.BREAK_START, 'BREAK'],
    [types.RECT_START, '구간'],
  ]);
  const ends = new Set([
    types.LOOP_END, types.ALT_END, types.OPT_END, types.PAR_END,
    types.CRITICAL_END, types.BREAK_END, types.RECT_END,
  ]);
  const branches = new Map([
    [types.ALT_ELSE, 'ELSE'],
    [types.PAR_AND, 'AND'],
    [types.CRITICAL_OPTION, 'OPTION'],
  ]);
  const dotted = new Set([
    types.DOTTED, types.DOTTED_CROSS, types.DOTTED_OPEN,
    types.DOTTED_POINT, types.BIDIRECTIONAL_DOTTED,
  ]);

  const scopeLayer = [];
  const foregroundLayer = [];
  const activeScopes = [];
  let stepNum = 0;

  for (const message of messages) {
    const type = message.type;
    const text = typeof message.message === 'string' ? clean(message.message) : '';
    if (type === types.AUTONUMBER || type === types.ACTIVE_START || type === types.ACTIVE_END) continue;

    if (starts.has(type)) {
      const kind = starts.get(type);
      const depth = activeScopes.length;
      const scopeTop = y - 6;
      activeScopes.push({ kind, label: text, depth, yStart: scopeTop, branches: [] });
      y += 30;
    } else if (branches.has(type)) {
      const current = activeScopes[activeScopes.length - 1];
      if (current) {
        y += 6;
        current.branches.push({ kind: branches.get(type), label: text, y });
        y += 28;
      }
    } else if (ends.has(type)) {
      const finished = activeScopes.pop();
      if (finished) {
        const yEnd = y + 4;
        const inset = 12 + finished.depth * 8;
        const sx = inset;
        const sw = totalWidth - inset * 2;
        const sh = yEnd - finished.yStart;
        const tagW = Math.max(46, Math.ceil(measure(finished.kind, 11, 700) + 18));
        scopeLayer.push(
          `<g class="seq-scope">` +
          `<rect x="${sx}" y="${finished.yStart}" width="${sw}" height="${sh}" rx="8" class="seq-scope-box"/>` +
          `<path d="M ${sx} ${finished.yStart + 8} Q ${sx} ${finished.yStart} ${sx + 8} ${finished.yStart} L ${sx + tagW} ${finished.yStart} L ${sx + tagW} ${finished.yStart + 14} L ${sx + tagW - 8} ${finished.yStart + 22} L ${sx} ${finished.yStart + 22} Z" class="seq-scope-tab"/>` +
          `<text x="${sx + (tagW - 4) / 2}" y="${finished.yStart + 15}" text-anchor="middle" class="seq-scope-tab-text">${escape(finished.kind)}</text>` +
          (finished.label ? `<text x="${sx + tagW + 10}" y="${finished.yStart + 15}" class="seq-scope-cond">[${escape(finished.label)}]</text>` : '') +
          finished.branches.map(b =>
            `<line x1="${sx}" y1="${b.y}" x2="${sx + sw}" y2="${b.y}" class="seq-scope-divider"/>` +
            `<text x="${sx + 10}" y="${b.y + 16}" class="seq-scope-cond">${escape(b.kind)}${b.label ? ` [${escape(b.label)}]` : ''}</text>`
          ).join('') +
          `</g>`
        );
        y = yEnd + 18;
      }
    } else if (type === types.NOTE) {
      const fromI = actorIdx(message.from);
      const toI = message.to != null ? actorIdx(message.to) : fromI;
      const minI = Math.min(fromI, toI);
      const maxI = Math.max(fromI, toI);
      const center = (colX[minI] + colX[maxI]) / 2;
      const spanW = Math.max(colX[maxI] - colX[minI] + 128, Math.min(totalWidth - 48, 280));
      const maxNoteW = Math.min(totalWidth - 36, Math.max(spanW, 240));
      const noteLines = wrapLines(text, maxNoteW - 28, 12.5, 500);
      const contentW = Math.max(...noteLines.map(l => measure(l, 12.5, 500)), 110);
      const boxW = Math.min(maxNoteW, Math.max(Math.min(spanW, maxNoteW), Math.ceil(contentW + 30)));
      let boxX = Math.round(center - boxW / 2);
      if (boxX < 18) boxX = 18;
      if (boxX + boxW > totalWidth - 18) boxX = totalWidth - 18 - boxW;
      const boxH = noteLines.length * 18 + 16;

      foregroundLayer.push(
        `<g class="seq-note">` +
        `<rect x="${boxX}" y="${y}" width="${boxW}" height="${boxH}" rx="7" class="seq-note-box"/>` +
        `<rect x="${boxX}" y="${y}" width="3.5" height="${boxH}" rx="2" class="seq-note-accent"/>` +
        noteLines.map((line, i) =>
          `<text x="${boxX + 14}" y="${y + 20 + i * 18}" class="seq-note-text">${escape(line)}</text>`
        ).join('') +
        `</g>`
      );
      y += boxH + 18;
    } else {
      stepNum++;
      const fromI = actorIdx(message.from);
      const toI = actorIdx(message.to);
      const x1 = colX[fromI];
      const x2 = colX[toI];
      const isReply = dotted.has(type);
      const isSelf = fromI === toI;

      if (isSelf) {
        const loopW = 34;
        const availRight = totalWidth - (x1 + loopW + 18);
        const maxSelfW = Math.max(130, Math.min(200, availRight));
        const msgLines = wrapLines(text || actorName(message.from), maxSelfW, 12.5, 500);
        const labelW = Math.max(...msgLines.map(l => measure(l, 12.5, 500)), 40);
        const loopH = Math.max(28, msgLines.length * 17 + 8);
        const topY = y + 4;
        const botY = topY + loopH;
        const textX = x1 + loopW + 10;
        const textStartY = topY + (loopH - (msgLines.length - 1) * 17) / 2 + 4;

        // Halo behind label to mask neighboring lifelines
        const haloW = Math.min(labelW + 14, totalWidth - textX - 8);
        const haloH = msgLines.length * 17 + 8;
        foregroundLayer.push(
          `<g class="seq-msg">` +
          `<path d="M ${x1} ${topY} H ${x1 + loopW - 6} Q ${x1 + loopW} ${topY} ${x1 + loopW} ${topY + 6} V ${botY - 6} Q ${x1 + loopW} ${botY} ${x1 + loopW - 6} ${botY} H ${x1 + 3}" fill="none" class="${isReply ? 'seq-line-reply' : 'seq-line-call'}" marker-end="url(#${isReply ? 'arrow-reply' : 'arrow-call'})"/>` +
          `<circle cx="${x1}" cy="${topY}" r="9" class="seq-step-bg"/>` +
          `<text x="${x1}" y="${topY + 3.5}" text-anchor="middle" class="seq-step-num">${stepNum}</text>` +
          `<rect x="${textX - 5}" y="${topY + (loopH - haloH) / 2}" width="${haloW}" height="${haloH}" rx="4" class="seq-label-halo"/>` +
          msgLines.map((line, i) =>
            `<text x="${textX}" y="${textStartY + i * 17}" class="seq-msg-text">${escape(line)}</text>`
          ).join('') +
          `</g>`
        );
        y = botY + 22;
      } else {
        const span = Math.abs(x2 - x1);
        const maxLabelW = Math.max(130, span - 24);
        const msgLines = wrapLines(text, maxLabelW, 13, 500);
        const lineH = 18;
        const textBlockH = msgLines.length * lineH;
        const maxMeasured = Math.max(...msgLines.map(l => measure(l, 13, 500)), 30);
        const midX = (x1 + x2) / 2;
        const arrowY = y + textBlockH + 8;

        // Keep label halo neatly centered without clipping outside canvas
        const badgeGap = 22;
        const totalLabelW = Math.min(span - 8, maxMeasured + badgeGap + 12);
        const haloW = Math.max(maxMeasured + 16, 44);
        let haloX = midX - haloW / 2;
        if (haloX < 14) haloX = 14;
        if (haloX + haloW > totalWidth - 14) haloX = totalWidth - 14 - haloW;
        const textCenterX = haloX + haloW / 2;

        const dir = x2 > x1 ? 1 : -1;
        const lineStartX = x1 + dir * 10;
        const lineEndX = x2 - dir * 3;
        const badgeX = x1 + dir * 11;

        foregroundLayer.push(
          `<g class="seq-msg">` +
          `<rect x="${haloX}" y="${y - 2}" width="${haloW}" height="${textBlockH + 4}" rx="4" class="seq-label-halo"/>` +
          msgLines.map((line, i) =>
            `<text x="${textCenterX}" y="${y + 13 + i * lineH}" text-anchor="middle" class="seq-msg-text">${escape(line)}</text>`
          ).join('') +
          `<line x1="${lineStartX}" y1="${arrowY}" x2="${lineEndX}" y2="${arrowY}" class="${isReply ? 'seq-line-reply' : 'seq-line-call'}" marker-end="url(#${isReply ? 'arrow-reply' : 'arrow-call'})"/>` +
          `<circle cx="${badgeX}" cy="${arrowY}" r="9" class="${isReply ? 'seq-step-bg-reply' : 'seq-step-bg'}"/>` +
          `<text x="${badgeX}" y="${arrowY + 3.5}" text-anchor="middle" class="seq-step-num">${stepNum}</text>` +
          `</g>`
        );
        y = arrowY + 24;
      }
    }
  }
  if (activeScopes.length) throw new Error('Unclosed sequence control scope');

  const showBottomActors = y > 540;
  const lifelineEndY = y + 4;
  const totalHeight = Math.ceil(showBottomActors ? lifelineEndY + headerH + 22 : lifelineEndY + 18);

  function renderActorPill(a, topY) {
    const colorClass = `a${a.i % 7}`;
    const textStartY = topY + (a.h - (a.lines.length - 1) * 18) / 2 + 4.5;
    return (
      `<g class="seq-actor ${colorClass}">` +
      `<rect x="${a.x - a.w / 2}" y="${topY}" width="${a.w}" height="${a.h}" rx="8" class="seq-actor-box"/>` +
      a.lines.map((line, idx) =>
        `<text x="${a.x}" y="${textStartY + idx * 18}" text-anchor="middle" class="seq-actor-text">${escape(line)}</text>`
      ).join('') +
      `</g>`
    );
  }

  const lifelines = actorHeaders.map(a =>
    `<line x1="${a.x}" y1="${lifelineStartY}" x2="${a.x}" y2="${lifelineEndY}" class="seq-lifeline"/>`
  ).join('');
  const topActors = actorHeaders.map(a => renderActorPill(a, headerTop)).join('');
  const bottomActors = showBottomActors ? actorHeaders.map(a => renderActorPill(a, lifelineEndY)).join('') : '';

  const css = `
    svg {
      --bg: #ffffff;
      --ink: #0f172a;
      --muted: #475569;
      --lifeline: #cbd5e1;
      --arrow: #1e293b;
      --arrow-reply: #64748b;
      --step-bg: #2563eb;
      --step-bg-reply: #64748b;
      --step-ink: #ffffff;
      --scope-bg: transparent;
      --scope-border: #94a3b8;
      --scope-tab: #334155;
      --scope-tab-ink: #ffffff;
      --note-bg: #fffbeb;
      --note-border: #fcd34d;
      --note-accent: #f59e0b;
      --note-ink: #451a03;
      font-family: ${FONT_SANS};
    }
    .a0 { --afill: #eff6ff; --astroke: #3b82f6; --aink: #1e3a8a; }
    .a1 { --afill: #ecfdf5; --astroke: #10b981; --aink: #065f46; }
    .a2 { --afill: #f5f3ff; --astroke: #8b5cf6; --aink: #4c1d95; }
    .a3 { --afill: #fff7ed; --astroke: #f97316; --aink: #7c2d12; }
    .a4 { --afill: #fff1f2; --astroke: #f43f5e; --aink: #881337; }
    .a5 { --afill: #ecfeff; --astroke: #06b6d4; --aink: #155e75; }
    .a6 { --afill: #eef2ff; --astroke: #6366f1; --aink: #312e81; }
    @media (prefers-color-scheme: dark) {
      svg {
        --bg: #16191f;
        --ink: #edf2f7;
        --muted: #94a3b8;
        --lifeline: #334155;
        --arrow: #cbd5e1;
        --arrow-reply: #94a3b8;
        --step-bg: #3b82f6;
        --step-bg-reply: #475569;
        --step-ink: #ffffff;
        --scope-bg: transparent;
        --scope-border: #475569;
        --scope-tab: #475569;
        --scope-tab-ink: #f8fafc;
        --note-bg: #2b2414;
        --note-border: #78591c;
        --note-accent: #f59e0b;
        --note-ink: #fef3c7;
      }
      .a0 { --afill: #172554; --astroke: #60a5fa; --aink: #dbeafe; }
      .a1 { --afill: #064e3b; --astroke: #34d399; --aink: #d1fae5; }
      .a2 { --afill: #2e1065; --astroke: #a78bfa; --aink: #ede9fe; }
      .a3 { --afill: #431407; --astroke: #fb923c; --aink: #ffedd5; }
      .a4 { --afill: #4c0519; --astroke: #fb7185; --aink: #ffe4e6; }
      .a5 { --afill: #083344; --astroke: #22d3ee; --aink: #cffafe; }
      .a6 { --afill: #1e1b4b; --astroke: #818cf8; --aink: #e0e7ff; }
    }
    .seq-bg { fill: var(--bg); }
    .seq-title { font-size: 15px; font-weight: 700; fill: var(--ink); }
    .seq-lifeline { stroke: var(--lifeline); stroke-width: 1.5; stroke-dasharray: 5 5; }
    .seq-actor-box { fill: var(--afill); stroke: var(--astroke); stroke-width: 1.5; }
    .seq-actor-text { font-size: 13px; font-weight: 600; fill: var(--aink); }
    .seq-line-call { stroke: var(--arrow); stroke-width: 1.75; }
    .seq-line-reply { stroke: var(--arrow-reply); stroke-width: 1.6; stroke-dasharray: 5 4; }
    .seq-arrow-call { fill: var(--arrow); }
    .seq-arrow-reply { fill: var(--arrow-reply); }
    .seq-step-bg { fill: var(--step-bg); }
    .seq-step-bg-reply { fill: var(--step-bg-reply); }
    .seq-step-num { font-size: 10.5px; font-weight: 700; fill: var(--step-ink); }
    .seq-label-halo { fill: var(--bg); opacity: 0.94; }
    .seq-msg-text { font-size: 13px; font-weight: 500; fill: var(--ink); }
    .seq-note-box { fill: var(--note-bg); stroke: var(--note-border); stroke-width: 1.25; }
    .seq-note-accent { fill: var(--note-accent); }
    .seq-note-text { font-size: 12.5px; font-weight: 500; fill: var(--note-ink); }
    .seq-scope-box { fill: var(--scope-bg); stroke: var(--scope-border); stroke-width: 1.25; }
    .seq-scope-tab { fill: var(--scope-tab); }
    .seq-scope-tab-text { font-size: 10.5px; font-weight: 700; fill: var(--scope-tab-ink); letter-spacing: 0.04em; }
    .seq-scope-cond { font-size: 12px; font-weight: 600; fill: var(--muted); }
    .seq-scope-divider { stroke: var(--scope-border); stroke-width: 1.25; stroke-dasharray: 5 4; }
  `.replace(/\s+/g, ' ').trim();

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} ${totalHeight}" width="${totalWidth}" height="${totalHeight}" role="img">` +
    `<title>${escape(title || '시퀀스 다이어그램')}</title>` +
    `<style>${css}</style>` +
    `<defs>` +
    `<marker id="arrow-call" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 1.2 L 9 5 L 0 8.8 z" class="seq-arrow-call"/></marker>` +
    `<marker id="arrow-reply" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 1.5 L 8.5 5 L 0 8.5 z" class="seq-arrow-reply"/></marker>` +
    `</defs>` +
    `<rect x="0" y="0" width="${totalWidth}" height="${totalHeight}" class="seq-bg"/>` +
    titleParts.join('') +
    lifelines +
    scopeLayer.join('') +
    topActors +
    foregroundLayer.join('') +
    bottomActors +
    `</svg>`
  );
}
