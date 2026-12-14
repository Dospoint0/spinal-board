/**
 * bone-space.js: converting points between skeleton world space and a bone's
 * local space, so hitboxes stored in bone space follow the bone.
 *
 * INDEX
 *   toBoneSpace    world points -> bone-local points (inverse affine)
 *   fromBoneSpace  bone-local points -> world points
 *
 * NOTES
 *   A bone is any object with { a, b, c, d, worldX, worldY }: world =
 *   (a*lx + b*ly + worldX, c*lx + d*ly + worldY). Spine Bone objects expose
 *   exactly these fields in runtimes 3.7 to 4.2, so the runtime can pass one
 *   directly. "World" is the skeleton's world space, not canvas pixels; the
 *   caller converts canvas <-> skeleton world. Neither function allocates when
 *   given `out`; `out` may be `points` itself (in-place).
 */

/** In: points: flat [x, y, ...] in world space; bone: { a, b, c, d, worldX, worldY };
 *   out: optional array to write into (may be `points`).
 * Out: `out` (or a new array) with bone-local points; null when the bone's
 *   matrix cannot be inverted (a bone scaled to 0, or non-finite fields).
 * Why: clicks arrive in world space; hitboxes are tested in bone space.
 *   Tip: for one click, reuse a 2-slot scratch array as both points and out. */
export function toBoneSpace(points, bone, out) {
  const { a, b, c, d, worldX, worldY } = bone;
  const det = a * d - b * c;
  if (det === 0 || !Number.isFinite(det) || !Number.isFinite(worldX) || !Number.isFinite(worldY)) return null;
  const inv = 1 / det;
  const dst = out ?? new Array(points.length);
  for (let i = 0; i + 1 < points.length; i += 2) {
    const dx = points[i] - worldX, dy = points[i + 1] - worldY;
    dst[i] = (d * dx - b * dy) * inv;
    dst[i + 1] = (a * dy - c * dx) * inv;
  }
  return dst;
}

/** In: points: flat [x, y, ...] in bone-local space; bone: { a, b, c, d, worldX, worldY };
 *   out: optional array to write into (may be `points`).
 * Out: `out` (or a new array) with world-space points.
 * Why: places a stored hitbox outline over the posed model (overlays, debug);
 *   the inverse of toBoneSpace. */
export function fromBoneSpace(points, bone, out) {
  const { a, b, c, d, worldX, worldY } = bone;
  const dst = out ?? new Array(points.length);
  for (let i = 0; i + 1 < points.length; i += 2) {
    const x = points[i], y = points[i + 1];
    dst[i] = a * x + b * y + worldX;
    dst[i + 1] = c * x + d * y + worldY;
  }
  return dst;
}
