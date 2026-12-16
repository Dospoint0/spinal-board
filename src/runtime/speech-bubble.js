/**
 * speech-bubble.js — click-triggered speech bubbles drawn over the stage.
 *
 * Everything is drawn in code: comic and visual-novel bubbles are SVG paths
 * (body and tail in one outline), pixel-art bubbles are rasterised on a
 * cell grid and emitted as crisp SVG runs. Text is real HTML text on top, so
 * any language and line wrapping work. Only the OFL typefaces listed in
 * bubble-config.js are bundled.
 *
 * Used by SceneController (editor preview and both wallpaper runtimes).
 * Sizes and points are layout (stage) px even under an ancestor CSS transform
 * such as the editor's view zoom (B-042).
 *
 * INDEX
 *   TYPE / PAINT / PIXEL_PAINT   typography and colours per theme and shape
 *   screenScale                  on-screen px per layout px of an element
 *   bodyFill                     own fill colour (B-056) with the theme fill's alpha
 *   injectStyle                  bubble CSS and @font-face rules, once
 *   ellipsePath … burstPath      vector outlines (body + tail)
 *   CellGrid / pixelBubbleSvg    pixel-art bubble rasterised to SVG runs
 *   BubbleLayer                  show (_detach, _build) / hide per sprite, follow, drag
 *                                handles, persistentKeys, boxOf
 *
 * NOTES
 *   A bubble's optional look (bubble-config.js) applies in `_build`: `scale`
 *   multiplies the size factor k (pixel art rounds k to whole cells, so it
 *   changes in steps), `colour` replaces the body fill (not outline or text;
 *   onomatopoeia has no body, so it is unaffected), `opacity` fades the whole
 *   bubble through a CSS opacity() filter.
 */
import { BUBBLE_FONTS } from "./bubble-config.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const STYLE_ID = "sb-bubble-style";
const SIZE_SCALE = { s: 0.8, m: 1, l: 1.3 };
const MARGIN = 8;

const COMIC_BODY = '"SB Comic", "Comic Neue", "Comic Sans MS", cursive';
const COMIC_LOUD = '"SB Bangers", Bangers, Impact, sans-serif';
const VN_FACE = '"Segoe UI", "Noto Sans", "Helvetica Neue", system-ui, sans-serif';
const PIXEL_BODY = '"SB Pixel Body", VT323, ui-monospace, monospace';
const PIXEL_HEAD = '"SB Pixel Head", "Press Start 2P", ui-monospace, monospace';

/** Typography per theme and role (body text, shout, onomatopoeia). */
const TYPE = {
  comic: {
    body: { family: COMIC_BODY, size: 19, weight: 700, lh: 1.15, upper: true, maxW: 210 },
    shout: { family: COMIC_LOUD, size: 27, weight: 400, lh: 1.05, upper: true, maxW: 250, ls: "0.04em" },
    sfx: { family: COMIC_LOUD, size: 62, weight: 400, lh: 1, upper: true, maxW: 560, ls: "0.03em" },
  },
  vn: {
    body: { family: VN_FACE, size: 17, weight: 500, lh: 1.45, maxW: 280 },
    shout: { family: VN_FACE, size: 20, weight: 800, lh: 1.25, maxW: 270 },
    sfx: { family: VN_FACE, size: 46, weight: 800, lh: 1.1, italic: true, maxW: 560 },
  },
  pixel: {
    body: { family: PIXEL_BODY, size: 20, weight: 400, lh: 1, maxW: 240, crisp: true },
    shout: { family: PIXEL_HEAD, size: 16, weight: 400, lh: 1.25, upper: true, maxW: 260, crisp: true },
    sfx: { family: PIXEL_HEAD, size: 32, weight: 400, lh: 1.25, upper: true, maxW: 600, crisp: true },
  },
};

/** Fill / outline / text colours for the vector themes. */
const PAINT = {
  comic: {
    speech: { fill: "#ffffff", stroke: "#151515", text: "#151515" },
    box: { fill: "#ffffff", stroke: "#151515", text: "#151515" },
    thought: { fill: "#ffffff", stroke: "#151515", text: "#151515" },
    shout: { fill: "#fff6b8", stroke: "#151515", text: "#151515" },
    whisper: { fill: "#ffffff", stroke: "#3a3a3a", text: "#3a3a3a", dash: true },
  },
  vn: {
    speech: { fill: "rgba(16, 20, 38, 0.86)", stroke: "rgba(255, 255, 255, 0.9)", text: "#f6f4ff" },
    box: { fill: "rgba(16, 20, 38, 0.86)", stroke: "rgba(255, 255, 255, 0.9)", text: "#f6f4ff" },
    thought: { fill: "rgba(40, 34, 74, 0.82)", stroke: "rgba(226, 214, 255, 0.9)", text: "#f6f4ff" },
    shout: { fill: "rgba(120, 22, 56, 0.9)", stroke: "#ffd3e2", text: "#fff4f8" },
    whisper: { fill: "rgba(16, 20, 38, 0.62)", stroke: "rgba(255, 255, 255, 0.75)", text: "#e4e2f2", dash: true },
  },
};

/** Pixel palette (Sweetie 16 tones): fill, outline rings (inner → outer), text. */
const PIXEL_PAINT = {
  speech: { fill: "#f4f4f4", rings: ["#1a1c2c"], text: "#1a1c2c" },
  box: { fill: "#29366f", rings: ["#f4f4f4", "#1a1c2c"], text: "#f4f4f4" },
  thought: { fill: "#f4f4f4", rings: ["#1a1c2c"], text: "#1a1c2c" },
  shout: { fill: "#ffcd75", rings: ["#1a1c2c"], text: "#1a1c2c" },
  whisper: { fill: "#f4f4f4", rings: ["#566c86"], text: "#566c86", dash: true },
};

