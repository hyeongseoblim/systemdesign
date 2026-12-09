// Rebuild checked-in SVGs from the canonical Markdown; no API or database writes.
import { sequenceSvg } from './diagram-sequence.mjs';
import { chromium } from '../apps/web/node_modules/playwright/index.mjs';
import { createServer } from 'node:http';
import { readFile, readdir, mkdir, writeFile, unlink } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const web = path.join(root, 'apps/web');
const sources = new Map();

for (const file of (await readdir(path.join(root, 'apps/api/src/main/resources/content'))).sort()) {
  if (!file.endsWith('.md')) continue;
  const md = await readFile(path.join(root, 'apps/api/src/main/resources/content', file), 'utf8');
  for (const [, language, body] of md.matchAll(/^```([^\n]*)\n([\s\S]*?)^```/gm)) {
    const source = body.trim().replace(/\r\n/g, '\n');
    const linear = language.trim() === 'text' && (source.match(/→/g) || []).length >= 2 && !/[=()]/.test(source);
    const ascii = ['', 'text'].includes(language.trim()) && (/[┌┐└┘├┤│─]/.test(source) || source.includes('[Root]'));
    if (language.trim() === 'mermaid' || ascii || linear) sources.set(source, { file, ascii, linear });
  }
}

const server = createServer(async (req, res) => {
  try {
    const relative = decodeURIComponent(req.url.split('?')[0]);
    if (relative === '/') { res.setHeader('Content-Type', 'text/html'); res.end('<html><body></body></html>'); return; }
    const file = path.resolve(web, '.' + relative);
    if (!file.startsWith(web + path.sep)) { res.writeHead(403).end(); return; }
    res.setHeader('Content-Type', 'text/javascript');
    res.end(await readFile(file));
  } catch { res.writeHead(404).end(); }
});

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || (process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : undefined),
  headless: true,
});

