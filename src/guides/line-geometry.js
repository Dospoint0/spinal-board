/**
 * line-geometry.js: 2D line maths for showing guides on the canvas: clipping
 * infinite lines to the canvas box, intersecting lines, and the visible
 * segments of guide lines and the solved horizon.
 *
 * INDEX
 *   clipLineToBox      clip the infinite line through two points to the canvas box
 *   lineIntersection   intersection of two infinite lines (null when parallel)
 *   guideRaySegment    visible part of a guide line, stopping at its vanishing point
 *   horizonSegment     visible part of a solved horizon line, in canvas px
 *
 * NOTES
 *   Points are { x, y } in canvas px. Segments are two-point arrays [p, q].
 *   Functions here run inside the overlay's per-frame redraw: keep them
 *   allocation-light.
 */
import { frameToCanvas } from "./backdrop-frame.js";

/** In: points a, b (canvas px) and the canvas size w x hgt.
 * Out: [p, q], the line through a and b clipped to the box (4 px margin), or null.
 * Why: guides and the horizon extend past the marked points to the canvas edge
 *   (Liang–Barsky clipping). */
export function clipLineToBox(a, b, w, hgt) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  if (Math.hypot(dx, dy) < 1e-8) return null;
  let t0 = -Infinity;
  let t1 = Infinity;
  const m = 4;
  const edges = [
    [-dx, a.x + m],
    [dx, w + m - a.x],
    [-dy, a.y + m],
    [dy, hgt + m - a.y],
  ];
  for (const [p, q] of edges) {
    if (Math.abs(p) < 1e-12) {
      if (q < 0) return null;
      continue;
    }
    const t = q / p;
    if (p < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
  }
  if (t0 > t1) return null;
  return [
    { x: a.x + t0 * dx, y: a.y + t0 * dy },
    { x: a.x + t1 * dx, y: a.y + t1 * dy },
  ];
}

/** In: line a-b and line c-d (points { x, y }).
 * Out: their intersection { x, y }, or null when (nearly) parallel.
 * Why: a side guide's bottom and top lines meet at its vanishing point. */
export function lineIntersection(a, b, c, d) {
  const den = (a.x - b.x) * (c.y - d.y) - (a.y - b.y) * (c.x - d.x);
  if (Math.abs(den) < 1e-9) return null;
  const t = ((a.x - c.x) * (c.y - d.y) - (a.y - c.y) * (c.x - d.x)) / den;
  return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
}

/** In: marked points a, b (canvas px), vanishing point vp or null, canvas size w x hgt.
 * Out: [p, q] to draw, or null when the line misses the canvas.
 * Why: a guide line runs from the canvas edge through its points toward the
 *   vanishing point and stops there when it is on screen (the far side is meaningless). */
export function guideRaySegment(a, b, vp, w, hgt) {
  const seg = clipLineToBox(a, b, w, hgt);
  if (!seg) return null;
  if (vp && vp.x > -w && vp.x < 2 * w && vp.y > -hgt && vp.y < 2 * hgt) {
    // Keep the side of the line that contains the marked points.
    const dir = { x: b.x - a.x, y: b.y - a.y };
    const tv = ((vp.x - a.x) * dir.x + (vp.y - a.y) * dir.y) / (dir.x * dir.x + dir.y * dir.y || 1);
    const proj = (p) => ((p.x - a.x) * dir.x + (p.y - a.y) * dir.y) / (dir.x * dir.x + dir.y * dir.y || 1);
    if (tv > 1) seg[1] = proj(seg[1]) > tv ? vp : seg[1];
    else if (tv < 0) seg[0] = proj(seg[0]) < tv ? vp : seg[0];
  }
  return seg;
}

/** In: horizon [a, b, c] (a·x + b·y + c = 0 in frame px, from solvePerspective),
 *   frame f (backdrop-frame.js), canvas size w x hgt.
 * Out: [p, q] in canvas px, or null when the horizon misses the canvas.
 * Why: the horizon is drawn across the whole canvas; it is sampled at the
 *   frame edges along its steeper axis to stay numerically stable. */
export function horizonSegment(horizon, f, w, hgt) {
  const [a, b, c] = horizon;
  let p1;
  let p2;
  if (Math.abs(b) > Math.abs(a)) {
    p1 = frameToCanvas(0, -c / b, f);
    p2 = frameToCanvas(f.W, -(c + a * f.W) / b, f);
  } else {
    p1 = frameToCanvas(-c / a, 0, f);
    p2 = frameToCanvas(-(c + b * f.H) / a, f.H, f);
  }
  return clipLineToBox(p1, p2, w, hgt);
}
