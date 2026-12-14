/**
 * scene-look.js: saved per-sprite "Scene look" effect settings (DOM-free).
 *
 * INDEX
 *   normaliseGrade    light / colour grade { color, strength } or null when off (B-034)
 *   gradeFactors      per-channel multipliers the grade adds on top of tint × RGB × brightness
 *
 * NOTES
 *   Grade: final channel = tint × RGB multiplier × brightness × (1 − strength + strength × light),
 *   so strength 0 changes nothing and strength 1 multiplies by the light colour. Values
 *   are saved on the sprite only when the effect is on.
 */

const HEX = /^#[\da-f]{6}$/i;

/** In: raw saved grade (anything). Out: { color: "#rrggbb", strength 0..1 } or null.
 * Why: untrusted scene data; strength 0 or a missing colour means "off" and is not saved. */
export function normaliseGrade(raw) {
  if (!raw || typeof raw !== "object" || !HEX.test(raw.color ?? "")) return null;
  const strength = typeof raw.strength === "number" && Number.isFinite(raw.strength)
    ? Math.min(1, Math.max(0, raw.strength)) : 0;
  return strength > 0 ? { color: raw.color.toLowerCase(), strength } : null;
}

/** In: normalised grade or null. Out: [r, g, b] multipliers in 0..1.
 * Why: the grade folds into the model colour, so it costs nothing per frame. */
export function gradeFactors(grade) {
  if (!grade) return [1, 1, 1];
  const n = Number.parseInt(grade.color.slice(1), 16);
  const s = grade.strength;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => 1 - s + (s * c) / 255);
}
