/**
 * bubble-config.js — speech-bubble settings shared by the editor, the
 * wallpaper runtimes and the (Node) exporter. No DOM access here, so the
 * exporter can import it to decide which fonts a package needs.
 *
 * A sprite's bubble is { lines, shape, theme, order, size, seconds } or null:
 *   lines    text shown on successive clicks (one entry per click)
 *   shape    speech | box | thought | shout | whisper | sfx (onomatopoeia)
 *   theme    comic | vn (visual novel) | pixel
 *   order    cycle (in turn) | random
 *   size     s | m | l
 *   seconds  how long it stays up; 0 = automatic (by text length)
 *   place    null (automatic, above the head) or { body: {u, v}, tip: {u, v}
 *            | null }: bubble centre and tail tip as fractions of the
 *            sprite's box (u across, v down; mirrored sprites flip u), so
 *            the bubble moves and scales with the element
 *   bone     Spine only: the bubble also follows this bone's animation
 *
 * Optional element fields (B-056; omitted at their defaults, so older files
 * and the exporter read the same shape):
 *   colour   "#rrggbb" fill of the bubble body (absent = the theme's fill)
 *   opacity  0..1 for the whole bubble (absent = 1)
 *   scale    free size factor on top of `size` (absent = 1), clamped to
 *            BUBBLE_SCALE_RANGE
 *   hidden   true = the bubble never shows (editor only; exports ignore it)
 *   locked   true = not editable on stage (editor only; exports ignore it)
 *
 * INDEX
 *   BUBBLE_SHAPES/THEMES/SIZES/FONTS, EXPORT_FONT_DIR   option lists and font files
 *   BUBBLE_SCALE_RANGE, BUBBLE_KEPT_FIELDS   scale limits; fields kept by setSpriteBubble
 *   bubbleColour, bubbleOpacity, bubbleScale  validate one look value (null = invalid)
 *   finiteNumber, fraction, normalisePlace   internal: number and place cleaning
 *   normaliseBubble, optionalFields          a clean bubble config, or null / its optional fields
 *   withKeptBubbleFields                    carry look and flags into a replacing config
 *   bubbleFontFiles                         fonts a list of serialized sprites needs
 *
 * Bubbles are drawn in code (SVG + text), not images. The only bundled
 * files are typefaces, all SIL OFL 1.1 (see assets/CREDITS.md).
 */

export const BUBBLE_SHAPES = Object.freeze([
  ["speech", "Speech bubble"],
  ["box", "Rectangle"],
  ["thought", "Thought cloud"],
  ["shout", "Shout burst"],
  ["whisper", "Whisper (dashed)"],
  ["sfx", "Onomatopoeia"],
]);

export const BUBBLE_THEMES = Object.freeze([
  ["comic", "Comic"],
  ["vn", "Visual novel"],
  ["pixel", "Pixel art"],
]);

export const BUBBLE_SIZES = Object.freeze([
  ["s", "Small"],
  ["m", "Medium"],
  ["l", "Large"],
]);

const MAX_LINES = 30;
const MAX_LINE_LENGTH = 200;

/** Typefaces per theme; files live in assets/fonts (editor) or fonts/ (exports). */
export const BUBBLE_FONTS = Object.freeze({
  comic: Object.freeze([
    Object.freeze({ family: "SB Comic", file: "ComicNeue-Bold.woff2", license: "OFL-ComicNeue.txt" }),
    Object.freeze({ family: "SB Bangers", file: "Bangers-Regular.woff2", license: "OFL-Bangers.txt" }),
  ]),
  vn: Object.freeze([]),
  pixel: Object.freeze([
    Object.freeze({ family: "SB Pixel Head", file: "PressStart2P-Regular.woff2", license: "OFL-PressStart2P.txt" }),
    Object.freeze({ family: "SB Pixel Body", file: "VT323-Regular.woff2", license: "OFL-VT323.txt" }),
  ]),
});

/** Package folder that holds bubble fonts in exported wallpapers. */
export const EXPORT_FONT_DIR = "fonts/";

/** Limits of the free bubble scale (B-056); out-of-range values are clamped. */
export const BUBBLE_SCALE_RANGE = Object.freeze({ min: 0.25, max: 4 });

/** Look and flag fields that `setSpriteBubble` keeps when the new config leaves them out. */
export const BUBBLE_KEPT_FIELDS = Object.freeze(["colour", "opacity", "scale", "hidden", "locked"]);

const ids = (list) => list.map(([id]) => id);

/** In: raw value. Out: a number (numbers or numeric strings), else NaN.
 * Why: saved files hold numbers, editor inputs may hand over strings; "" must not become 0. */
