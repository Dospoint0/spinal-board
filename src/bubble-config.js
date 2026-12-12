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

/** Placeholder line offered when a shape is first picked. */
export const BUBBLE_SAMPLE_TEXT = Object.freeze({
  speech: "Hey there!",
  box: "Welcome back.",
  thought: "Hmm…",
  shout: "WHAT?!",
  whisper: "psst… over here",
  sfx: "BAM!",
});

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

const ids = (list) => list.map(([id]) => id);

const fraction = (p) => {
  const u = Number(p?.u);
  const v = Number(p?.v);
  return Number.isFinite(u) && Number.isFinite(v)
    ? { u: Math.min(4, Math.max(-3, u)), v: Math.min(4, Math.max(-3, v)) }
    : null;
};

function normalisePlace(raw) {
  const body = fraction(raw?.body);
  return body ? { body, tip: fraction(raw.tip) } : null;
}

/** A clean bubble config, or null when the sprite has no bubble. */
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
  };
}

/** Font files (and their licences) a list of serialized sprites needs. */
export function bubbleFontFiles(sprites) {
  const files = new Map();
  for (const sprite of sprites || []) {
    const bubble = normaliseBubble(sprite?.bubble);
    if (!bubble || !bubble.lines.length) continue;
    for (const font of BUBBLE_FONTS[bubble.theme]) files.set(font.file, font);
  }
  return [...files.values()];
}
