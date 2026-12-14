/**
 * colour-match.js: average a backdrop sample and map it to a sprite look (DOM-free, B-037).
 *
 * INDEX
 *   MATCH_TINT_MIX, MATCH_GRADE_STRENGTH, MATCH_NEUTRAL_BELOW   tunable mapping constants
 *   averageColour   alpha-weighted mean { r, g, b } of an RGBA buffer (or one rect of it)
 *   matchLook       sampled colour -> { tint, grade } for the sprite's appearance setters
 *   toHex           internal: 0..255 channels -> "#rrggbb"
 *
 * NOTES
 *   Mapping: grade colour = the sample scaled so its brightest channel is 255 (hue without
 *   darkening) at a fixed strength; tint = white mixed toward the sample by a fixed fraction,
 *   so the tint carries the darkness. A near-black or grey sample has no usable hue: its
 *   grade colour is #ffffff with strength 0, which scene-look.js normaliseGrade reads as
 *   "off". Tints use the lowercase "#rrggbb" of the inspector's colour input.
 */

/** PROVISIONAL: owner may tune. Fraction of the way from white toward the sample for the tint. */
export const MATCH_TINT_MIX = 0.25;
/** PROVISIONAL: owner may tune. Grade strength when the sample has a hue (0..1). */
export const MATCH_GRADE_STRENGTH = 0.35;
/** PROVISIONAL: owner may tune. Brightest channel below this (0..255) = too dark for a hue. */
export const MATCH_NEUTRAL_BELOW = 8;

/** In: RGBA bytes (straight alpha), buffer width and height, optional
 *   rect { left, top, right, bottom } in buffer px (clamped; fractions widen to whole px).
 * Out: { r, g, b } rounded 0..255, or null when no pixel has alpha > 0.
 * Why: backdrop samples can hold transparent or soft-edged pixels; weighting by alpha
 *   keeps them from pulling the average toward black. */
export function averageColour(rgba, width, height, rect = null) {
  const x0 = Math.max(0, Math.floor(rect?.left ?? 0)), x1 = Math.min(width, Math.ceil(rect?.right ?? width));
  const y0 = Math.max(0, Math.floor(rect?.top ?? 0)), y1 = Math.min(height, Math.ceil(rect?.bottom ?? height));
  let r = 0, g = 0, b = 0, weight = 0;
  for (let y = y0; y < y1; y++) {
    for (let i = (y * width + x0) * 4, end = (y * width + x1) * 4; i < end; i += 4) {
      const a = rgba[i + 3];
      if (!a) continue;
      r += rgba[i] * a;
      g += rgba[i + 1] * a;
      b += rgba[i + 2] * a;
      weight += a;
    }
  }
  return weight ? { r: Math.round(r / weight), g: Math.round(g / weight), b: Math.round(b / weight) } : null;
}

/** In: sampled colour { r, g, b } in 0..255.
 * Out: { tint: "#rrggbb", grade: { color: "#rrggbb", strength } } (strength 0 = grade off).
 * Why: one predictable rule for the one-shot auto-match; the values feed the existing
 *   tint field and setSpriteGrade unchanged. */
export function matchLook(colour) {
  const c = [colour.r, colour.g, colour.b].map((v) => Math.min(255, Math.max(0, Number(v) || 0)));
  const tint = toHex(c.map((v) => 255 + (v - 255) * MATCH_TINT_MIX));
  const max = Math.max(...c);
  const color = max < MATCH_NEUTRAL_BELOW ? "#ffffff" : toHex(c.map((v) => (v * 255) / max));
  return { tint, grade: { color, strength: color === "#ffffff" ? 0 : MATCH_GRADE_STRENGTH } };
}

/** In: three channel values (any real numbers). Out: lowercase "#rrggbb".
 * Why: rounds and clamps once so tint and grade share one hex format. */
function toHex(channels) {
  return `#${channels.map((v) => Math.min(255, Math.max(0, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
}