function finiteNumber(raw) {
  if (typeof raw === "number") return raw;
  return typeof raw === "string" && raw.trim() ? Number(raw) : NaN;
}

/** In: raw colour. Out: lowercase "#rrggbb", or null when not a 6-digit hex colour.
 * Why: one rule for loading, setting and exporting the bubble fill (B-056). */
export function bubbleColour(raw) {
  return typeof raw === "string" && /^#[0-9a-f]{6}$/i.test(raw) ? raw.toLowerCase() : null;
}

/** In: raw opacity. Out: number clamped to 0..1, or null when not a finite number.
 * Why: shared validation of the bubble opacity (B-056). */
export function bubbleOpacity(raw) {
  const n = finiteNumber(raw);
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : null;
}

/** In: raw scale. Out: number clamped to BUBBLE_SCALE_RANGE, or null when not a positive finite number.
 * Why: shared validation of the free bubble scale (B-056). */
export function bubbleScale(raw) {
  const n = finiteNumber(raw);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(BUBBLE_SCALE_RANGE.max, Math.max(BUBBLE_SCALE_RANGE.min, n));
}

/** In: { u, v }-like value. Out: clamped fractions, or null when not finite. */
const fraction = (p) => {
  const u = Number(p?.u);
  const v = Number(p?.v);
  return Number.isFinite(u) && Number.isFinite(v)
    ? { u: Math.min(4, Math.max(-3, u)), v: Math.min(4, Math.max(-3, v)) }
    : null;
};

/** In: raw place. Out: { body, tip } fractions, or null (automatic) without a valid body. */
function normalisePlace(raw) {
  const body = fraction(raw?.body);
  return body ? { body, tip: fraction(raw.tip) } : null;
}

/** In: raw bubble config (untrusted). Out: a clean config, or null when the sprite has no bubble.
 * Why: one normaliser for scene loads, setters and the exporter; invalid optional look values
 *   are dropped (default) and defaults are omitted (see the file header). */
export function normaliseBubble(raw) {
  if (!raw || typeof raw !== "object") return null;
  if (!ids(BUBBLE_SHAPES).includes(raw.shape)) return null;
  const lines = (Array.isArray(raw.lines) ? raw.lines : [])
    .map((line) => String(line ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_LINE_LENGTH))
    .filter(Boolean)
    .slice(0, MAX_LINES);
  const seconds = Number(raw.seconds);
  return {
    lines,
    shape: raw.shape,
    theme: ids(BUBBLE_THEMES).includes(raw.theme) ? raw.theme : "comic",
    order: raw.order === "random" ? "random" : "cycle",
    size: ids(BUBBLE_SIZES).includes(raw.size) ? raw.size : "m",
    seconds: Number.isFinite(seconds) && seconds > 0 ? Math.min(30, seconds) : 0,
    place: normalisePlace(raw.place),
    bone: typeof raw.bone === "string" ? raw.bone.slice(0, 120) : "",
    ...optionalFields(raw),
  };
}

/** In: raw bubble config. Out: its valid non-default look and flag fields only.
 * Why: optional additive fields stay absent at their defaults (like sprite `rotation`). */
function optionalFields(raw) {
  const out = {};
  const colour = bubbleColour(raw.colour);
  const opacity = bubbleOpacity(raw.opacity);
  const scale = bubbleScale(raw.scale);
  if (colour) out.colour = colour;
  if (opacity !== null && opacity !== 1) out.opacity = opacity;
  if (scale !== null && scale !== 1) out.scale = scale;
  if (raw.hidden === true) out.hidden = true;
  if (raw.locked === true) out.locked = true;
  return out;
}

/** In: raw replacing config, previous normalised config (or null).
 * Out: a copy of raw with each BUBBLE_KEPT_FIELDS key it leaves out taken from previous;
 *   raw itself when it is not an object or there is no previous config.
 * Why: content editors (the configurer) send configs without look and eye/lock; those survive. */
export function withKeptBubbleFields(raw, previous) {
  if (!raw || typeof raw !== "object" || !previous) return raw;
  const out = { ...raw };
  for (const key of BUBBLE_KEPT_FIELDS) if (!(key in raw) && key in previous) out[key] = previous[key];
  return out;
}

/** In: serialized sprites. Out: font files (and their licences) their bubbles with lines need.
 * Why: packages ship only the typefaces of themes in use. */
export function bubbleFontFiles(sprites) {
  const files = new Map();
  for (const sprite of sprites || []) {
    const bubble = normaliseBubble(sprite?.bubble);
    if (!bubble || !bubble.lines.length) continue;
    for (const font of BUBBLE_FONTS[bubble.theme]) files.set(font.file, font);
  }
  return [...files.values()];
}
