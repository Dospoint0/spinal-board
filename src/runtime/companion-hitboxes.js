/**
 * companion-hitboxes.js: bone-space transforms for Spine hitboxes.
 * INDEX
 *   hitboxAtPoint      first hitbox containing a skeleton-world point
 *   projectBoneToStage bone-local affine in preview canvas coordinates
 */
import { toBoneSpace } from "../drawing/bone-space.js";
import { pointInShape } from "../drawing/hit-test.js";

/** In: ordered hitboxes, lookup of the current skeleton bone, and a skeleton-world point.
 * Out: the first compatible hitbox containing the point, or null.
 * Why: hitboxes use the moving bone pose, not the original skeleton or the canvas plane. */
export function hitboxAtPoint(hitboxes, findBone, point) {
  if (!point || !hitboxes?.length) return null;
  const world = [point.x, point.y];
  const local = [0, 0];
  for (const hitbox of hitboxes) {
    const bone = findBone(hitbox.bone);
    if (!bone || bone.active === false || !toBoneSpace(world, bone, local)) continue;
    if (pointInShape(hitbox.shape, local[0], local[1])) return hitbox;
  }
  return null;
}

/** In: Spine bone and a projection (world x, y) -> stage point.
 * Out: affine transform from bone-local units to stage CSS pixels, or null.
 * Why: the drawing overlay must follow bone twist, scale, sprite orientation and preview zoom. */
export function projectBoneToStage(bone, project) {
  if (!bone || bone.active === false) return null;
  const { a, b, c, d, worldX, worldY } = bone;
  if (![a, b, c, d, worldX, worldY].every(Number.isFinite)) return null;
  const origin = project(worldX, worldY);
  const xBasis = project(worldX + a, worldY + c);
  const yBasis = project(worldX + b, worldY + d);
  if (![origin, xBasis, yBasis].every((point) => Number.isFinite(point?.x) && Number.isFinite(point?.y))) return null;
  return {
    a: xBasis.x - origin.x, b: yBasis.x - origin.x,
    c: xBasis.y - origin.y, d: yBasis.y - origin.y,
    worldX: origin.x, worldY: origin.y,
  };
}
