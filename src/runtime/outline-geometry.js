/**
 * outline-geometry.js: allocation-free tests on slot outlines (flat [x, y, ...]
 * buffers that may be longer than the outline, so every call takes a vertex count).
 *
 * INDEX
 *   pointInPolygon    ray-casting point-in-polygon over the first n vertices
 *   polygonsOverlap   true when a vertex of one is inside the other or edges cross
 *   _segmentsCross    internal: proper crossing of two segments
 *
 * NOTES
 *   `src/drawing/` `pointInPolygon(pts, x, y)` reads the whole array, so it cannot
 *   take the reused scratch buffer without allocating a view per slot; it also
 *   has no segment test. These stay here for the per-click hit test.
 */

/** In: point x, y; flat vertex array; vertex count n (array may be longer).
 * Out: true when the point is inside (even-odd).
 * Why: the per-click hit test reuses one scratch buffer of the largest outline. */
export function pointInPolygon(x, y, vertices, vertexCount) {
  let inside = false;
  let j = vertexCount - 1;
  for (let i = 0; i < vertexCount; i++) {
    const xi = vertices[i * 2];
    const yi = vertices[i * 2 + 1];
    const xj = vertices[j * 2];
    const yj = vertices[j * 2 + 1];
    if ((yi < y && yj >= y) || (yj < y && yi >= y)) {
      if (xi + ((y - yi) / (yj - yi)) * (xj - xi) < x) inside = !inside;
    }
    j = i;
  }
  return inside;
}

/** In: polygon a (flat array, na vertices) and polygon b (flat array, nb vertices).
 * Out: true when any vertex of one lies inside the other or any edges cross.
 * Why: box selection counts partial overlap, and the box is rotated in world space. */
export function polygonsOverlap(a, na, b, nb) {
  for (let i = 0; i < na; i++) if (pointInPolygon(a[i * 2], a[i * 2 + 1], b, nb)) return true;
  for (let i = 0; i < nb; i++) if (pointInPolygon(b[i * 2], b[i * 2 + 1], a, na)) return true;
  for (let i = 0, pi = na - 1; i < na; pi = i++) {
    const ax = a[pi * 2], ay = a[pi * 2 + 1], bx = a[i * 2], by = a[i * 2 + 1];
    for (let j = 0, pj = nb - 1; j < nb; pj = j++) {
      if (_segmentsCross(ax, ay, bx, by, b[pj * 2], b[pj * 2 + 1], b[j * 2], b[j * 2 + 1])) return true;
    }
  }
  return false;
}

/** In: segment p1-p2 and segment p3-p4. Out: true when they cross (strictly or at an end).
 * Why: catches overlaps where no vertex of either polygon lies inside the other. */
function _segmentsCross(x1, y1, x2, y2, x3, y3, x4, y4) {
  const d1 = (x4 - x3) * (y1 - y3) - (y4 - y3) * (x1 - x3);
  const d2 = (x4 - x3) * (y2 - y3) - (y4 - y3) * (x2 - x3);
  const d3 = (x2 - x1) * (y3 - y1) - (y2 - y1) * (x3 - x1);
  const d4 = (x2 - x1) * (y4 - y1) - (y2 - y1) * (x4 - x1);
  return ((d1 <= 0 && d2 >= 0) || (d1 >= 0 && d2 <= 0)) && ((d3 <= 0 && d4 >= 0) || (d3 >= 0 && d4 <= 0)) &&
    !(d1 === 0 && d2 === 0); // collinear pairs are left to the vertex tests
}
