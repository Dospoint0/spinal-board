/**
 * edit-list.js: the saved image edit list, cleaning it, and replaying it on an image.
 *
 * INDEX
 *   EDIT_LIST_VERSION    format version written by normaliseEdits (1)
 *   MAX_OPS              most ops a list keeps (the first MAX_OPS)
 *   MAX_SIDE             largest crop/resize side, in pixels
 *   MAX_PIXELS           largest resize result (width * height) applyEdits makes
 *   OP_TYPES             the op names, in a fixed order
 *   RESIZE_METHODS       resize methods applyEdits runs (others are skipped)
 *   normaliseEdits       validated, cleaned { v, ops } copy of raw edit-list data
 *   applyEdits           replay a list on an image -> Promise { image, skipped }
 *   _resize              internal: dispatch a resize op to nearest or smooth
 *   _normaliseOp         internal: one cleaned op, or null
 *   _numbers             internal: read numeric fields with defaults; null if junk
 *   _skipReason          internal: why an op cannot run here, or null
 *   _clamp, _byte        internal: clamp a number; clamp + round to 0..255
 *
 * NOTES
 *   Saved form: { v: 1, ops: [op, ...] }, ops run in order, each on the result of
 *   the one before (so crop pixels refer to the image at that step). Ops:
 *     { op: "crop", x, y, w, h }        integers; may overhang (clamped on apply)
 *     { op: "flip", axis }              "h" (left-right) | "v" (top-bottom)
 *     { op: "rotate", quarterTurns }    1 | 2 | 3, clockwise
 *     { op: "resize", w, h, method }    integers 1..MAX_SIDE; method "nearest" by
 *                                       default, or a smooth filter (see
 *                                       smooth-resize.js); other strings are kept
 *                                       for later paths and skipped by applyEdits
 *     { op: "adjust", brightness, contrast, saturation, hue }  each -1..1, 0 = none
 *     { op: "colourKey", r, g, b, tolerance, softness }  0..255; 0..1, 0..1
 *     { op: "fill", x, y, r, g, b, a, tolerance }  integer seed; 0..255; 0..1
 *   Missing optional fields take their neutral default; present but non-numeric
 *   fields drop the op. No-op ops (rotate 0, all-zero adjust) are dropped.
 */

import { isImage, copyImage } from "./image-buffer.js";
import { cropImage, flipImage, rotateImage, resizeNearest } from "./geometry-ops.js";
import { adjustColours, colourKey } from "./colour-ops.js";
import { floodFill } from "./fill-op.js";
import { SMOOTH_RESIZE_METHODS, resizeSmooth } from "./smooth-resize.js";

export const EDIT_LIST_VERSION = 1;
export const MAX_OPS = 256;
export const MAX_SIDE = 16384;
export const MAX_PIXELS = 64 * 1024 * 1024;
export const OP_TYPES = Object.freeze(["crop", "flip", "rotate", "resize", "adjust", "colourKey", "fill"]);
export const RESIZE_METHODS = Object.freeze(["nearest", ...SMOOTH_RESIZE_METHODS]);
const MAX_METHOD_LENGTH = 32;

const APPLY = {
  crop: cropImage,
  flip: flipImage,
  rotate: rotateImage,
  resize: _resize,
  adjust: adjustColours,
  colourKey,
  fill: floodFill,
};

/** In: raw: anything; usually saved { v, ops } data, a bare ops array is read as v1.
 * Out: new { v: EDIT_LIST_VERSION, ops } with only valid, clamped ops in their
 *   original order, at most MAX_OPS; an unknown version gives an empty list.
 * Why: scenes are hand-editable JSON and outlive app versions; everything after
 *   loading (applyEdits, the editor) can then trust the list. Idempotent. */
export function normaliseEdits(raw) {
  let list = [];
  if (Array.isArray(raw)) list = raw;
  else if (raw && typeof raw === "object" && Array.isArray(raw.ops)
    && (raw.v === undefined || raw.v === EDIT_LIST_VERSION)) list = raw.ops;
  const ops = [];
  for (const item of list) {
    if (ops.length >= MAX_OPS) break;
    const op = _normaliseOp(item);
    if (op) ops.push(op);
  }
  return { v: EDIT_LIST_VERSION, ops };
}

/** In: image { width, height, data } RGBA straight alpha (ImageData works);
 *   edits: an edit list in any form normaliseEdits accepts.
 * Out: Promise of { image: new image after every runnable op, skipped: [{ index,
 *   op, reason }] } with index into the normalised ops; reason "unsupported-method"
 *   | "too-large" | "out-of-bounds". The input is never changed; image is a new copy.
 * Why: per-sprite edits are stored as a list and replayed on load; a skipped op
 *   must not stop the rest. Async because smooth resize runs through pica.
 * Side effects / errors: rejects with TypeError when image is not that shape. */
export async function applyEdits(image, edits) {
  if (!isImage(image)) throw new TypeError("applyEdits: image must be { width, height, data } RGBA");
  const { ops } = normaliseEdits(edits);
  const skipped = [];
  let current = image;
  for (const [index, op] of ops.entries()) {
    const reason = _skipReason(op);
    const next = reason ? null : await APPLY[op.op](current, op);
    if (next) current = next;
    else skipped.push({ index, op: op.op, reason: reason || "out-of-bounds" });
  }
  return { image: current === image ? copyImage(image) : current, skipped };
}