const clamp = (v, lo, hi) => (lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v)));
const fmt = (n) => Math.round(n * 10) / 10;
const pt = (p) => `${fmt(p.x)} ${fmt(p.y)}`;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * In: an element inside the stage (the bubble layer).
 * Out: { x, y } on-screen px per layout px (1 when unscaled, unlaid out or hidden).
 * Why: an ancestor CSS transform (the editor's view zoom, B-042) scales screen
 * rects and pointer deltas; bubbles measure and move in layout (stage) px.
 * Side effects / errors: one getBoundingClientRect (forces layout); never throws.
 */
function screenScale(el) {
  const r = el.getBoundingClientRect();
  const sx = el.clientWidth > 0 && r.width > 0 ? r.width / el.clientWidth : 1;
  const sy = el.clientHeight > 0 && r.height > 0 ? r.height / el.clientHeight : 1;
  return { x: sx, y: sy };
}

/**
 * In: the theme's fill ("#hex" or "rgba(r, g, b, a)"), the bubble's own fill colour or null.
 * Out: { fill, alpha }: the theme fill unchanged (alpha null), or the own colour with the
 *   theme fill's alpha (null when the theme fill is opaque).
 * Why: B-056 colour replaces the body fill only; a translucent theme (visual novel) keeps
 *   its translucency, the separate opacity setting fades the whole bubble.
 */
function bodyFill(themeFill, colour) {
  if (!colour) return { fill: themeFill, alpha: null };
  const alpha = /^rgba\([^)]*,\s*([\d.]+)\s*\)$/.exec(themeFill)?.[1] ?? null;
  return { fill: colour, alpha };
}

function injectStyle(fontBase) {
  if (document.getElementById(STYLE_ID)) return;
  const faces = Object.values(BUBBLE_FONTS).flat().map((f) =>
    `@font-face { font-family: "${f.family}"; src: url("${fontBase}${f.file}") format("woff2"); font-display: block; }`);
  const style = document.createElement("style");
  style.id = STYLE_ID;
  style.textContent = `${faces.join("\n")}
.sb-bubbles { position: absolute; inset: 0; pointer-events: none; overflow: hidden; z-index: 3; }
.sb-bubble { position: absolute; inset: 0; will-change: transform, opacity; }
.sb-bubble svg { position: absolute; left: 0; top: 0; overflow: visible; }
.sb-text { position: absolute; margin: 0; text-align: center; white-space: pre-wrap; overflow-wrap: anywhere; }
.sb-text .sb-hidden { visibility: hidden; }
.sb-measure { visibility: hidden; left: 0; top: 0; }
.sb-crisp { -webkit-font-smoothing: none; font-smooth: never; image-rendering: pixelated; }
.sb-name { position: absolute; padding: 0.15em 0.7em; border-radius: 999px; font-weight: 700; white-space: nowrap;
  background: linear-gradient(90deg, #f06a99, #a66cf0); color: #fff; box-shadow: 0 2px 8px rgba(0,0,0,0.35); }
.sb-theme-vn svg { filter: drop-shadow(0 4px 10px rgba(0, 0, 0, 0.35)); }
.sb-comic-in { animation: sb-pop 240ms cubic-bezier(0.2, 1.6, 0.4, 1) both; }
.sb-vn-in { animation: sb-rise 280ms ease-out both; }
.sb-pixel-in { animation: sb-steps 210ms steps(1, end) both; }
.sb-sfx.sb-comic-in, .sb-sfx.sb-vn-in { animation-duration: 340ms; }
.sb-out { animation: sb-fade 200ms ease-in both; }
.sb-theme-pixel.sb-out { animation: sb-fade-steps 200ms steps(1, end) both; }
@keyframes sb-pop { from { transform: scale(0.2); opacity: 0; } 60% { opacity: 1; } to { transform: scale(1); opacity: 1; } }
@keyframes sb-rise { from { transform: translateY(8px); opacity: 0; } to { transform: none; opacity: 1; } }
@keyframes sb-steps { 0% { transform: scale(0.34); } 34% { transform: scale(0.67); } 67% { transform: scale(1.08); } 100% { transform: none; } }
@keyframes sb-fade { to { opacity: 0; } }
@keyframes sb-fade-steps { 0% { opacity: 1; } 50% { opacity: 0.5; } 100% { opacity: 0; } }
.sb-handle { position: absolute; pointer-events: auto; touch-action: none; box-sizing: border-box; z-index: 2; }
.sb-handle-body { cursor: move; outline: 2px dashed rgba(255, 255, 255, 0.85); outline-offset: 3px; box-shadow: 0 0 0 5px rgba(0, 0, 0, 0.25); }
.sb-handle-tip { width: 16px; height: 16px; margin: -8px 0 0 -8px; border-radius: 50%; cursor: crosshair;
  background: #ff4d8d; border: 2px solid #fff; box-shadow: 0 0 0 2px rgba(0, 0, 0, 0.45); }
.sb-handle.dragging { outline-color: #ff4d8d; }
@media (prefers-reduced-motion: reduce) { .sb-bubble { animation-duration: 1ms !important; } }`;
  document.head.appendChild(style);
}

/* ------------------------------------------------------------------ *
 * Vector shapes (comic / visual novel)
 * ------------------------------------------------------------------ */

/** Distance from the centre of an ellipse to its edge along unit vector d. */
const ellipseReach = (rx, ry, d) => 1 / Math.hypot(d.x / rx, d.y / ry);
const rectReach = (hx, hy, d) => Math.min(d.x ? hx / Math.abs(d.x) : Infinity, d.y ? hy / Math.abs(d.y) : Infinity);

/** Ellipse with a (curved or straight) wedge tail ending at `tip`. */
function ellipsePath(c, rx, ry, tip, { base, bend }) {
  if (!tip) return `M ${fmt(c.x - rx)} ${fmt(c.y)} A ${fmt(rx)} ${fmt(ry)} 0 1 1 ${fmt(c.x + rx)} ${fmt(c.y)} A ${fmt(rx)} ${fmt(ry)} 0 1 1 ${fmt(c.x - rx)} ${fmt(c.y)} Z`;
  const phi = Math.atan2((tip.y - c.y) / ry, (tip.x - c.x) / rx);
  const delta = clamp(base / Math.max(rx, ry), 0.1, 0.4);
  const at = (t) => ({ x: c.x + rx * Math.cos(t), y: c.y + ry * Math.sin(t) });
  const p1 = at(phi + delta);
  const p2 = at(phi - delta);
  const mid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
  const len = Math.hypot(tip.x - mid.x, tip.y - mid.y) || 1;
  const perp = { x: -(tip.y - mid.y) / len, y: (tip.x - mid.x) / len };
  const ctrl = { x: (mid.x + tip.x) / 2 + perp.x * bend * len, y: (mid.y + tip.y) / 2 + perp.y * bend * len };
  return `M ${pt(p1)} A ${fmt(rx)} ${fmt(ry)} 0 1 1 ${pt(p2)} Q ${pt(ctrl)} ${pt(tip)} Q ${pt(ctrl)} ${pt(p1)} Z`;
}

