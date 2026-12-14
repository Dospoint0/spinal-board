/**
 * guide-settings.js: a scene's perspective settings (scene.perspective):
 * defaults for new scenes and normalising saved ones.
 *
 * INDEX
 *   newScenePerspective   settings for a brand-new scene
 *   normaliseSettings     safe settings from whatever a saved scene holds
 *
 * NOTES
 *   Settings: { guides: guide set | null (null = use the backdrop's default),
 *   auto, depthOrder, override, defaultHeightCm, relK: relative-scale anchor | null }.
 */
import { clampOverride, DEFAULT_CHARACTER_HEIGHT_CM } from "./perspective.js";
import { validGuideSet } from "./guide-elements.js";

/** In: none.
 * Out: fresh settings: auto-sizing on, depth layering off, no own guides.
 * Why: new scenes opt in to auto-sizing; old scenes do not (see normaliseSettings). */
export function newScenePerspective() {
  return { guides: null, auto: true, depthOrder: false, override: 1, defaultHeightCm: DEFAULT_CHARACTER_HEIGHT_CM, relK: null };
}

/** In: p, a saved scene.perspective (any value, possibly missing).
 * Out: complete settings with invalid fields replaced by defaults.
 * Why: scenes saved before this feature (no field) start with auto-sizing OFF
 *   so nothing they contain resizes. */
export function normaliseSettings(p) {
  if (!p || typeof p !== "object") return { ...newScenePerspective(), auto: false };
  const positive = (n) => Number.isFinite(n) && n > 0;
  return {
    guides: validGuideSet(p.guides) ? p.guides : null,
    auto: p.auto !== false,
    depthOrder: p.depthOrder === true,
    override: clampOverride(p.override ?? 1),
    defaultHeightCm: positive(p.defaultHeightCm) ? p.defaultHeightCm : DEFAULT_CHARACTER_HEIGHT_CM,
    relK: positive(p.relK) ? p.relK : null,
  };
}
