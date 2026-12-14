/**
 * path-filters.js: reshaping drawn flat [x, y, ...] point paths, either to
 * fewer points (simplify) or to rounder corners (smooth).
 *
 * INDEX
 *   SMOOTH_ITERATIONS  default / min / max Chaikin iteration count
 *   simplifyPath       Ramer-Douglas-Peucker simplification of an open path
 *   smoothPath         Chaikin corner cutting of an open or closed path
 *   _chaikinPass       internal: one corner-cutting pass into a given array
 *
 * NOTES
 *   Paths are open unless an option says closed; a closed path is closed
 *   implicitly (first vertex not repeated at the end). Both functions return
 *   fresh arrays and never change their input. Smoothing doubles the vertex
 *   count per iteration, so smooth first and simplify after when both apply.
 */

export const SMOOTH_ITERATIONS = Object.freeze({ default: 2, min: 0, max: 6 });

/** In: points: flat [x, y, ...] open path; tolerance: max distance (same units)
 *   a dropped vertex may lie from the simplified path; non-finite/negative = 0.
 * Out: new flat path; first and last vertex always kept; paths of <= 2 vertices copied.
 * Why: Ramer-Douglas-Peucker keeps a stroke's shape with far fewer vertices.
 *   Iterative (no recursion limit on long strokes); distance is to the segment. */
export function simplifyPath(points, tolerance) {
  const n = points.length >> 1;
  if (n <= 2) return points.slice(0, n * 2);
  const tol = Number.isFinite(tolerance) && tolerance > 0 ? tolerance : 0;
  const tol2 = tol * tol;
  const keep = new Uint8Array(n);
  keep[0] = keep[n - 1] = 1;
  const stack = [0, n - 1];
  while (stack.length) {
    const last = stack.pop(), first = stack.pop();
    const ax = points[first * 2], ay = points[first * 2 + 1];
    const dx = points[last * 2] - ax, dy = points[last * 2 + 1] - ay;
    const len2 = dx * dx + dy * dy;
    let maxD2 = -1, idx = -1;
    for (let i = first + 1; i < last; i++) {
      let px = points[i * 2] - ax, py = points[i * 2 + 1] - ay;
      if (len2 > 0) {
        const t = Math.min(1, Math.max(0, (px * dx + py * dy) / len2));
        px -= t * dx;
        py -= t * dy;
      }
      const d2 = px * px + py * py;
      if (d2 > maxD2) { maxD2 = d2; idx = i; }
    }
    if (idx >= 0 && maxD2 > tol2) {
      keep[idx] = 1;
      stack.push(first, idx, idx, last);
    }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(points[i * 2], points[i * 2 + 1]);
  return out;
}

/** In: points: flat [x, y, ...]; options { iterations } (rounded, clamped to
 *   SMOOTH_ITERATIONS; default SMOOTH_ITERATIONS.default) and { closed } (default false).
 * Out: new flat path of n * 2^iterations vertices. Open: first and last vertex
 *   kept. Closed: every corner cut, including those at the closing edge. Paths
 *   of < 3 vertices (nothing to round) and 0 iterations are copied.
 * Why: optional smoothing of hand-drawn strokes and lassos; Chaikin is cheap and
 *   stays inside the original polyline's convex hull. Allocates the result plus
 *   one half-size scratch array, whatever the iteration count. */
export function smoothPath(points, { iterations, closed = false } = {}) {
  const want = Number.isFinite(iterations) ? Math.round(iterations) : SMOOTH_ITERATIONS.default;
  const k = Math.min(SMOOTH_ITERATIONS.max, Math.max(SMOOTH_ITERATIONS.min, want));
  const n = points.length >> 1;
  if (k === 0 || n < 3) return points.slice(0, n * 2);
  const out = new Array(n * 2 ** (k + 1));
  const scratch = k > 1 ? new Array(n * 2 ** k) : null;
  let src = points, len = n;
  for (let pass = 1; pass <= k; pass++) {
    // Alternate buffers so that the last pass lands in `out`.
    const dst = (k - pass) % 2 === 0 ? out : scratch;
    _chaikinPass(src, len, dst, closed);
    src = dst;
    len *= 2;
  }
  return out;
}

/** In: src: flat path whose first n vertices are used (n >= 2); dst: array with
 *   room for 2n vertices; closed: whether the edge back to vertex 0 is cut too.
 * Out: none; dst holds 2n vertices: each edge's 1/4 and 3/4 points (open paths:
 *   n - 1 edges, framed by the original first and last vertex).
 * Why: one Chaikin pass, writing into a reused buffer to stay allocation-light. */
function _chaikinPass(src, n, dst, closed) {
  let w = 0;
  if (!closed) { dst[w++] = src[0]; dst[w++] = src[1]; }
  const edges = closed ? n : n - 1;
  for (let i = 0; i < edges; i++) {
    const a = i * 2, b = ((i + 1) % n) * 2;
    const ax = src[a], ay = src[a + 1], bx = src[b], by = src[b + 1];
    dst[w++] = 0.75 * ax + 0.25 * bx;
    dst[w++] = 0.75 * ay + 0.25 * by;
    dst[w++] = 0.25 * ax + 0.75 * bx;
    dst[w++] = 0.25 * ay + 0.75 * by;
  }
  if (!closed) { dst[w++] = src[n * 2 - 2]; dst[w] = src[n * 2 - 1]; }
}
