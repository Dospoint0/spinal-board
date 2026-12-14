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
 *   enabled, auto, depthOrder, override, defaultHeightCm, relK: relative-scale anchor | null }.
 */
import { clampOverride, DEFAULT_CHARACTER_HEIGHT_CM } from "./perspective.js";
import { validGuideSet } from "./guide-elements.js";

/** In: none.
 * Out: perspective and auto-sizing on, depth layering off, no own guides.
 * Why: a new scene opts in without automatically placing any guides. */
export function newScenePerspective() {
  return { guides: null, enabled: true, auto: true, depthOrder: false, override: 1, defaultHeightCm: DEFAULT_CHARACTER_HEIGHT_CM, relK: null };
}

/** In: p, a saved scene.perspective (any value, possibly missing).
 * Out: complete settings with an explicit master switch and independent auto setting.
 * Why: legacy scenes use their previous auto-sizing setting as the master switch;
 *   scenes predating perspective stay off so their sprites don't resize. */
export function normaliseSettings(p) {
  if (!p || typeof p !== "object") return { ...newScenePerspective(), enabled: false, auto: false };
  const positive = (n) => Number.isFinite(n) && n > 0;
  const auto = p.auto !== false;
  return {
    guides: validGuideSet(p.guides) ? p.guides : null,
    enabled: typeof p.enabled === "boolean" ? p.enabled : auto,
    auto,
    depthOrder: p.depthOrder === true,
    override: clampOverride(p.override ?? 1),
    defaultHeightCm: positive(p.defaultHeightCm) ? p.defaultHeightCm : DEFAULT_CHARACTER_HEIGHT_CM,
    relK: positive(p.relK) ? p.relK : null,
  };
}
