/**
 * group-flags.js: group visibility and lock (B-057, B-059, B-060). DOM-free.
 * Groups are layers and sprite categories; their flags are separate from the
 * element flags on each sprite, so turning a group back on restores whatever
 * the elements had (owner decision). The editor-only "view only" target is
 * also resolved here.
 *
 * INDEX
 *   SPRITE_CATEGORIES        category ids, in display order
 *   spriteCategory           category id of a sprite (by its kind)
 *   normaliseLayers          saved layer list -> live records { id, name, hidden, locked }
 *   serialiseLayers          live layer records -> saved list (flags omitted when false)
 *   normaliseCategoryFlags   saved categoryFlags -> full live map
 *   serialiseCategoryFlags   live map -> saved object, or undefined when all off
 *   normaliseViewOnly        { layerId } / { category } target, or null
 *   effectiveHidden          sprite own / layer / category / view-only hidden
 *   effectiveLocked          sprite own / layer / category locked
 *   effectiveBubbleHidden    bubble own / Overlays / its sprite's own groups / view-only (B-089)
 *   effectiveBubbleLocked    bubble own / Overlays locked (B-089)
 *   _ownGroupsHidden         internal: sprite own / layer / category hidden, without view-only
 *
 * NOTES
 *   "overlays" (speech bubbles, drawings) has no sprite kind, so no sprite maps
 *   there. Speech bubbles belong to it (B-089): Overlays hidden/locked/only act
 *   on bubbles, while a bubble still hides with its sprite's own eye, layer and
 *   category. Under a view-only target a bubble is inside when its sprite's
 *   layer is the target layer, or when the target is the Overlays category.
 *   Effective hidden is only evaluated when flags change: the scene folds it
 *   into `model.hidden`, so the per-frame draw check stays one boolean.
 */

/** Category ids (B-060): media = image/gif/video, models = spine/live2d, overlays = speech bubbles (B-089). */
export const SPRITE_CATEGORIES = Object.freeze(["media", "models", "overlays"]);

const MEDIA_KINDS = new Set(["image", "gif", "video"]);

/** In: sprite record (uses `kind`). Out: "media" | "models" | "overlays".
 * Why: group flags address sprites by category; unknown kinds load as Spine, so they count as models. */
export function spriteCategory(sprite) {
  return MEDIA_KINDS.has(sprite?.kind) ? "media" : "models";
}

/** In: saved layers (anything). Out: live records with boolean flags; one default layer when none.
 * Why: scenes from before group flags, or hand-edited ones, must still load. */
export function normaliseLayers(raw) {
  const layers = Array.isArray(raw)
    ? raw.filter((l) => l && l.id).map((l) => ({ id: l.id, name: l.name || l.id, hidden: l.hidden === true, locked: l.locked === true }))
    : [];
  return layers.length ? layers : [{ id: "layer-1", name: "Layer 1", hidden: false, locked: false }];
}

/** In: live layer records. Out: plain saved list; `hidden` / `locked` only when true.
 * Why: scene files stay unchanged for scenes that never use group flags. */
export function serialiseLayers(layers) {
  return layers.map((l) => ({ id: l.id, name: l.name, ...(l.hidden ? { hidden: true } : {}), ...(l.locked ? { locked: true } : {}) }));
}

/** In: saved categoryFlags (anything). Out: { media: { hidden, locked }, models: …, overlays: … }, all booleans.
 * Why: the live map always has every category, so lookups never branch on absence. */
export function normaliseCategoryFlags(raw) {
  const flags = {};
  for (const cat of SPRITE_CATEGORIES) {
    const f = raw && typeof raw === "object" && Object.hasOwn(raw, cat) ? raw[cat] : null;
    flags[cat] = { hidden: f?.hidden === true, locked: f?.locked === true };
  }
  return flags;
}

/** In: live category map. Out: saved object with only the set flags, or undefined when all are off.
 * Why: omitted when unused, like element flags. */
export function serialiseCategoryFlags(flags) {
  let out;
  for (const cat of SPRITE_CATEGORIES) {
    const { hidden, locked } = flags[cat];
    if (hidden || locked) (out ??= {})[cat] = { ...(hidden ? { hidden: true } : {}), ...(locked ? { locked: true } : {}) };
  }
  return out;
}

/** In: target (anything) and the live layers. Out: { layerId } | { category } | null for invalid / unknown targets.
 * Why: a view-only target must name an existing group, or every sprite would vanish. */
export function normaliseViewOnly(target, layers) {
  if (!target || typeof target !== "object") return null;
  if (typeof target.layerId === "string" && layers.some((l) => l.id === target.layerId)) return { layerId: target.layerId };
  if (SPRITE_CATEGORIES.includes(target.category)) return { category: target.category };
  return null;
}

/** In: sprite, its layer record (or undefined), category map, viewOnly target or null.
 * Out: true if the sprite or any group it belongs to is hidden, or it is outside viewOnly.
 * Why: one rule for drawing, hit-testing and the editor (B-059/B-060). */
export function effectiveHidden(sprite, layer, categoryFlags, viewOnly) {
  if (_ownGroupsHidden(sprite, layer, categoryFlags)) return true;
  if (!viewOnly) return false;
  return viewOnly.layerId !== undefined ? sprite.layer !== viewOnly.layerId : spriteCategory(sprite) !== viewOnly.category;
}

/** In: sprite, its layer record (or undefined), category map. Out: true if the sprite's own eye,
 *   its layer or its category hides it (view-only left out).
 * Why: shared by sprites and their bubbles; bubbles answer view-only by their own category. */
function _ownGroupsHidden(sprite, layer, categoryFlags) {
  return !!(sprite.hidden || layer?.hidden || categoryFlags[spriteCategory(sprite)].hidden);
}

/** In: sprite with a bubble, its layer record (or undefined), category map, viewOnly target or null.
 * Out: true if the bubble's own eye or the Overlays eye hides it, its sprite is hidden by its own
 *   eye / layer / category, or it is outside viewOnly (another category, or another layer).
 * Why: B-089: bubbles sit in the Overlays category, so Overlays "only" shows them even though
 *   the same view hides their sprites, and Models/Media "only" hides them. */
export function effectiveBubbleHidden(sprite, layer, categoryFlags, viewOnly) {
  if (sprite.bubble?.hidden || categoryFlags.overlays.hidden) return true;
  if (_ownGroupsHidden(sprite, layer, categoryFlags)) return true;
  if (!viewOnly) return false;
  return viewOnly.layerId !== undefined ? sprite.layer !== viewOnly.layerId : viewOnly.category !== "overlays";
}

/** In: sprite (bubble owner), category map. Out: true if its bubble or the Overlays category is locked.
 * Why: B-089: the Overlays lock blocks bubble picking and moving; the sprite's own lock does not (B-056). */
export function effectiveBubbleLocked(sprite, categoryFlags) {
  return !!(sprite.bubble?.locked || categoryFlags.overlays.locked);
}

/** In: sprite, its layer record (or undefined), category map.
 * Out: true if the sprite, its layer or its category is locked.
 * Why: runtime edit refusals (e.g. rotation) must honour group locks too. */
export function effectiveLocked(sprite, layer, categoryFlags) {
  return !!(sprite.locked || layer?.locked || categoryFlags[spriteCategory(sprite)].locked);
}
