/**
 * backdrop-adjust.js: the saved backdrop image adjustments (B-033), DOM-free.
 *
 * INDEX
 *   BACKDROP_ADJUST_DEFAULTS   neutral values (no change to the cover-framed image)
 *   normaliseBackdropAdjust    validated, clamped copy, or null when everything is neutral
 *   adjustColourKey            cache key for the colour part only
 *
 * NOTES
 *   Shape: { tint "#rrggbb", brightness 0..2, rgb { r, g, b } 0..2,
 *            scale 0.1..10 (× the cover scale), x, y -2..2 (image centre offset as
 *            fractions of the stage size), rotation degrees in [-180, 180) clockwise }.
 *   Colour follows the sprite formula: channel × tint × rgb multiplier × brightness,
 *   clamped. Applies to backdrop IMAGES only; videos ignore it (long-term goal).
 *   Saved as `bg.adjust` in scene state only when not neutral.
 */

export const BACKDROP_ADJUST_DEFAULTS = Object.freeze({
  tint: "#ffffff", brightness: 1, rgb: Object.freeze({ r: 1, g: 1, b: 1 }), scale: 1, x: 0, y: 0, rotation: 0,
});

/** In: value, min, max, fallback. Out: a finite clamped number.
 * Why: saved scenes are untrusted; junk falls back to the neutral value. */
function num(value, min, max, fallback) {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

/** In: raw saved adjustments (anything).
 * Out: a fresh normalised object, or null when every field is neutral.
 * Why: one place decides what the runtime draws, persists and exports. */
export function normaliseBackdropAdjust(raw) {
  if (!raw || typeof raw !== "object") return null;
  const d = BACKDROP_ADJUST_DEFAULTS;
  let rotation = num(raw.rotation, -1e6, 1e6, 0) % 360;
  if (rotation >= 180) rotation -= 360;
  if (rotation < -180) rotation += 360;
  const out = {
    tint: typeof raw.tint === "string" && /^#[\da-f]{6}$/i.test(raw.tint) ? raw.tint.toLowerCase() : d.tint,
    brightness: num(raw.brightness, 0, 2, 1),
    rgb: { r: num(raw.rgb?.r, 0, 2, 1), g: num(raw.rgb?.g, 0, 2, 1), b: num(raw.rgb?.b, 0, 2, 1) },
    scale: num(raw.scale, 0.1, 10, 1),
    x: num(raw.x, -2, 2, 0),
    y: num(raw.y, -2, 2, 0),
    rotation: rotation || 0,
  };
  const neutral = out.tint === d.tint && out.brightness === 1 && out.rgb.r === 1 && out.rgb.g === 1
    && out.rgb.b === 1 && out.scale === 1 && out.x === 0 && out.y === 0 && out.rotation === 0;
  return neutral ? null : out;
}

/** In: normalised adjustments. Out: string, "" when the colour part is neutral.
 * Why: the painter re-bakes pixels only when colour changes, not on move/scale/turn. */
export function adjustColourKey(adjust) {
  if (!adjust) return "";
  const { tint, brightness, rgb } = adjust;
  const key = `${tint}|${brightness}|${rgb.r}|${rgb.g}|${rgb.b}`;
  return key === "#ffffff|1|1|1|1" ? "" : key;
}
