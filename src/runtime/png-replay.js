/**
 * png-replay.js: browser-only bridge from decoded PNGs to edited textures.
 *
 * INDEX
 *   isPngAsset         recognise a logical PNG URL before asset resolution
 *   canReplay          bound intermediate allocations and cumulative replay work
 *   resizeSmooth       the browser's high-quality canvas resize (applyEdits hook)
 *   replayPngEdits     read pixels and build an edited canvas for WebGL upload (async)
 */
import { applyEdits, RESIZE_METHODS } from "../pixel-editing/edit-list.js";

// Replay runs on the main thread, and flood fill needs scratch space on top of
// RGBA buffers.
const MAX_SIDE = 4096;
const MAX_PIXELS = 4 * 1024 * 1024;
const MAX_WORK = 24 * 1024 * 1024;
const OP_PASSES = { adjust: 3, colourKey: 3, fill: 4 };
// Use rounded-up allowances for the source upload and the filtered output
// readback. Upscaling is the expensive case; see SUMMARY.md for measurements.
const SMOOTH_PASSES_IN = 2;
const SMOOTH_PASSES_OUT = 8;

/** In: logical asset path or URL (before conversion to a local blob URL).
 * Out: whether the path, excluding query and fragment, has a PNG suffix.
 * Why: a different media format must not gain edits from its query string or blob MIME type. */
export function isPngAsset(url) {
  return typeof url === "string" && /^[^?#]*\.png(?:[?#]|$)/i.test(url);
}

/** In: decoded dimensions, normalised ops, and the GL texture-side limit.
 * Out: true if at least one op can run within the browser replay budget.
 * Why: even a small final texture may require a huge intermediate or many costly
 *   passes; a smooth resize costs ~3-8 nearest resizes, so it has its own weight. */
function canReplay(w, h, ops, maxTextureSize) {
  if (w < 1 || h < 1 || w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_PIXELS) return false;
  let work = w * h; // readback
  let hasOperation = false;
  for (const op of ops) {
    const inputPixels = w * h;
    switch (op.op) {
      case "resize":
        // The pixel core skips unknown methods; they stay in the saved list.
        if (!RESIZE_METHODS.includes(op.method)) continue;
        w = op.w;
        h = op.h;
        break;
      case "crop": {
        // Track the clamped footprint; a crop with no overlap is skipped by the core.
        const cw = Math.min(w, op.x + op.w) - Math.max(0, op.x);
        const ch = Math.min(h, op.y + op.h) - Math.max(0, op.y);
        if (cw <= 0 || ch <= 0) continue;
        w = cw;
        h = ch;
        break;
      }
      case "rotate":
        if (op.quarterTurns % 2) [w, h] = [h, w];
        break;
      case "fill":
        if (op.x < 0 || op.y < 0 || op.x >= w || op.y >= h) continue;
        break;
      case "flip":
      case "adjust":
      case "colourKey":
        break;
      default:
        return false;
    }
    const pixels = w * h;
    if (w > MAX_SIDE || h > MAX_SIDE || pixels > MAX_PIXELS) return false;
    work += op.op === "resize" && op.method === "smooth"
      ? inputPixels * SMOOTH_PASSES_IN + pixels * SMOOTH_PASSES_OUT
      : Math.max(inputPixels, pixels) * (OP_PASSES[op.op] ?? 1);
    if (work > MAX_WORK) return false;
    hasOperation = true;
  }
  return hasOperation && w <= maxTextureSize && h <= maxTextureSize && work + w * h <= MAX_WORK;
}

/** In: image { width, height, data } straight-alpha RGBA; target size w x h.
 * Out: Promise of a new w x h ImageData, straight alpha.
 * Why: the edit core's "smooth" resize hook. putImageData premultiplies, so the
 *   filter never pulls colour from under transparent pixels (createImageBitmap on
 *   ImageData filters straight alpha in Chromium: dark fringes). willReadFrequently
 *   requests CPU-backed canvases because both source upload and output readback run on the CPU.
 * Side effects / errors: two temporary canvases, emptied before returning; throws
 *   if either 2D context is unavailable or lost (replay keeps the original). */
export async function resizeSmooth(image, w, h) {
  const source = document.createElement("canvas");
  const target = document.createElement("canvas");
  try {
    source.width = image.width;
    source.height = image.height;
    target.width = w;
    target.height = h;
    const from = source.getContext("2d", { willReadFrequently: true });
    const to = target.getContext("2d", { willReadFrequently: true });
    if (!from || !to) throw new Error("2d-context-unavailable");
    const data = image.data instanceof Uint8ClampedArray ? image.data
      : new Uint8ClampedArray(image.data.buffer, image.data.byteOffset, image.data.length);
    from.putImageData(new ImageData(data, image.width, image.height), 0, 0);
    to.imageSmoothingEnabled = true;
    to.imageSmoothingQuality = "high";
    to.drawImage(source, 0, 0, w, h);
    const resized = to.getImageData(0, 0, w, h);
    if (from.isContextLost?.() || to.isContextLost?.()) throw new Error("2d-context-lost");
    return resized;
  } finally {
    source.width = 0;
    target.width = 0;
  }
}

/** In: decoded original image, normalised edits, stage GL, optional { strictLatest }.
 * Out: Promise of an edited canvas sized for the result, or of null to keep the
 *   current pixels (never rejects); strictLatest rejects a skipped last op.
 * Why: replay once from straight-alpha pixels without replacing the asset or breaking
 *   a load; async because applyEdits awaits the smooth-resize hook.
 * Side effects: allocates and reads a temporary canvas only for a runnable list. */
export async function replayPngEdits(source, edits, gl, { strictLatest = false } = {}) {
  const { naturalWidth: w, naturalHeight: h } = source;
  let canvas;
  let keepCanvas = false;
  try {
    const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    if (!canReplay(w, h, edits.ops, maxTextureSize)) return null;
    canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(source, 0, 0, w, h);
    const input = ctx.getImageData(0, 0, w, h);
    if (strictLatest && ctx.isContextLost?.()) return null;
    // Drop the readback surface while the core allocates its own buffers.
    canvas.width = 0;
    const { image, skipped } = await applyEdits(input, edits, { resizeSmooth });
    if (skipped.length === edits.ops.length) return null;
    if (strictLatest && skipped.at(-1)?.index === edits.ops.length - 1) return null;
    if (image.width > Math.min(MAX_SIDE, maxTextureSize)
      || image.height > Math.min(MAX_SIDE, maxTextureSize)
      || image.width * image.height > MAX_PIXELS) return null;
    // Set height while width is zero to avoid a transient mixed-size surface.
    canvas.height = image.height;
    canvas.width = image.width;
    ctx.putImageData(new ImageData(image.data, image.width, image.height), 0, 0);
    if (ctx.isContextLost?.()) return null;
    keepCanvas = true;
    return canvas;
  } catch {
    // Tainted or unavailable canvas: preserve the normal image load path.
    return null;
  } finally {
    if (canvas && !keepCanvas) canvas.width = 0;
  }
}
