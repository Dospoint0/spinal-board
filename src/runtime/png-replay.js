/**
 * png-replay.js: browser-only bridge from decoded PNGs to edited textures.
 *
 * INDEX
 *   isPngAsset         recognise a logical PNG URL before asset resolution
 *   canReplay          bound intermediate allocations and cumulative replay work
 *   smoothResizeWork   weighted work of one smooth (pica) resize
 *   replayPngEdits     read pixels and build an edited canvas for WebGL upload (async)
 */
import { applyEdits, RESIZE_METHODS } from "../pixel-editing/edit-list.js";

// Replay runs on the main thread (pica's resizeBuffer is one blocking call), and
// flood fill needs scratch space on top of RGBA buffers.
const MAX_SIDE = 4096;
const MAX_PIXELS = 4 * 1024 * 1024;
const MAX_WORK = 24 * 1024 * 1024;
const OP_PASSES = { adjust: 3, colourKey: 3, fill: 4 };
// Smooth resize, measured in Node at 2048x2048 against adjust (3 passes): about
// 4-6 passes per pixel of its two buffers plus ~1.7 per filter tap; rounded up.
const SMOOTH_PASSES_PER_PIXEL = 6;
const SMOOTH_PASSES_PER_TAP = 2;
const FILTER_WINDOW = { box: 0.5, hamming: 1, lanczos2: 2, lanczos3: 3 };
const WIDEST_WINDOW = 3;

/** In: logical asset path or URL (before conversion to a local blob URL).
 * Out: whether the path, excluding query and fragment, has a PNG suffix.
 * Why: a different media format must not gain edits from its query string or blob MIME type. */
export function isPngAsset(url) {
  return typeof url === "string" && /^[^?#]*\.png(?:[?#]|$)/i.test(url);
}

/** In: decoded dimensions, normalised ops, and the GL texture-side limit.
 * Out: true if at least one op can run within the browser replay budget.
 * Why: even a small final texture may require a huge intermediate or many costly passes. */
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
        if (op.method !== "nearest") {
          // pica's horizontal pass allocates a 16-bit buffer of op.w x h pixels.
          if (op.w * h > MAX_PIXELS) return false;
          work += smoothResizeWork(w, h, op);
        }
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
    work += Math.max(inputPixels, pixels) * (OP_PASSES[op.op] ?? 1);
    if (work > MAX_WORK) return false;
    hasOperation = true;
  }
  return hasOperation && w <= maxTextureSize && h <= maxTextureSize && work + w * h <= MAX_WORK;
}

/** In: current size w x h and a normalised smooth resize op { w, h, method }.
 * Out: weighted pixel visits for pica's two passes (horizontal: op.w x h,
 *   vertical: op.w x op.h); a downscale widens each filter by the scale factor.
 * Why: a smooth resize costs tens of nearest copies per pixel; without its own
 *   weight a large one would block page load far beyond the budget. */
function smoothResizeWork(w, h, op) {
  const win = FILTER_WINDOW[op.method] ?? WIDEST_WINDOW;
  const taps = (from, to) => 2 * win * Math.max(1, from / to);
  const perPixel = (from, to) => SMOOTH_PASSES_PER_PIXEL + SMOOTH_PASSES_PER_TAP * taps(from, to);
  return op.w * h * perPixel(w, op.w) + op.w * op.h * perPixel(h, op.h);
}

/** In: decoded original image, normalised edit list and the stage GL context.
 * Out: Promise of an edited canvas sized for the result, or of null to keep the
 *   original image (never rejects).
 * Why: replay once from straight-alpha pixels without replacing the asset or breaking
 *   a load; async because smooth resize runs through pica.
 * Side effects: allocates and reads a temporary canvas only for a runnable list. */
export async function replayPngEdits(source, edits, gl) {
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
    // Drop the readback surface while the core allocates its own buffers.
    canvas.width = 0;
    const { image, skipped } = await applyEdits(input, edits);
    if (skipped.length === edits.ops.length) return null;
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