/** Rounded rectangle with a wedge tail on whichever edge faces the tip. */
function boxPath(c, hx, hy, r, tip, base) {
  const x0 = c.x - hx, x1 = c.x + hx, y0 = c.y - hy, y1 = c.y + hy;
  r = Math.min(r, hx, hy);
  let edge = null;
  let along = 0;
  if (tip) {
    const d = { x: tip.x - c.x, y: tip.y - c.y };
    const sx = d.x ? hx / Math.abs(d.x) : Infinity;
    const sy = d.y ? hy / Math.abs(d.y) : Infinity;
    if (sy <= sx) {
      edge = d.y > 0 ? "bottom" : "top";
      along = clamp(c.x + d.x * sy, x0 + r + base, x1 - r - base);
    } else {
      edge = d.x > 0 ? "right" : "left";
      along = clamp(c.y + d.y * sx, y0 + r + base, y1 - r - base);
    }
  }
  const tail = (from, to) => ` L ${pt(from)} L ${pt(tip)} L ${pt(to)}`;
  let d = `M ${fmt(x0 + r)} ${fmt(y0)}`;
  if (edge === "top") d += tail({ x: along - base, y: y0 }, { x: along + base, y: y0 });
  d += ` L ${fmt(x1 - r)} ${fmt(y0)} Q ${fmt(x1)} ${fmt(y0)} ${fmt(x1)} ${fmt(y0 + r)}`;
  if (edge === "right") d += tail({ x: x1, y: along - base }, { x: x1, y: along + base });
  d += ` L ${fmt(x1)} ${fmt(y1 - r)} Q ${fmt(x1)} ${fmt(y1)} ${fmt(x1 - r)} ${fmt(y1)}`;
  if (edge === "bottom") d += tail({ x: along + base, y: y1 }, { x: along - base, y: y1 });
  d += ` L ${fmt(x0 + r)} ${fmt(y1)} Q ${fmt(x0)} ${fmt(y1)} ${fmt(x0)} ${fmt(y1 - r)}`;
  if (edge === "left") d += tail({ x: x0, y: along + base }, { x: x0, y: along - base });
  d += ` L ${fmt(x0)} ${fmt(y0 + r)} Q ${fmt(x0)} ${fmt(y0)} ${fmt(x0 + r)} ${fmt(y0)} Z`;
  return d;
}

/** Cloud outline of outward bumps around an ellipse. */
function cloudPath(c, rx, ry, bump) {
  const perimeter = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
  const n = Math.round(clamp(perimeter / bump, 8, 20));
  const points = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2 + 0.3;
    points.push({ x: c.x + rx * Math.cos(t), y: c.y + ry * Math.sin(t) });
  }
  let d = `M ${pt(points[0])}`;
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    const r = (Math.hypot(b.x - a.x, b.y - a.y) / 2) * 1.12;
    d += ` A ${fmt(r)} ${fmt(r)} 0 0 1 ${pt(b)}`;
  }
  return `${d} Z`;
}

/** Jagged starburst; the spike nearest the tip is pulled out to it. */
function burstPath(c, rx, ry, spike, tip, seed) {
  const perimeter = Math.PI * (rx + ry);
  const n = Math.round(clamp(perimeter / (spike * 1.6), 10, 24));
  const phi = tip ? Math.atan2((tip.y - c.y) / ry, (tip.x - c.x) / rx) : null;
  let rand = seed || 1;
  const jitter = () => {
    rand = (rand * 16807) % 2147483647;
    return (rand / 2147483647) * 0.5 + 0.75;
  };
  let best = -1;
  let bestGap = Infinity;
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const t = (i / (n * 2)) * Math.PI * 2;
    const outer = i % 2 === 0;
    const grow = outer ? spike * jitter() : spike * -0.12;
    const kx = (rx + grow) / rx;
    const ky = (ry + grow) / ry;
    pts.push({ x: c.x + rx * kx * Math.cos(t), y: c.y + ry * ky * Math.sin(t) });
    if (outer && phi != null) {
      const gap = Math.abs(Math.atan2(Math.sin(t - phi), Math.cos(t - phi)));
      if (gap < bestGap) { bestGap = gap; best = i; }
    }
  }
  if (best >= 0) pts[best] = tip;
  return `M ${pts.map(pt).join(" L ")} Z`;
}

/* ------------------------------------------------------------------ *
 * Pixel shapes: a cell bitmap → crisp SVG runs
 * ------------------------------------------------------------------ */

class CellGrid {
  constructor(x0, y0, x1, y1) {
    this.x0 = x0; this.y0 = y0;
    this.w = x1 - x0; this.h = y1 - y0;
    this.cells = new Uint8Array(this.w * this.h);
  }
  idx(i, j) {
    const x = i - this.x0, y = j - this.y0;
    return x < 0 || y < 0 || x >= this.w || y >= this.h ? -1 : y * this.w + x;
  }
  get(i, j) { const k = this.idx(i, j); return k < 0 ? 0 : this.cells[k]; }
  set(i, j, v) { const k = this.idx(i, j); if (k >= 0) this.cells[k] = v; }
  fillIf(i, j, v) { const k = this.idx(i, j); if (k >= 0 && !this.cells[k]) this.cells[k] = v; }
}

/** Corner insets per row (from the outer row inwards). */
const PIXEL_CORNERS = { box: [2, 1], speech: [4, 2, 1, 1], whisper: [4, 2, 1, 1], thought: [6, 4, 3, 2, 1, 1], shout: [1] };

