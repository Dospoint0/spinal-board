/**
 * depth-order.js: back-to-front order of characters by how near the camera
 * their feet stand, within the user's layers.
 *
 * INDEX
 *   depthNearness   nearness key from the scale at the feet (-Infinity = farthest)
 *   compareDepth    sort comparator: layer, then nearness, then image y, then current order
 *   compareNumbers  internal: plain three-way number compare
 *   compareNear     internal: number compare with a relative float tolerance
 *
 * NOTES
 *   Entries are { layer: layer index (Infinity if unknown), ppm: nearness,
 *   y: feet y in frame px (-Infinity if unknown), i: current draw index }.
 *   Sorting entries with compareDepth gives back-to-front draw order.
 */

/** In: ppm, frame px per metre of upright height at a character's feet.
 * Out: ppm when usable, else -Infinity.
 * Why: a bigger scale means nearer (exact for tilted horizons too, where image
 *   y alone would be wrong); feet above the horizon count as farthest away. */
export function depthNearness(ppm) {
  return ppm > 0 && Number.isFinite(ppm) ? ppm : -Infinity;
}

/** In: a, b numbers (may be ±Infinity).
 * Out: -1, 0 or 1.
 * Why: base of the tolerant compare; keeps Infinity layers last. */
function compareNumbers(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** In: a, b numbers.
 * Out: 0 when equal within a relative 1e-6, else compareNumbers(a, b).
 * Why: float noise between characters standing on the same ground line must
 *   not flip their order. */
function compareNear(a, b) {
  if (a === b) return 0;
  if (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1e-6 * Math.max(Math.abs(a), Math.abs(b))) return 0;
  return compareNumbers(a, b);
}

/** In: entries a, b ({ layer, ppm, y, i }, see NOTES).
 * Out: negative when a draws before (behind) b.
 * Why: layers stay hard groups (a far character in a higher layer still draws
 *   above a near one in a lower layer); ties keep their current order (stable). */
export function compareDepth(a, b) {
  return compareNumbers(a.layer, b.layer) || compareNear(a.ppm, b.ppm) || compareNear(a.y, b.y) || a.i - b.i;
}
