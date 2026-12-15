/**
 * depth-order.js: back-to-front order of characters by how near the camera
 * their feet stand, within the user's layers.
 *
 * INDEX
 *   depthNearness   nearness key from the scale at the feet (-Infinity = farthest)
 *   compareDepth    sort comparator: layer, then nearness, then image y, then current order
 *   hazeDepth       0 (near) .. 1 (far) depth amount for depth haze (B-036)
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

/** In: ppm at a character's feet; ppm at the nearest visible ground (bottom of the stage).
 * Out: 0 at the near edge, rising toward 1 with distance; 1 above the horizon; null
 *   when the near reference is unusable.
 * Why: on the ground, px per metre falls in proportion to 1 / distance, so 1 − ratio
 *   grows smoothly with depth and is independent of the stage size. */
export function hazeDepth(ppm, nearPpm) {
  if (!(nearPpm > 0) || !Number.isFinite(nearPpm)) return null;
  if (!(ppm > 0) || !Number.isFinite(ppm)) return 1;
  return Math.min(1, Math.max(0, 1 - ppm / nearPpm));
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