function pixelBubbleSvg({ shape, body, tipCell, u, paint }) {
  const { x0, y0, x1, y1 } = body; // exclusive x1/y1, cells
  const rings = paint.rings.length;
  const pad = rings + 5;
  const minX = Math.min(x0, tipCell ? tipCell.x : x0) - pad;
  const minY = Math.min(y0, tipCell ? tipCell.y : y0) - pad;
  const maxX = Math.max(x1, tipCell ? tipCell.x + 1 : x1) + pad;
  const maxY = Math.max(y1, tipCell ? tipCell.y + 1 : y1) + pad;
  const grid = new CellGrid(minX, minY, maxX, maxY);
  const FILL = 1;

  let prof = PIXEL_CORNERS[shape] || [1];
  const maxDepth = Math.floor(Math.min(x1 - x0, y1 - y0) / 2);
  prof = prof.slice(0, maxDepth).map((v) => Math.min(v, maxDepth));
  for (let j = y0; j < y1; j++) {
    const fromEdge = Math.min(j - y0, y1 - 1 - j);
    const inset = fromEdge < prof.length ? prof[fromEdge] : 0;
    for (let i = x0 + inset; i < x1 - inset; i++) grid.set(i, j, FILL);
  }
  if (shape === "shout") {
    // Stepped spikes on every edge.
    const spike = (cx, cy, dx, dy) => {
      for (let k = 1; k <= 3; k++) {
        for (let s = -(3 - k); s <= 3 - k; s++) grid.set(cx + dx * k + dy * s, cy + dy * k + dx * s, FILL);
      }
    };
    for (let i = x0 + 3; i < x1 - 3; i += 6) { spike(i, y0, 0, -1); spike(i + 3, y1 - 1, 0, 1); }
    for (let j = y0 + 3; j < y1 - 3; j += 6) { spike(x0, j, -1, 0); spike(x1 - 1, j + 3, 1, 0); }
  }

  const center = { x: (x0 + x1 - 1) / 2, y: (y0 + y1 - 1) / 2 };
  if (tipCell) {
    const d = { x: tipCell.x - center.x, y: tipCell.y - center.y };
    const reach = rectReach((x1 - x0) / 2, (y1 - y0) / 2, { x: d.x / Math.hypot(d.x, d.y), y: d.y / Math.hypot(d.x, d.y) });
    const unit = { x: d.x / Math.hypot(d.x, d.y), y: d.y / Math.hypot(d.x, d.y) };
    const start = { x: center.x + unit.x * (reach - 2), y: center.y + unit.y * (reach - 2) };
    if (shape === "thought") {
      // Trailing squares instead of a wedge.
      const dist = Math.hypot(tipCell.x - start.x, tipCell.y - start.y);
      for (const [f, size] of [[0.45, 3], [0.85, 2]]) {
        const cx = Math.round(start.x + (tipCell.x - start.x) * f + unit.x * 2 * (1 - f));
        const cy = Math.round(start.y + (tipCell.y - start.y) * f + unit.y * 2 * (1 - f));
        if (dist < 4) break;
        for (let a = 0; a < size; a++) for (let b = 0; b < size; b++) grid.set(cx + a - (size >> 1), cy + b - (size >> 1), FILL);
      }
    } else {
      const steps = Math.max(Math.abs(tipCell.x - start.x), Math.abs(tipCell.y - start.y));
      const horizontal = Math.abs(tipCell.x - start.x) > Math.abs(tipCell.y - start.y);
      for (let s = 0; s <= steps; s++) {
        const f = steps ? s / steps : 1;
        const cx = Math.round(start.x + (tipCell.x - start.x) * f);
        const cy = Math.round(start.y + (tipCell.y - start.y) * f);
        const half = Math.round((1 - f) * 2.6);
        for (let k = -half; k <= half; k++) grid.set(horizontal ? cx : cx + k, horizontal ? cy + k : cy, FILL);
      }
    }
  }

  // Outline rings (4-neighbour dilation), then a one-cell drop shadow.
  for (let r = 0; r < rings; r++) {
    const inside = r + 1;
    const ring = r + 2;
    for (let j = grid.y0; j < grid.y0 + grid.h; j++) {
      for (let i = grid.x0; i < grid.x0 + grid.w; i++) {
        if (grid.get(i, j)) continue;
        const near = [grid.get(i - 1, j), grid.get(i + 1, j), grid.get(i, j - 1), grid.get(i, j + 1)];
        if (near.some((v) => v && v <= inside)) {
          if (paint.dash && ((i + j) >> 1) % 2) grid.set(i, j, 254);
          else grid.set(i, j, ring);
        }
      }
    }
  }
  const SHADOW = 255;
  const solid = (v) => v && v !== 254 && v !== SHADOW;
  for (let j = grid.y0 + grid.h - 1; j > grid.y0; j--) {
    for (let i = grid.x0 + grid.w - 1; i > grid.x0; i--) {
      if (!grid.get(i, j) && solid(grid.get(i - 1, j - 1))) grid.set(i, j, SHADOW);
    }
  }

  const colours = new Map([[FILL, paint.fill], [SHADOW, "rgba(0, 0, 0, 0.3)"]]);
  paint.rings.forEach((colour, r) => colours.set(r + 2, colour));
  const runs = new Map();
  for (let j = grid.y0; j < grid.y0 + grid.h; j++) {
    let i = grid.x0;
    while (i < grid.x0 + grid.w) {
      const v = grid.get(i, j);
      let k = i + 1;
      while (k < grid.x0 + grid.w && grid.get(k, j) === v) k++;
      if (colours.has(v)) {
        const list = runs.get(v) || [];
        list.push(`M${i * u} ${j * u}h${(k - i) * u}v${u}h${-(k - i) * u}z`);
        runs.set(v, list);
      }
      i = k;
    }
  }
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("shape-rendering", "crispEdges");
  for (const v of [SHADOW, ...paint.rings.map((_, r) => r + 2), FILL]) {
    if (!runs.has(v)) continue;
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", runs.get(v).join(""));
    path.setAttribute("fill", colours.get(v));
    svg.appendChild(path);
  }
  return svg;
}

/* ------------------------------------------------------------------ *
 * BubbleLayer
 * ------------------------------------------------------------------ */

