/**
 * guide-overlay.js: the SVG overlay on the stage: guides, the solved
 * horizon, the placement preview, head/feet calibration lines, drag handles
 * and the height ruler under the mouse.
 *
 * INDEX
 *   createGuideOverlay   factory; appends the SVG, returns the functions below
 *   svgEl                create an SVG element under a parent
 *   line                 a line with a dark outline
 *   label                a text label next to a point
 *   guideLine            a guide line toward its vanishing point
 *   handle               a draggable point handle
 *   heightAtCanvas       ruler height (canvas px) at a canvas point
 *   renderOverlay        redraw the whole overlay
 *   scheduleOverlay      redraw on the next animation frame (coalesced)
 *
 * NOTES
 *   Performance-critical: renderOverlay runs every frame while the pointer
 *   moves over the stage with the panel open (scheduleOverlay). It rebuilds
 *   the SVG from scratch; keep it free of extra allocation and indirection.
 */
import { formatHeight } from "./height-text.js";
import { uvToCanvas } from "../../../guides/backdrop-frame.js";
import { GUIDE_POINT_PATHS, guidePoint } from "../../../guides/guide-elements.js";
import { lineIntersection, guideRaySegment, horizonSegment } from "../../../guides/line-geometry.js";
import { uprightHeightPx } from "../../../guides/auto-size.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const COLORS = { ground: "#38e8ff", height: "#ffcf33", horizon: "#ff4d6d", eye: "#d08bff", ruler: "#9dff8a" };

/** In: deps { stageContent (#stage-content, zoomed with the canvas), scene, state,
 *   model (perspective-model.js) }.
 * Out: { svg, renderOverlay, scheduleOverlay, heightAtCanvas }.
 * Why: drawing is separate from the pointer handling that drives it
 *   (calibration-interaction.js); drawn in canvas px, it stays aligned at any zoom.
 * Side effects / errors: appends the overlay SVG to the stage content box. */