try {
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.evaluate(async () => {
    window.mermaid = (await import('/node_modules/mermaid/dist/mermaid.esm.min.mjs')).default;
    const font = '-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Noto Sans KR", "Segoe UI", sans-serif';
    window.mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      theme: 'base',
      htmlLabels: false,
      fontFamily: font,
      themeVariables: {
        fontFamily: font,
        fontSize: '15.5px',
        background: '#ffffff',
        primaryColor: '#f8fafc',
        primaryTextColor: '#0f172a',
        primaryBorderColor: '#94a3b8',
        secondaryColor: '#eff6ff',
        secondaryTextColor: '#1e3a8a',
        secondaryBorderColor: '#93c5fd',
        tertiaryColor: '#f1f5f9',
        tertiaryTextColor: '#0f172a',
        tertiaryBorderColor: '#cbd5e1',
        lineColor: '#475569',
        textColor: '#0f172a',
        clusterBkg: '#f1f5f9',
        clusterBorder: '#cbd5e1',
        edgeLabelBackground: '#ffffff',
        noteBkgColor: '#fffbeb',
        noteTextColor: '#451a03',
        noteBorderColor: '#f59e0b',
        mainBkg: '#f8fafc',
        nodeBorder: '#94a3b8',
      },
      flowchart: {
        htmlLabels: false,
        useMaxWidth: false,
        curve: 'basis',
        padding: 11,
        wrappingWidth: 135,
        nodeSpacing: 18,
        rankSpacing: 36,
      },
      state: {
        useMaxWidth: false,
        padding: 10,
      },
      er: {
        useMaxWidth: false,
        fontSize: 13.5,
      },
      class: {
        useMaxWidth: false,
      },
    });
  });
  await page.addScriptTag({ content: `window.sequenceSvg = ${sequenceSvg.toString()}` });

  const manifest = {};
  const diagramsDir = path.join(web, 'public/diagrams');
  await mkdir(diagramsDir, { recursive: true });
  const writtenFiles = new Set();
  let index = 0;

  for (const [source, { file, ascii, linear }] of sources) {
    const hash = createHash('sha256').update(source).digest('hex').slice(0, 20);
    const result = await page.evaluate(async ({ source, index, ascii, linear }) => {
      // Color helpers for automatic light -> dark pastel conversion
      function parseColor(raw) {
        if (!raw) return null;
        const s = raw.trim().replace(/\s*!important\s*$/i, '').toLowerCase();
        if (s === 'none' || s === 'transparent') return null;
        let r, g, b;
        const hex3 = s.match(/^#([0-9a-f]{3})$/);
        const hex6 = s.match(/^#([0-9a-f]{6})$/);
        const rgb = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
        if (hex3) {
          r = parseInt(hex3[1][0] + hex3[1][0], 16);
          g = parseInt(hex3[1][1] + hex3[1][1], 16);
          b = parseInt(hex3[1][2] + hex3[1][2], 16);
        } else if (hex6) {
          r = parseInt(hex6[1].slice(0, 2), 16);
          g = parseInt(hex6[1].slice(2, 4), 16);
          b = parseInt(hex6[1].slice(4, 6), 16);
        } else if (rgb) {
          r = +rgb[1]; g = +rgb[2]; b = +rgb[3];
        } else {
          return null;
        }
        return { r, g, b, raw: s };
      }
      function rgbToHsl(r, g, b) {
        r /= 255; g /= 255; b /= 255;
        const max = Math.max(r, g, b), min = Math.min(r, g, b);
        let h = 0, s = 0, l = (max + min) / 2;
        if (max !== min) {
          const d = max - min;
          s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
          if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
          else if (max === g) h = ((b - r) / d + 2) / 6;
          else h = ((r - g) / d + 4) / 6;
        }
        return { h: h * 360, s, l };
      }
      function hslToHex(h, s, l) {
        const hue2rgb = (p, q, t) => {
          if (t < 0) t += 1; if (t > 1) t -= 1;
          if (t < 1 / 6) return p + (q - p) * 6 * t;
          if (t < 1 / 2) return q;
          if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
          return p;
        };
        const H = ((h % 360) + 360) % 360 / 360;
        let r, g, b;
        if (s === 0) { r = g = b = l; }
        else {
          const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
          const p = 2 * l - q;
          r = hue2rgb(p, q, H + 1 / 3);
          g = hue2rgb(p, q, H);
          b = hue2rgb(p, q, H - 1 / 3);
        }
        const toHex = x => Math.round(Math.max(0, Math.min(255, x * 255))).toString(16).padStart(2, '0');
        return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
      }
      function darkFillFor(color, isCluster) {
        const { h, s, l } = rgbToHsl(color.r, color.g, color.b);
        if (l < 0.35) return color.raw;
        if (s < 0.08) return isCluster ? '#1b2028' : '#222731';
        return hslToHex(h, Math.min(s, 0.52), isCluster ? 0.16 : 0.22);
      }
      function darkStrokeFor(color) {
        const { h, s, l } = rgbToHsl(color.r, color.g, color.b);
        if (l >= 0.58) return color.raw;
        if (s < 0.08) return '#64748b';
        return hslToHex(h, Math.min(Math.max(s, 0.45), 0.85), 0.62);
      }

      // Inject direction TB inside flowcharts & subgraphs, and stack disconnected top-level subgraphs vertically for mobile screens
      function normalizeFlowchart(src) {
        let code = src
          .replace(/^(\s*(?:flowchart|graph))\s+(?:LR|RL)\b/m, '$1 TB')
          .replace(/^(\s*direction\s+)(?:LR|RL)\b/gm, '$1TB')
          .replace(/\|""\|/g, '');
        if (/^\s*(?:flowchart|graph)\b/m.test(code) && /\bsubgraph\b/.test(code)) {
          const lines = code.split('\n');
          const out = [];
          let depth = 0;
          const topSubgraphs = [];
          const outerEdgeLines = [];
          for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const subMatch = line.match(/^\s*subgraph\s+([A-Za-z_][A-Za-z0-9_-]*)/);
            if (/^\s*subgraph\b/.test(line)) {
              if (depth === 0 && subMatch) topSubgraphs.push({ id: subMatch[1], body: [] });
              depth++;
              out.push(line);
              let j = i + 1;
              while (j < lines.length && !lines[j].trim()) j++;
              if (j < lines.length && !/^\s*direction\s+/i.test(lines[j])) {
                const indent = (line.match(/^(\s*)/)?.[1] || '') + '  ';
                out.push(`${indent}direction TB`);
              }
            } else if (/^\s*end\s*$/.test(line)) {
              depth = Math.max(0, depth - 1);
              out.push(line);
            } else {
              if (depth > 0 && topSubgraphs.length) topSubgraphs[topSubgraphs.length - 1].body.push(line);
              else if (depth === 0 && /-->|---|==>|-\.-|~~~/.test(line)) outerEdgeLines.push(line);
              out.push(line);
            }
          }
          // If there are multiple top-level subgraphs with no cross-subgraph edges outside them, stack them vertically
          if (topSubgraphs.length >= 2 && outerEdgeLines.length === 0) {
            for (let k = 0; k < topSubgraphs.length - 1; k++) {
              out.push(`  ${topSubgraphs[k].id} ~~~ ${topSubgraphs[k + 1].id}`);
            }
          }
          code = out.join('\n');
        }
        return code;
      }

      let svg;
      let isCustomSvg = false;

      if (linear) {
        const steps = source.split(/\s*→\s*/).map(x => x.replace(/\s+/g, ' ').trim());
        const code = 'flowchart TB\n' +
          steps.map((text, i) => `n${i}[${JSON.stringify(text)}]`).join('\n') + '\n' +
          steps.slice(1).map((_, i) => `n${i} --> n${i + 1}`).join('\n');
        svg = (await window.mermaid.render(`diagram${index}`, code)).svg;
      } else if (ascii) {
        isCustomSvg = true;
        const escape = text => text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
        const lines = source.split('\n');
        const mono = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Apple SD Gothic Neo", monospace';
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        ctx.font = `14.5px ${mono}`;
        const contentW = Math.ceil(Math.max(...lines.map(line => ctx.measureText(line).width)));
        const padX = 22, padY = 20, lineH = 24;
        const width = contentW + padX * 2;
        const height = lines.length * lineH + padY * 2;
        const css = `svg{--bg:#ffffff;--ink:#1e293b;font-family:${mono}}@media(prefers-color-scheme:dark){svg{--bg:#16191f;--ink:#e2e8f0}}.abg{fill:var(--bg)}.atxt{fill:var(--ink);font-size:14.5px}`;
        svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img">` +
          `<title>텍스트 구조 다이어그램</title><style>${css}</style>` +
          `<rect x="0" y="0" width="${width}" height="${height}" class="abg"/>` +
          `<g>${lines.map((line, i) => `<text x="${padX}" y="${padY + 16 + i * lineH}" xml:space="preserve" class="atxt">${escape(line)}</text>`).join('')}</g>` +
          `</svg>`;
      } else if (source.startsWith('sequenceDiagram')) {
        isCustomSvg = true;
        const safe = source.replace(/;/g, '#59;');
        const diagram = await window.mermaid.mermaidAPI.getDiagramFromText(safe);
        svg = window.sequenceSvg([...diagram.db.getActors()], diagram.db.getMessages(), diagram.db.LINETYPE, diagram.db.getDiagramTitle());
      } else {
        const normalized = normalizeFlowchart(source);
        svg = (await window.mermaid.render(`diagram${index}`, normalized)).svg;
      }

      const container = document.createElement('div');
      container.innerHTML = svg;
      const el = container.querySelector('svg');
      if (!el) throw new Error('Missing SVG root');
      const box = el.getAttribute('viewBox').split(/[ ,]+/).map(Number);

      if (!isCustomSvg) {
        const svgId = el.getAttribute('id') || `diagram${index}`;
        el.setAttribute('id', svgId);

        // Round sharp Mermaid node & cluster boxes for Astryx harmony
        for (const rect of el.querySelectorAll('.node rect, .statediagram-state rect, rect.basic, .er.entityBox')) {
          if (!rect.getAttribute('rx') || Number(rect.getAttribute('rx')) < 6) {
            rect.setAttribute('rx', '8');
            rect.setAttribute('ry', '8');
          }
        }
        for (const rect of el.querySelectorAll('.cluster rect')) {
          rect.setAttribute('rx', '10');
          rect.setAttribute('ry', '10');
        }

        // Convert inline custom styles (style X fill:#fee2e2,stroke:#ef4444) into dark-mode-aware CSS classes
        const customRulesLight = [];
        const customRulesDark = [];
        const ruleCache = new Map();
        let customIdx = 0;

        for (const styled of el.querySelectorAll('[style]')) {
          const st = styled.getAttribute('style') || '';
          if (!/\b(?:fill|stroke)\s*:/i.test(st)) continue;
          const decls = st.split(';').map(s => s.trim()).filter(Boolean);
          let fillVal = null, strokeVal = null, colorVal = null;
          const kept = [];
          for (const d of decls) {
            const idx = d.indexOf(':');
            if (idx < 0) continue;
            const prop = d.slice(0, idx).trim().toLowerCase();
            const val = d.slice(idx + 1).trim();
            if (prop === 'fill') fillVal = val;
            else if (prop === 'stroke') strokeVal = val;
            else if (prop === 'color') colorVal = val;
            else kept.push(d);
          }
          const fillParsed = parseColor(fillVal);
          const strokeParsed = parseColor(strokeVal);
          if (!fillParsed && !strokeParsed) continue;

          const isCluster = !!styled.closest('.cluster') && !styled.closest('.node');
          const key = `${fillParsed?.raw || ''}|${strokeParsed?.raw || ''}|${colorVal || ''}|${isCluster ? 1 : 0}`;
          let cls = ruleCache.get(key);
          if (!cls) {
            cls = `dm-c${customIdx++}`;
            ruleCache.set(key, cls);
            const lightParts = [];
            const darkParts = [];
            if (fillParsed) {
              lightParts.push(`fill:${fillParsed.raw}!important`);
              darkParts.push(`fill:${darkFillFor(fillParsed, isCluster)}!important`);
            }
            if (strokeParsed) {
              lightParts.push(`stroke:${strokeParsed.raw}!important`);
              darkParts.push(`stroke:${darkStrokeFor(strokeParsed)}!important`);
            }
            customRulesLight.push(`#${svgId} .${cls}{${lightParts.join(';')}}`);
            customRulesDark.push(`#${svgId} .${cls}{${darkParts.join(';')}}`);
            // If fill was dark in light mode, ensure sibling text inside the same node stays light
            if (fillParsed && rgbToHsl(fillParsed.r, fillParsed.g, fillParsed.b).l < 0.35) {
              const parentNode = styled.closest('.node, .cluster');
              if (parentNode) parentNode.classList.add('dm-dark-fill');
            }
          }
          styled.classList.add(cls);
          if (kept.length) styled.setAttribute('style', kept.join(';'));
          else styled.removeAttribute('style');
        }

        // Expand viewBox with compact breathing room for mobile screens
        const pad = 10;
        box[0] = Math.floor(box[0] - pad);
        box[1] = Math.floor(box[1] - pad);
        box[2] = Math.ceil(box[2] + pad * 2);
        box[3] = Math.ceil(box[3] + pad * 2);
        el.setAttribute('viewBox', box.join(' '));

        const bgRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        for (const [k, v] of Object.entries({ x: box[0], y: box[1], width: box[2], height: box[3], class: 'dm-bg' })) {
          bgRect.setAttribute(k, String(v));
        }
        el.insertBefore(bgRect, el.firstChild);

        const themeCss = `
          #${svgId} .dm-bg { fill: #ffffff; }
          #${svgId} .node rect, #${svgId} .node circle, #${svgId} .node ellipse, #${svgId} .node polygon, #${svgId} .node path, #${svgId} .basic.label-container { stroke-width: 1.4px; }
          #${svgId} .cluster rect { stroke-width: 1.3px; }
          #${svgId} .flowchart-link, #${svgId} .transition, #${svgId} .relation { stroke-width: 1.6px; }
          #${svgId} text, #${svgId} tspan { font-weight: 500; }
          #${svgId} .cluster-label text, #${svgId} .cluster-label tspan { font-weight: 700; }
          #${svgId} .dm-dark-fill text, #${svgId} .dm-dark-fill tspan { fill: #f8fafc !important; }
          ${customRulesLight.join('\n')}
          @media (prefers-color-scheme: dark) {
            #${svgId} { color: #edf2f7; }
            #${svgId} .dm-bg { fill: #16191f; }
            #${svgId} .node rect, #${svgId} .node circle, #${svgId} .node ellipse, #${svgId} .node polygon, #${svgId} .node path, #${svgId} .basic.label-container, #${svgId} .statediagram-state rect, #${svgId} .classGroup rect, #${svgId} .er.entityBox { fill: #222731; stroke: #4b5568; }
            #${svgId} .er.attributeBoxOdd { fill: #1d222b; stroke: #3b4454; }
            #${svgId} .er.attributeBoxEven { fill: #242a35; stroke: #3b4454; }
            #${svgId} .cluster rect { fill: #1b2028; stroke: #384152; }
            #${svgId} .label text, #${svgId} .nodeLabel, #${svgId} .cluster-label text, #${svgId} .edgeLabel text, #${svgId} text, #${svgId} tspan { fill: #edf2f7; }
            #${svgId} .edgeLabel rect, #${svgId} .labelBkg, #${svgId} .relationshipLabelBox { fill: #16191f !important; background-color: #16191f !important; opacity: 0.94; }
            #${svgId} .flowchart-link, #${svgId} .transition, #${svgId} .relation, #${svgId} .divider, #${svgId} line { stroke: #94a3b8; }
            #${svgId} .marker, #${svgId} .arrowheadPath, #${svgId} marker path { fill: #94a3b8 !important; stroke: #94a3b8 !important; }
            #${svgId} .state-start, #${svgId} .statediagram-cluster-alt .outer { fill: #94a3b8; stroke: #94a3b8; }
            #${svgId} .state-note, #${svgId} .note { fill: #2b2414 !important; stroke: #b45309 !important; }
            #${svgId} .noteText, #${svgId} .noteText tspan { fill: #fef3c7 !important; }
            ${customRulesDark.join('\n')}
          }
        `.replace(/\s+/g, ' ').trim();

        const styleEl = document.createElementNS('http://www.w3.org/2000/svg', 'style');
        styleEl.textContent = themeCss;
        el.appendChild(styleEl);
      }

      el.removeAttribute('style');
      el.setAttribute('width', String(box[2]));
      el.setAttribute('height', String(box[3]));

      const panels = [];
      if (box[2] > 320) {
        const count = Math.ceil((box[2] - 300) / 150) + 1;
        const width = Math.min(300, box[2]);
        for (let i = 0; i < count; i++) {
          const x = box[0] + (box[2] - width) * i / (count - 1);
          panels.push({ offset: x - box[0], width, height: box[3] });
        }
      }
      return { svg: new XMLSerializer().serializeToString(el), width: box[2], height: box[3], panels };
    }, { source, index: index++, ascii, linear }).catch(error => { throw new Error(`${file}: ${error.message}`); });

    const outFile = `${hash}.svg`;
    writtenFiles.add(outFile);
    await writeFile(path.join(diagramsDir, outFile), result.svg);
    manifest[source] = { src: `/diagrams/${outFile}`, width: result.width, height: result.height, panels: result.panels };
  }

  // Clean up any stale SVG files no longer referenced by manifest
  for (const existing of await readdir(diagramsDir)) {
    if (existing.endsWith('.svg') && !writtenFiles.has(existing)) {
      await unlink(path.join(diagramsDir, existing));
    }
  }

  await writeFile(path.join(web, 'content/diagrams.json'), JSON.stringify(manifest, null, 2) + '\n');
  console.log(`Generated ${index} diagrams (${Object.values(manifest).filter(x => x.panels.length).length} wider than 320px).`);
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