/**
 * A bubble's position comes from its `source`, re-read every frame:
 *   geo()     { rect, tip, body } in stage pixels: the sprite box, plus the
 *             tail tip and bubble centre when the user placed them (null =
 *             automatic placement above the head)
 *   offset()  { x, y } extra screen shift (a followed Spine bone's motion)
 * The bubble is re-laid out when geo() changes (sprite moved, resized,
 * mirrored or the stage resized) and translated by offset() in between.
 */
export class BubbleLayer {
  /**
   * @param {HTMLElement} stageEl positioned element that holds the canvas
   * @param {{fontBase?: string}} [options] URL prefix of the bubble fonts
   */
  constructor(stageEl, options = {}) {
    this.stage = stageEl;
    this.fontBase = options.fontBase ?? "assets/fonts/";
    this.active = new Map(); // key -> entry
    this.seq = 0;
    this.el = null;
    this.raf = 0;
    this._tick = this._tick.bind(this);
  }

  _ensure() {
    if (this.el?.isConnected) return this.el;
    injectStyle(this.fontBase);
    this.el = document.createElement("div");
    this.el.className = "sb-bubbles";
    this.el.setAttribute("aria-live", "polite");
    this.stage.appendChild(this.el);
    return this.el;
  }

  /**
   * In: sprite `key`, `source` (see class), normalised `bubble`, `text`; `editing`
   *   ({ onMove({ body, tip }), onEnd() }) keeps it up with body/tip drag handles;
   *   `persist` keeps it up without handles (no timeout, no typewriter; B-056 pinned elements);
   *   `animate: false` skips the pop-in and keeps the key's previous bubble on screen until
   *   this one is in (re-draws after a look change); `onHidden()` is called once when this
   *   bubble goes (timeout, replaced, hidden, cleared).
   * Out: promise resolved once the bubble is on screen (replaces the key's previous one).
   * Why: text is measured and points reported in layout (stage) px, without the
   *   followed bone's offset, so a CSS zoom on the stage changes nothing (B-042). The
   *   bubble's optional `scale`, `colour` (body fill) and `opacity` apply here (B-056).
   * Side effects / errors: adds DOM to the layer, timers and the rAF loop; never throws.
   */
  async show(key, source, bubble, text, { name = "", editing = null, persist = false, animate = true, onHidden = null } = {}) {
    const layer = this._ensure();
    const token = ++this.seq;
    const stale = animate ? null : this._detach(key);
    this.hide(key, { immediate: true });
    const entry = { el: null, timers: [], token, source, handles: [], sig: "", box: null, render: null, onHidden, persist: persist && !editing };
    this.active.set(key, entry);
    try {
      await this._build(layer, key, entry, bubble, text, { name, editing, persist, animate });
    } finally {
      stale?.remove();
    }
  }

  /**
   * In: key of a shown bubble.
   * Out: its element, now owned by the caller (entry gone, `onHidden` called, timers and
   *   handles removed), or null.
   * Why: a re-draw without animation swaps elements only once the new one is in (no flicker).
   */
  _detach(key) {
    const entry = this.active.get(key);
    if (!entry) return null;
    this.active.delete(key);
    entry.onHidden?.();
    for (const t of entry.timers) clearTimeout(t);
    for (const h of entry.handles) h.remove();
    return entry.el;
  }

  /**
   * In: layer, key, the fresh entry, bubble, text, show options.
   * Out: promise resolved once the bubble is in the layer (or dropped when replaced or
   *   without geometry).
   * Why: body of `show` (measure, draw, handles, reveal and timeout), split from the swap.
   * Side effects: DOM, timers, rAF loop.
   */
  async _build(layer, key, entry, bubble, text, { name, editing, persist, animate }) {
    const H0 = layer.clientHeight || this.stage.clientHeight || 1;
    const theme = TYPE[bubble.theme] ? bubble.theme : "comic";
    const shape = bubble.shape;
    const role = shape === "sfx" ? "sfx" : shape === "shout" ? "shout" : "body";
    const type = TYPE[theme][role];
    const kAuto = clamp(H0 / 760, 0.8, 2.6) * (SIZE_SCALE[bubble.size] ?? 1) * (bubble.scale ?? 1);
    const pixel = theme === "pixel";
    const k = pixel ? Math.max(1, Math.round(kAuto)) : kAuto;
    const fontSize = Math.round(type.size * k);

    // Wait for the typeface so the first measurement is the real one.
    const family = type.family.split(",")[0];
    if (document.fonts?.load) {
      await Promise.race([document.fonts.load(`${type.weight} ${fontSize}px ${family}`, text).catch(() => {}), sleep(1200)]);
    }
    if (this.active.get(key) !== entry) return;

    const textEl = document.createElement("p");
    textEl.className = `sb-text${type.crisp ? " sb-crisp" : ""}`;
    const W0 = layer.clientWidth || this.stage.clientWidth || 1;
    Object.assign(textEl.style, {
      fontFamily: type.family,
      fontSize: `${fontSize}px`,
      fontWeight: String(type.weight),
      fontStyle: type.italic || (shape === "whisper" && theme !== "pixel") ? "italic" : "normal",
      lineHeight: pixel ? `${Math.round(fontSize * type.lh)}px` : String(type.lh),
      letterSpacing: type.ls || "normal",
      textTransform: type.upper ? "uppercase" : "none",
      maxWidth: `${Math.round(Math.min(type.maxW * k, W0 * 0.7))}px`,
    });
    textEl.textContent = text;
    textEl.classList.add("sb-measure");
    layer.appendChild(textEl);
    // Screen rect / screen scale = layout px, also under a CSS zoom (B-042).
    const measured = textEl.getBoundingClientRect();
    const scale = screenScale(layer);
    const tw = Math.ceil(measured.width / scale.x) + 1;
    const th = Math.ceil(measured.height / scale.y);
    textEl.classList.remove("sb-measure");
    textEl.style.width = `${tw}px`;
    textEl.remove();

    const wrap = document.createElement("div");
    wrap.className = `sb-bubble sb-theme-${theme} sb-shape-${shape}${shape === "sfx" ? " sb-sfx" : ""}`;
    wrap.dataset.key = key;
    // Whole-bubble opacity (B-056) as a filter: the pop-in/fade keyframes animate `opacity`.
    if ((bubble.opacity ?? 1) < 1) wrap.style.filter = `opacity(${bubble.opacity})`;
    entry.el = wrap;
    entry.shape = shape;

    entry.render = (geo) => {
      const W = layer.clientWidth || 1;
      const H = layer.clientHeight || 1;
      const rect = geo.rect;
      const head = {
        x: (rect.left + rect.right) / 2,
        y: rect.top + Math.min((rect.bottom - rect.top) * 0.12, 70 * k),
      };
      const anchor = geo.tip || head;
      const side = anchor.x < W / 2 ? 1 : -1;
      const opts = { shape, anchor, body: geo.body, tw, th, k, W, H, side, text, fill: bubble.colour ?? null };
      wrap.replaceChildren();
      let box;
      if (shape === "sfx") {
        box = this._sfx(wrap, textEl, { ...opts, theme });
      } else if (pixel) {
        box = this._pixelBubble(wrap, textEl, opts);
      } else {
        box = this._vectorBubble(wrap, textEl, { ...opts, theme });
        if (theme === "vn" && shape === "box" && name) {
          const tag = document.createElement("span");
          tag.className = "sb-name";
          tag.textContent = name;
          tag.style.fontFamily = VN_FACE;
          tag.style.fontSize = `${Math.round(13 * k)}px`;
          tag.style.left = `${Math.round(box.x - box.hx + 10 * k)}px`;
          tag.style.top = `${Math.round(box.y - box.hy - 12 * k)}px`;
          wrap.appendChild(tag);
        }
      }
      entry.box = { ...box, anchor };
      this._placeHandles(entry);
    };

    const geo = entry.source.geo();
    if (!geo) {
      this.hide(key, { immediate: true });
      return;
    }
    entry.sig = this._sig(geo, layer);
    entry.render(geo);
    if (animate) wrap.classList.add(`sb-${theme}-in`);
    layer.appendChild(wrap);
    if (editing) this._addHandles(entry, editing);
    this._applyOffset(entry);

    // Visual novels reveal text like a typewriter (not while positioning or pinned).
    let reveal = 0;
    if (theme === "vn" && shape !== "sfx" && !editing && !persist) {
      const chars = [...text];
      const shown = document.createElement("span");
      const hidden = document.createElement("span");
      hidden.className = "sb-hidden";
      hidden.textContent = text;
      textEl.replaceChildren(shown, hidden);
      let i = 0;
      const step = () => {
        i = Math.min(chars.length, i + 1);
        shown.textContent = chars.slice(0, i).join("");
        hidden.textContent = chars.slice(i).join("");
        if (i < chars.length) entry.timers.push(setTimeout(step, 26));
      };
      entry.timers.push(setTimeout(step, 120));
      reveal = chars.length * 26 + 120;
    }

    if (!editing && !persist) {
      const auto = 1800 + [...text].length * 55;
      const ms = bubble.seconds > 0 ? bubble.seconds * 1000 : clamp(auto, 2200, 9000) + reveal;
      entry.timers.push(setTimeout(() => this.hide(key), ms));
    }
    this._startLoop();
  }

