/**
 * scene-look.js: saved per-sprite "Scene look" effect settings (DOM-free).
 *
 * INDEX
 *   normaliseGrade    light / colour grade { color, strength } or null when off (B-034)
 *   gradeFactors      per-channel multipliers the grade adds on top of tint × RGB × brightness
 *   normaliseHaze     depth haze { color, strength } or null when off (B-036)
 *   normaliseDepth    saved perspective depth 0..1, or null (no solved perspective)
 *   hazeUniform       [r, g, b, amount] for the compositor, or null when nothing shows
 *   normaliseShadow   contact shadow { size, softness, darkness, offset, direction } or null (B-035)
 *
 * NOTES
 *   Grade: final channel = tint × RGB multiplier × brightness × (1 − strength + strength × light),
 *   so strength 0 changes nothing and strength 1 multiplies by the light colour. Values
 *   are saved on the sprite only when the effect is on.
 *   Haze: colour = mix(sprite colour, haze colour, strength × depth); depth (0 near ..
 *   1 far) comes from the solved perspective (src/guides hazeDepth, fed by the editor
 *   and saved as `hazeDepth`); without it the haze uses its strength alone.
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

/** In: raw saved haze. Out: { color, strength 0..1 } or null.
 * Why: same rules as the grade: off when strength is 0 or the colour is invalid. */
export function normaliseHaze(raw) {
  return normaliseGrade(raw);
}

/** In: raw saved depth. Out: number in 0..1, or null.
 * Why: untrusted data; null means "no perspective", i.e. full strength. */
export function normaliseDepth(raw) {
  return typeof raw === "number" && Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : null;
}

/** In: normalised haze and depth. Out: [r, g, b, amount] or null.
 * Why: the compositor only needs the final colour and amount. */
export function hazeUniform(haze, depth) {
  if (!haze) return null;
  const amount = haze.strength * (depth ?? 1);
  if (!(amount > 0)) return null;
  const n = Number.parseInt(haze.color.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255, amount];
}

/** In: raw saved shadow (anything; null/undefined = off).
 * Out: { size 0.1..3, softness 0..1, darkness 0..1, offset 0..1, direction [0, 360) } or null.
 * Why: off by default and when fully transparent; defaults fill missing fields. */
export function normaliseShadow(raw) {
  if (!raw || typeof raw !== "object") return null;
  const num = (v, min, max, d) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d);
  const darkness = num(raw.darkness, 0, 1, 0.5);
  if (!(darkness > 0)) return null;
  const direction = ((num(raw.direction, -1e6, 1e6, 0) % 360) + 360) % 360;
  return { size: num(raw.size, 0.1, 3, 1), softness: num(raw.softness, 0, 1, 0.5), darkness, offset: num(raw.offset, 0, 1, 0), direction };
}

/** In: normalised grade or null. Out: [r, g, b] multipliers in 0..1.
 * Why: the grade folds into the model colour, so it costs nothing per frame. */
export function gradeFactors(grade) {
  if (!grade) return [1, 1, 1];
  const n = Number.parseInt(grade.color.slice(1), 16);
  const s = grade.strength;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => 1 - s + (s * c) / 255);
}