export function createGuideOverlay({ stageContent, scene, state, model }) {
  const { canvasSize, frame, effective, solvedUsable } = model;

  const svg = document.createElementNS(SVG_NS, "svg");
  svg.id = "perspective-overlay";
  svg.classList.add("persp-overlay", "hidden");
  stageContent.appendChild(svg);

  /** In: SVG tag, attributes (null values skipped), parent (default the overlay).
   * Out: the new element, appended to parent.
   * Why: all overlay shapes are built this way. */
  function svgEl(tag, attrs, parent = svg) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, String(v));
    parent.appendChild(el);
    return el;
  }

  /** In: points p, q (canvas px), colour, { dash, width = 2, parent }.
   * Out: no return value.
   * Why: a dark outline keeps lines visible on any backdrop. */
  function line(p, q, color, { dash = null, width = 2, parent = svg } = {}) {
    svgEl("line", { x1: p.x, y1: p.y, x2: q.x, y2: q.y, stroke: "rgba(0,0,0,0.75)", "stroke-width": width + 2.5, "stroke-dasharray": dash, "stroke-linecap": "square" }, parent);
    svgEl("line", { x1: p.x, y1: p.y, x2: q.x, y2: q.y, stroke: color, "stroke-width": width, "stroke-dasharray": dash, "stroke-linecap": "square" }, parent);
  }

  /** In: point p, text, colour, parent.
   * Out: no return value.
   * Why: labels sit up-right of the point they name. */
  function label(p, text, color, parent = svg) {
    const t = svgEl("text", { x: p.x + 8, y: p.y - 6, fill: color, class: "persp-label" }, parent);
    t.textContent = text;
  }

  /** In: marked points a, b, vanishing point vp (or null), colour, line options.
   * Out: no return value.
   * Why: from the canvas edge through a and b toward their vanishing point
   *   (stopping there when it is on screen); see guideRaySegment. */
  function guideLine(a, b, vp, color, opts) {
    const { w, h: hgt } = canvasSize();
    const seg = guideRaySegment(a, b, vp, w, hgt);
    if (!seg) return;
    line(seg[0], seg[1], color, opts);
  }

  /** In: point p (canvas px), element id, point path, colour.
   * Out: no return value.
   * Why: handles carry data-el / data-path so a pointerdown knows what to drag. */
  function handle(p, elId, path, color) {
    const g = svgEl("g", { class: "persp-handle", "data-el": elId, "data-path": path });
    svgEl("rect", { x: p.x - 6, y: p.y - 6, width: 12, height: 12, fill: "rgba(0,0,0,0.75)" }, g);
    svgEl("rect", { x: p.x - 4, y: p.y - 4, width: 8, height: 8, fill: color }, g);
  }

  /** In: canvas px (x, y), height cm.
   * Out: canvas px height of an upright of that height there; 0 above the
   *   horizon; null when perspective is off or lacks a usable (or anchored) solve.
   * Why: the ruler under the mouse and the test hook's heightAt. */
  function heightAtCanvas(x, y, cm) {
    if (!state.settings.enabled || !solvedUsable()) return null;
    return uprightHeightPx(state.solved, state.settings.relK, frame(), x, y, cm);
  }

  /** In: none (state).
   * Out: no return value.
   * Why: the overlay is cheap to rebuild and always matches the state.
   * Side effects / errors: replaces the SVG's children; always hides it while perspective is off. */
  function renderOverlay() {
    const { solved, settings, units, panelOpen, keepVisible, placing, calibrating, mouse } = state;
    const inPreview = document.body.classList.contains("preview");
    const show = settings.enabled && !inPreview && (panelOpen || keepVisible || placing || calibrating);
    svg.classList.toggle("hidden", !show);
    svg.replaceChildren();
    if (!show) return;
    const { w, h: hgt } = canvasSize();
    svg.setAttribute("width", String(w));
    svg.setAttribute("height", String(hgt));
    svg.setAttribute("viewBox", `0 0 ${w} ${hgt}`);
    const f = frame();
    const { guides } = effective();
    const interactive = panelOpen && !placing && !calibrating;

    // Horizon.
    if (solvedUsable() && solved.horizon) {
      const seg = horizonSegment(solved.horizon, f, w, hgt);
      if (seg) {
        line(seg[0], seg[1], COLORS.horizon, { dash: "10 6", width: 2 });
        label({ x: Math.min(seg[0].x, seg[1].x) + 4, y: (seg[0].y + seg[1].y) / 2 }, "horizon", COLORS.horizon);
      }
    }

    const postPairs = new Map();
    for (const el of guides?.elements || []) {
      const P = (p) => uvToCanvas(p, f);
      if (el.type === "side") {
        const [b0, b1] = el.bottom.map(P);
        const [t0, t1] = el.top.map(P);
        const vp = lineIntersection(b0, b1, t0, t1);
        guideLine(b0, b1, vp, COLORS.ground);
        guideLine(t0, t1, vp, COLORS.height, { dash: "8 5" });
        label(t1, formatHeight(el.heightCm, units), COLORS.height);
      } else if (el.type === "post") {
        const a = P(el.foot);
        const b = P(el.head);
        const color = el.eyeTest ? COLORS.eye : COLORS.height;
        line(a, b, color, { width: 3 });
        line({ x: a.x - 7, y: a.y }, { x: a.x + 7, y: a.y }, color);
        line({ x: b.x - 7, y: b.y }, { x: b.x + 7, y: b.y }, color);
        label(b, `${el.eyeTest ? `${el.label || "eye test"} ` : ""}${formatHeight(el.heightCm, units)}`, color);
        if (el.pairId) {
          const other = postPairs.get(el.pairId);
          if (!other) postPairs.set(el.pairId, { a, b, heightCm: el.heightCm });
          else {
            line(other.a, a, COLORS.ground, { dash: "5 4" });
            if (other.heightCm === el.heightCm) line(other.b, b, COLORS.height, { dash: "5 4" });
          }
        }
      } else if (el.type === "rect") {
        const c = el.corners.map(P);
        for (let i = 0; i < 4; i++) line(c[i], c[(i + 1) % 4], COLORS.ground, { width: 2 });
        c.forEach((p, i) => label(p, String(i + 1), COLORS.ground));
      }
      if (interactive) {
        for (const path of GUIDE_POINT_PATHS[el.type] || []) {
          const p = guidePoint(el, path);
          if (p) handle(P(p), el.id, path, el.type === "post" && el.eyeTest ? COLORS.eye : path.startsWith("top") || path === "head" ? COLORS.height : COLORS.ground);
        }
      }
    }

    // Placement preview.
    if (placing) {
      const pts = placing.points.map((p) => uvToCanvas(p, f));
      const kind = placing.kind;
      const all = mouse ? [...pts, mouse] : pts;
      const pairColor = (i) => (kind.startsWith("side") ? (i < 2 ? COLORS.ground : COLORS.height) : kind === "rect" ? COLORS.ground : i % 2 ? COLORS.height : COLORS.ground);
      if (kind === "rect") {
        for (let i = 1; i < all.length; i++) line(all[i - 1], all[i], COLORS.ground);
        if (all.length === 4) line(all[3], all[0], COLORS.ground, { dash: "4 4" });
      } else {
        for (let i = 1; i < all.length; i += 2) line(all[i - 1], all[i], pairColor(i), { dash: i === all.length - 1 && mouse ? "4 4" : null });
      }
      all.forEach((p, i) => {
        svgEl("rect", { x: p.x - 4, y: p.y - 4, width: 8, height: 8, fill: pairColor(i), stroke: "#000", "stroke-width": 1.5 });
      });
    }

    // Character head/feet calibration.
    if (calibrating) {
      const sprite = scene.sprites.get(calibrating.spriteId);
      const r = sprite?.model.modelRect(w, hgt);
      if (r) {
        const bh = r.bottom - r.top;
        svgEl("rect", { x: r.left, y: r.top, width: r.right - r.left, height: bh, fill: "none", stroke: "rgba(255,255,255,0.5)", "stroke-dasharray": "3 3" });
        for (const which of ["head", "foot"]) {
          // Off-screen markers are drawn at the edge so they can be grabbed.
          const y = Math.min(hgt - 10, Math.max(10, r.top + calibrating[which] * bh));
          const g = svgEl("g", { class: "persp-handle persp-calib", "data-calib": which });
          svgEl("rect", { x: r.left - 20, y: y - 7, width: r.right - r.left + 40, height: 14, fill: "transparent" }, g);
          line({ x: r.left - 20, y }, { x: r.right + 20, y }, which === "head" ? COLORS.height : COLORS.ground, { width: 3, parent: g });
          label({ x: r.right + 16, y: y + 4 }, which === "head" ? "HEAD" : "FEET", which === "head" ? COLORS.height : COLORS.ground, g);
        }
      }
    }

    // Ruler: a default-height character at the mouse.
    if (mouse && panelOpen && !placing && !calibrating && solvedUsable()) {
      const px = heightAtCanvas(mouse.x, mouse.y, settings.defaultHeightCm);
      if (px > 0) {
        line(mouse, { x: mouse.x, y: mouse.y - px }, COLORS.ruler, { width: 3 });
        line({ x: mouse.x - 6, y: mouse.y }, { x: mouse.x + 6, y: mouse.y }, COLORS.ruler);
        line({ x: mouse.x - 6, y: mouse.y - px }, { x: mouse.x + 6, y: mouse.y - px }, COLORS.ruler);
        label({ x: mouse.x, y: mouse.y - px }, `${formatHeight(settings.defaultHeightCm, units)} here`, COLORS.ruler);
      } else if (px === 0) {
        label(mouse, "above the horizon", COLORS.horizon);
      }
    }
  }

  let overlayRaf = 0;
  /** In: none.
   * Out: no return value.
   * Why: pointer moves come faster than frames; redraw at most once per frame. */
  function scheduleOverlay() {
    if (overlayRaf) return;
    overlayRaf = requestAnimationFrame(() => {
      overlayRaf = 0;
      renderOverlay();
    });
  }

  return { svg, renderOverlay, scheduleOverlay, heightAtCanvas };
}