  _sig(geo, layer) {
    const p = (q) => (q ? `${fmt(q.x)},${fmt(q.y)}` : "-");
    const r = geo.rect;
    return `${layer.clientWidth}x${layer.clientHeight}|${fmt(r.left)},${fmt(r.top)},${fmt(r.right)},${fmt(r.bottom)}|${p(geo.tip)}|${p(geo.body)}`;
  }

  _startLoop() {
    if (!this.raf) this.raf = requestAnimationFrame(this._tick);
  }

  _tick() {
    this.raf = 0;
    if (!this.active.size || !this.el) return;
    for (const entry of this.active.values()) {
      if (!entry.render || !entry.el?.isConnected) continue;
      const geo = entry.source.geo();
      if (geo) {
        const sig = this._sig(geo, this.el);
        if (sig !== entry.sig) {
          entry.sig = sig;
          entry.render(geo);
        }
      }
      this._applyOffset(entry);
    }
    this._startLoop();
  }

  _applyOffset(entry) {
    const o = entry.source.offset?.() ?? null;
    const t = o ? `${fmt(o.x)}px ${fmt(o.y)}px` : "";
    entry.offset = o || { x: 0, y: 0 };
    if (entry.el.style.translate !== t) entry.el.style.translate = t;
    for (const h of entry.handles) if (h.style.translate !== t) h.style.translate = t;
  }

  /**
   * In: a shown bubble `entry`, the `editing` callbacks from `show`.
   * Out: none; adds a body handle and (except sfx) a tail-tip dot to the layer.
   * Why: pointer deltas are divided by the layer's screen scale, so a drag moves
   *   the bubble with the pointer at any view zoom (B-042).
   * Side effects / errors: pointer capture while dragging; calls onMove/onEnd.
   */
  _addHandles(entry, editing) {
    const layer = this.el;
    const make = (cls, label) => {
      const h = document.createElement("div");
      h.className = `sb-handle ${cls}`;
      h.title = label;
      h.setAttribute("aria-label", label);
      layer.appendChild(h);
      entry.handles.push(h);
      return h;
    };
    const body = make("sb-handle-body", "Drag to move the bubble");
    const tip = entry.shape === "sfx" ? null : make("sb-handle-tip", "Drag to point the tail");
    const drag = (handle, which) => {
      handle.addEventListener("pointerdown", (ev) => {
        if (ev.button !== 0) return;
        ev.preventDefault();
        ev.stopPropagation();
        handle.setPointerCapture(ev.pointerId);
        const start = { x: ev.clientX, y: ev.clientY };
        const scale = screenScale(layer); // client px -> stage px (B-042)
        const from = {
          body: { x: entry.box.x, y: entry.box.y },
          tip: entry.shape === "sfx" ? null : { ...entry.box.anchor },
        };
        handle.classList.add("dragging");
        const move = (e) => {
          const d = { x: (e.clientX - start.x) / scale.x, y: (e.clientY - start.y) / scale.y };
          const shift = (p) => ({ x: p.x + d.x, y: p.y + d.y });
          editing.onMove({
            body: which === "body" ? shift(from.body) : from.body,
            tip: which === "tip" ? shift(from.tip) : from.tip,
          });
        };
        const end = () => {
          handle.classList.remove("dragging");
          handle.removeEventListener("pointermove", move);
          handle.removeEventListener("pointerup", end);
          handle.removeEventListener("pointercancel", end);
          editing.onEnd?.();
        };
        handle.addEventListener("pointermove", move);
        handle.addEventListener("pointerup", end);
        handle.addEventListener("pointercancel", end);
      });
    };
    drag(body, "body");
    if (tip) drag(tip, "tip");
    entry.bodyHandle = body;
    entry.tipHandle = tip;
    this._placeHandles(entry);
  }