/** In: image; normalised resize op whose method is in RESIZE_METHODS.
 * Out: the new image, or a Promise of it for smooth methods.
 * Why: pixel art keeps the exact integer nearest path; every other method is a
 *   filter that pica runs. */
function _resize(image, op) {
  return op.method === "nearest" ? resizeNearest(image, op) : resizeSmooth(image, op);
}

/** In: raw: one op as saved (anything).
 * Out: new op with only its documented fields, clamped, or null when unusable.
 * Why: the per-op rules live in one place, next to the format they define. */
function _normaliseOp(raw) {
  if (!raw || typeof raw !== "object") return null;
  switch (raw.op) {
    case "crop": {
      const f = _numbers(raw, { x: NaN, y: NaN, w: NaN, h: NaN });
      if (!f) return null;
      let x = Math.round(f.x), y = Math.round(f.y), w = Math.round(f.w), h = Math.round(f.h);
      if (w < 0) { x += w; w = -w; }
      if (h < 0) { y += h; h = -h; }
      if (w === 0 || h === 0) return null;
      return { op: "crop", x: _clamp(x, -MAX_SIDE, MAX_SIDE), y: _clamp(y, -MAX_SIDE, MAX_SIDE),
        w: Math.min(w, MAX_SIDE), h: Math.min(h, MAX_SIDE) };
    }
    case "flip":
      return raw.axis === "h" || raw.axis === "v" ? { op: "flip", axis: raw.axis } : null;
    case "rotate": {
      const q = raw.quarterTurns;
      if (!Number.isInteger(q) || q % 4 === 0) return null;
      return { op: "rotate", quarterTurns: ((q % 4) + 4) % 4 };
    }
    case "resize": {
      const f = _numbers(raw, { w: NaN, h: NaN });
      const method = raw.method === undefined ? "nearest" : raw.method;
      if (!f || typeof method !== "string" || !method || method.length > MAX_METHOD_LENGTH) return null;
      const w = Math.round(f.w), h = Math.round(f.h);
      if (w < 1 || h < 1) return null;
      return { op: "resize", w: Math.min(w, MAX_SIDE), h: Math.min(h, MAX_SIDE), method };
    }
    case "adjust": {
      const f = _numbers(raw, { brightness: 0, contrast: 0, saturation: 0, hue: 0 });
      if (!f || (!f.brightness && !f.contrast && !f.saturation && !f.hue)) return null;
      return { op: "adjust", brightness: _clamp(f.brightness, -1, 1), contrast: _clamp(f.contrast, -1, 1),
        saturation: _clamp(f.saturation, -1, 1), hue: _clamp(f.hue, -1, 1) };
    }
    case "colourKey": {
      const f = _numbers(raw, { r: NaN, g: NaN, b: NaN, tolerance: 0, softness: 0 });
      if (!f) return null;
      return { op: "colourKey", r: _byte(f.r), g: _byte(f.g), b: _byte(f.b),
        tolerance: _clamp(f.tolerance, 0, 1), softness: _clamp(f.softness, 0, 1) };
    }
    case "fill": {
      const f = _numbers(raw, { x: NaN, y: NaN, r: NaN, g: NaN, b: NaN, a: 255, tolerance: 0 });
      if (!f) return null;
      return { op: "fill", x: _clamp(Math.floor(f.x), -1, MAX_SIDE), y: _clamp(Math.floor(f.y), -1, MAX_SIDE),
        r: _byte(f.r), g: _byte(f.g), b: _byte(f.b), a: _byte(f.a), tolerance: _clamp(f.tolerance, 0, 1) };
    }
    default:
      return null;
  }
}

/** In: raw op object; defaults { field: value } (NaN = required).
 * Out: { field: finite number } for every default key, or null when a field is
 *   present but not a finite number, or required and missing.
 * Why: one rule for every op: absent means neutral, junk means drop the op. */
function _numbers(raw, defaults) {
  const out = {};
  for (const key of Object.keys(defaults)) {
    const v = raw[key] === undefined ? defaults[key] : raw[key];
    if (typeof v !== "number" || !Number.isFinite(v)) return null;
    out[key] = v;
  }
  return out;
}

/** In: op: normalised op.
 * Out: a skip reason string, or null when the op can run here.
 * Why: unknown methods (e.g. hqx) have no code here yet; a huge resize would
 *   exhaust memory. Both must be reported, not thrown, so replay continues. */
function _skipReason(op) {
  if (op.op !== "resize") return null;
  if (!RESIZE_METHODS.includes(op.method)) return "unsupported-method";
  if (op.w * op.h > MAX_PIXELS) return "too-large";
  return null;
}

/** In: v, lo, hi: numbers. Out: v limited to [lo, hi].
 * Why: params from saved data are clamped rather than rejected. */
function _clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/** In: v: finite number. Out: integer 0..255.
 * Why: colour channels are stored as whole bytes so replays are exact. */
function _byte(v) {
  return _clamp(Math.round(v), 0, 255);
}
