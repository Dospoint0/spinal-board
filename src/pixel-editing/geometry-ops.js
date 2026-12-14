/**
 * geometry-ops.js: edit-list ops that move pixels without changing colours.
 *
 * INDEX
 *   cropImage      keep one rectangle, clamped to the image; null when empty
 *   flipImage      mirror left-right ("h") or top-bottom ("v")
 *   rotateImage    rotate by 1, 2 or 3 quarter turns clockwise
 *   resizeNearest  nearest-neighbour rescale to an exact size
 *
 * NOTES
 *   Every function takes (image, op) with a normalised op from edit-list.js and
 *   returns a new image (see image-buffer.js); the input is never changed.
 *   Coordinates are image pixels, x right, y down; "clockwise" is as seen on screen.
 */

import { createImage, pixels32 } from "./image-buffer.js";

/** In: image; op { x, y, w, h } integers in this image's pixels (may overhang).
 * Out: new image of the rectangle's overlap with the image, or null when they
 *   do not overlap.
 * Why: a crop saved against an older, larger source must still do the sensible
 *   thing; the caller reports null as a skipped op instead of making a 0x0 image. */
export function cropImage(image, op) {
  const x0 = Math.max(0, op.x), y0 = Math.max(0, op.y);
  const x1 = Math.min(image.width, op.x + op.w), y1 = Math.min(image.height, op.y + op.h);
  if (x1 <= x0 || y1 <= y0) return null;
  const out = createImage(x1 - x0, y1 - y0);
  const rowBytes = (x1 - x0) * 4, src = image.data, dst = out.data;
  for (let y = y0; y < y1; y++) {
    const s = (y * image.width + x0) * 4;
    dst.set(src.subarray(s, s + rowBytes), (y - y0) * rowBytes);
  }
  return out;
}

/** In: image; op { axis: "h" | "v" } ("h" swaps left and right, "v" top and bottom).
 * Out: new mirrored image of the same size.
 * Why: sprites often need facing the other way; flips are lossless, so flipping
 *   twice gives back the exact input. */
export function flipImage(image, op) {
  const { width: w, height: h } = image;
  const out = createImage(w, h);
  if (op.axis === "v") {
    const rowBytes = w * 4, src = image.data, dst = out.data;
    for (let y = 0; y < h; y++) {
      const s = y * rowBytes;
      dst.set(src.subarray(s, s + rowBytes), (h - 1 - y) * rowBytes);
    }
    return out;
  }
  const src = pixels32(image), dst = pixels32(out);
  for (let row = 0; row < w * h; row += w) {
    for (let x = 0, end = row + w - 1; x < w; x++) dst[end - x] = src[row + x];
  }
  return out;
}

/** In: image; op { quarterTurns: 1 | 2 | 3 } (clockwise).
 * Out: new rotated image; 1 and 3 swap width and height.
 * Why: lossless right-angle rotation for sprite sheets; 64-pixel tiles keep the
 *   transposing reads and writes cache-friendly on large images. */
export function rotateImage(image, op) {
  const { width: w, height: h } = image;
  const q = op.quarterTurns;
  const out = q === 2 ? createImage(w, h) : createImage(h, w);
  const src = pixels32(image), dst = pixels32(out);
  const n = w * h;
  if (q === 2) {
    for (let i = 0; i < n; i++) dst[n - 1 - i] = src[i];
    return out;
  }
  const T = 64;
  for (let ty = 0; ty < h; ty += T) {
    const yEnd = Math.min(ty + T, h);
    for (let tx = 0; tx < w; tx += T) {
      const xEnd = Math.min(tx + T, w);
      for (let y = ty; y < yEnd; y++) {
        const row = y * w;
        if (q === 1) {
          // (x, y) -> (h - 1 - y, x) in a w' = h wide image
          for (let x = tx, d = tx * h + (h - 1 - y); x < xEnd; x++, d += h) dst[d] = src[row + x];
        } else {
          // (x, y) -> (y, w - 1 - x)
          for (let x = tx, d = (w - 1 - tx) * h + y; x < xEnd; x++, d -= h) dst[d] = src[row + x];
        }
      }
    }
  }
  return out;
}

/** In: image; op { w, h } positive integers (method is checked by the caller).
 * Out: new w x h image; each output pixel takes the source pixel under its centre.
 * Why: pixel art must scale without blending; integer factors repeat each pixel
 *   exactly. Integer maths avoids float drift; repeated source rows are copied whole. */
export function resizeNearest(image, op) {
  const { width: sw, height: sh } = image;
  const { w, h } = op;
  const out = createImage(w, h);
  const src = pixels32(image), dst = pixels32(out);
  const xs = new Int32Array(w);
  for (let x = 0; x < w; x++) xs[x] = Math.floor(((2 * x + 1) * sw) / (2 * w));
  let prevSy = -1;
  for (let y = 0; y < h; y++) {
    const sy = Math.floor(((2 * y + 1) * sh) / (2 * h));
    const d = y * w;
    if (sy === prevSy) {
      dst.copyWithin(d, d - w, d);
    } else {
      const s = sy * sw;
      for (let x = 0; x < w; x++) dst[d + x] = src[s + xs[x]];
      prevSy = sy;
    }
  }
  return out;
}