  _placeHandles(entry) {
    const box = entry.box;
    if (!box || !entry.bodyHandle) return;
    Object.assign(entry.bodyHandle.style, {
      left: `${fmt(box.x - box.hx)}px`,
      top: `${fmt(box.y - box.hy)}px`,
      width: `${fmt(box.hx * 2)}px`,
      height: `${fmt(box.hy * 2)}px`,
    });
    if (entry.tipHandle) {
      entry.tipHandle.style.left = `${fmt(box.anchor.x)}px`;
      entry.tipHandle.style.top = `${fmt(box.anchor.y)}px`;
    }
  }

  /** Bubble centre: the user's spot, or above and beside the head; kept on screen. */
  _place(anchor, hx, hy, tail, W, H, side, fixed) {
    if (fixed) return { x: clamp(fixed.x, MARGIN + hx, W - MARGIN - hx), y: clamp(fixed.y, MARGIN + hy, H - MARGIN - hy) };
    let cx = anchor.x + side * (hx * 0.35 + 6);
    let cy = anchor.y - hy - tail;
    if (cy - hy < MARGIN) {
      // No room above: sit beside the head, on the side with more space.
      if (anchor.x + side * (hx * 2 + tail) > W - MARGIN || anchor.x + side * (hx * 2 + tail) < MARGIN) side = -side;
      cx = anchor.x + side * (hx + tail);
      cy = anchor.y;
    }
    return { x: clamp(cx, MARGIN + hx, W - MARGIN - hx), y: clamp(cy, MARGIN + hy, H - MARGIN - hy) };
  }

  _sfx(wrap, textEl, { theme, anchor, body, tw, th, k, W, H, side }) {
    const c = this._place(anchor, tw / 2, th / 2, 18 * k, W, H, side, body);
    this._styleSfx(textEl, theme, k, side);
    textEl.style.left = `${Math.round(c.x - tw / 2)}px`;
    textEl.style.top = `${Math.round(c.y - th / 2)}px`;
    wrap.style.transformOrigin = `${fmt(c.x)}px ${fmt(c.y)}px`;
    wrap.appendChild(textEl);
    return { x: c.x, y: c.y, hx: tw / 2 + 6 * k, hy: th / 2 + 6 * k };
  }

  _styleSfx(el, theme, k, side) {
    const o = Math.max(2, Math.round(3 * k));
    const ring = (colour, r) => [[-r, 0], [r, 0], [0, -r], [0, r], [-r, -r], [r, -r], [-r, r], [r, r]]
      .map(([x, y]) => `${x}px ${y}px 0 ${colour}`).join(", ");
    if (theme === "comic") {
      Object.assign(el.style, {
        color: "#ffd83a",
        textShadow: `${ring("#151515", o)}, ${o * 2}px ${o * 2}px 0 #151515, ${o * 2 + 1}px ${o * 2 + 1}px 0 #e2412d`,
        transform: `rotate(${side * -8}deg) skewX(${side * -6}deg)`,
      });
    } else if (theme === "vn") {
      Object.assign(el.style, {
        color: "#ffffff",
        textShadow: `0 0 ${Math.round(6 * k)}px rgba(255, 140, 200, 0.95), 0 0 ${Math.round(18 * k)}px rgba(170, 120, 255, 0.8), 0 ${o}px ${o * 2}px rgba(0, 0, 0, 0.5)`,
        transform: `rotate(${side * -4}deg)`,
      });
    } else {
      const px = Math.max(2, Math.round(k * 2)) * 2;
      Object.assign(el.style, {
        color: "#ffcd75",
        textShadow: `${ring("#1a1c2c", px / 2)}, ${px}px ${px}px 0 #b13e53`,
      });
    }
  }

  _vectorBubble(wrap, textEl, { theme, shape, anchor, body, tw, th, k, W, H, side, text, fill }) {
    const paint = PAINT[theme][shape];
    const fillPaint = bodyFill(paint.fill, fill);
    const stroke = (theme === "comic" ? 3 : 2) * k;
    const tail = (theme === "comic" ? 30 : 20) * k;
    let hx, hy, reach;
    if (shape === "box") {
      hx = tw / 2 + (theme === "vn" ? 18 : 12) * k;
      hy = th / 2 + (theme === "vn" ? 14 : 10) * k;
      reach = (d) => rectReach(hx, hy, d);
    } else {
      const grow = shape === "thought" ? 1.48 : 1.42;
      hx = (tw / 2) * grow + (shape === "thought" ? 16 : 10) * k;
      hy = (th / 2) * grow + (shape === "thought" ? 14 : 9) * k;
      reach = (d) => ellipseReach(hx, hy, d);
    }
    const spike = shape === "shout" ? 16 * k : 0;
    const bump = shape === "thought" ? 10 * k : 0;
    const c = this._place(anchor, hx + spike + bump, hy + spike + bump, tail, W, H, side, body);
    const dx = anchor.x - c.x;
    const dy = anchor.y - c.y;
    const dist = Math.hypot(dx, dy) || 1;
    const d = { x: dx / dist, y: dy / dist };
    const edge = reach(d) + spike * 0.6 + bump;
    // A placed tip is honoured exactly; automatic tails stop short of the head.
    const len = body ? dist : Math.min(dist - 4 * k, edge + tail);
    const tip = dist > edge + 6 * k ? { x: c.x + d.x * len, y: c.y + d.y * len } : null;
    const bend = (dx >= 0 ? 1 : -1) * (theme === "comic" ? 0.22 : 0.08);

    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("width", String(W));
    svg.setAttribute("height", String(H));
    const add = (dPath) => {
      const path = document.createElementNS(SVG_NS, "path");
      path.setAttribute("d", dPath);
      path.setAttribute("fill", fillPaint.fill);
      if (fillPaint.alpha !== null) path.setAttribute("fill-opacity", fillPaint.alpha);
      path.setAttribute("stroke", paint.stroke);
      path.setAttribute("stroke-width", String(fmt(stroke)));
      path.setAttribute("stroke-linejoin", shape === "shout" ? "miter" : "round");
      if (paint.dash) path.setAttribute("stroke-dasharray", `${fmt(7 * k)} ${fmt(5 * k)}`);
      svg.appendChild(path);
    };
    if (shape === "box") {
      add(boxPath(c, hx, hy, (theme === "vn" ? 16 : 4) * k, tip, 9 * k));
    } else if (shape === "thought") {
      add(cloudPath(c, hx, hy, 30 * k));
      if (tip) {
        // Shrinking puffs lead from the cloud to the speaker.
        const start = edge + 2 * k;
        const span = Math.max(0, len - start);
        [[0.25, 7], [0.65, 4.5], [1, 3]].forEach(([f, r]) => {
          const at = start + span * f;
          add(ellipsePath({ x: c.x + d.x * at, y: c.y + d.y * at }, r * k, r * k * 0.85, null, {}));
        });
      }
    } else if (shape === "shout") {
      let seed = 7;
      for (const ch of text) seed = (seed * 31 + ch.charCodeAt(0)) % 2147483646 || 7;
      add(burstPath(c, hx, hy, spike, tip, seed));
    } else {
      add(ellipsePath(c, hx, hy, tip, { base: 13 * k, bend }));
    }
    wrap.appendChild(svg);
    textEl.style.color = paint.text;
    textEl.style.left = `${fmt(c.x - tw / 2)}px`;
    textEl.style.top = `${fmt(c.y - th / 2)}px`;
    wrap.appendChild(textEl);
    const origin = tip || c;
    wrap.style.transformOrigin = `${fmt(origin.x)}px ${fmt(origin.y)}px`;
    return { x: c.x, y: c.y, hx: hx + spike * 0.5 + bump * 0.5, hy: hy + spike * 0.5 + bump * 0.5 };
  }

  _pixelBubble(wrap, textEl, { shape, anchor, body, tw, th, k, W, H, side, fill }) {
    const paint = fill ? { ...PIXEL_PAINT[shape], fill } : PIXEL_PAINT[shape];
    const u = 3 * k;
    const padX = shape === "thought" ? 5 : 4;
    const padY = shape === "thought" ? 4 : 3;
    const bw = Math.ceil(tw / u) + padX * 2 + (shape === "shout" ? 2 : 0);
    const bh = Math.ceil(th / u) + padY * 2 + (shape === "shout" ? 2 : 0);
    const extra = (paint.rings.length + (shape === "shout" ? 3 : 0)) * u;
    const tail = 8 * u;
    const c = this._place(anchor, (bw * u) / 2 + extra, (bh * u) / 2 + extra, tail, W, H, side, body);
    const x0 = Math.round(c.x / u - bw / 2);
    const y0 = Math.round(c.y / u - bh / 2);
    const cells = { x0, y0, x1: x0 + bw, y1: y0 + bh };
    const cx = (x0 + bw / 2) * u;
    const cy = (y0 + bh / 2) * u;
    const dx = anchor.x - cx;
    const dy = anchor.y - cy;
    const dist = Math.hypot(dx, dy) || 1;
    const d = { x: dx / dist, y: dy / dist };
    const edge = rectReach((bw * u) / 2 + extra, (bh * u) / 2 + extra, d);
    let tipCell = null;
    if (dist > edge + 2 * u) {
      const len = body ? dist : Math.min(dist - u, edge + tail);
      tipCell = { x: Math.round((cx + d.x * len) / u), y: Math.round((cy + d.y * len) / u) };
    }
    const svg = pixelBubbleSvg({ shape, body: cells, tipCell, u, paint });
    svg.setAttribute("width", String(W));
    svg.setAttribute("height", String(H));
    wrap.appendChild(svg);
    textEl.style.color = paint.text;
    textEl.style.left = `${Math.round(cx - tw / 2)}px`;
    textEl.style.top = `${Math.round(cy - th / 2)}px`;
    wrap.appendChild(textEl);
    const origin = tipCell ? { x: tipCell.x * u, y: tipCell.y * u } : { x: cx, y: cy };
    wrap.style.transformOrigin = `${origin.x}px ${origin.y}px`;
    return { x: cx, y: cy, hx: (bw * u) / 2, hy: (bh * u) / 2 };
  }

  /** Remove one sprite's bubble (fading out unless immediate); calls its `onHidden` once. */
  hide(key, { immediate = false } = {}) {
    const entry = this.active.get(key);
    if (!entry) return;
    this.active.delete(key);
    entry.onHidden?.();
    for (const t of entry.timers) clearTimeout(t);
    for (const h of entry.handles) h.remove();
    const el = entry.el;
    if (!el) return;
    if (immediate) {
      el.remove();
      return;
    }
    el.classList.remove(...[...el.classList].filter((c) => c.endsWith("-in")));
    el.classList.add("sb-out");
    setTimeout(() => el.remove(), 260);
  }

  /** Remove every bubble at once. */
  clear() {
    for (const key of [...this.active.keys()]) this.hide(key, { immediate: true });
  }

  /** Keys of the sprites that currently show a bubble (for tests). */
  get keys() {
    return [...this.active.keys()];
  }

  /** In: none. Out: keys whose bubble was shown with `persist` (pinned, no handles).
   * Why: the scene unpins exactly those and leaves click and positioning bubbles alone. */
  get persistentKeys() {
    return [...this.active].filter(([, entry]) => entry.persist).map(([key]) => key);
  }

  /** Layout of a sprite's bubble: centre, half size and tail target (for tests). */
  boxOf(key) {
    const entry = this.active.get(key);
    if (!entry?.box) return null;
    const o = entry.offset || { x: 0, y: 0 };
    return { x: entry.box.x + o.x, y: entry.box.y + o.y, hx: entry.box.hx, hy: entry.box.hy, tip: { x: entry.box.anchor.x + o.x, y: entry.box.anchor.y + o.y } };
  }
}
