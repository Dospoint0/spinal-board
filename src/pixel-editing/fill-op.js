/**
 * fill-op.js: the fill-bucket edit-list op (scanline flood fill).
 *
 * INDEX
 *   floodFill  paint the 4-connected region around a seed pixel one colour
 *
 * NOTES
 *   Takes (image, op) with a normalised op from edit-list.js and returns a new
 *   image; the input is never changed. Matching always compares against the
 *   input's colours, so the fill colour itself never extends the region.
 */

import { copyImage, packColour, pixels32 } from "./image-buffer.js";

/** In: image; op { x, y } seed pixel, { r, g, b, a } fill colour 0..255,
 *   tolerance 0..1 (largest allowed per-channel RGBA difference / 255; 0 = exact).
 * Out: new image with the region replaced (not blended), or null when the seed is
 *   outside the image.
 * Why: pixel-art fill bucket. Scanline spans with a visited map keep it linear in
 *   the region size and stack-safe; 4-connectivity so fills do not leak through
 *   diagonal gaps in one-pixel outlines. */
export function floodFill(image, op) {
  const { width: w, height: h } = image;
  if (op.x < 0 || op.y < 0 || op.x >= w || op.y >= h) return null;
  const out = copyImage(image);
  const src = pixels32(image), dst = pixels32(out), bytes = image.data;
  const colour = packColour(op.r, op.g, op.b, op.a);
  const seedIndex = op.y * w + op.x, seed = src[seedIndex];
  const limit = Math.round(op.tolerance * 255);
  const s0 = bytes[seedIndex * 4], s1 = bytes[seedIndex * 4 + 1];
  const s2 = bytes[seedIndex * 4 + 2], s3 = bytes[seedIndex * 4 + 3];
  const matches = limit === 0
    ? (p) => src[p] === seed
    : (p) => {
      const i = p * 4;
      return Math.abs(bytes[i] - s0) <= limit && Math.abs(bytes[i + 1] - s1) <= limit
        && Math.abs(bytes[i + 2] - s2) <= limit && Math.abs(bytes[i + 3] - s3) <= limit;
    };
  const visited = new Uint8Array(w * h);
  const stack = [seedIndex];
  // Push one seed per run of unvisited matching pixels in [from, to] (one row).
  const pushRuns = (from, to) => {
    let inRun = false;
    for (let p = from; p <= to; p++) {
      if (!visited[p] && matches(p)) {
        if (!inRun) { stack.push(p); inRun = true; }
      } else inRun = false;
    }
  };
  while (stack.length) {
    const p = stack.pop();
    if (visited[p]) continue;
    const rowStart = p - (p % w), rowEnd = rowStart + w - 1;
    let l = p, r = p;
    while (l > rowStart && !visited[l - 1] && matches(l - 1)) l--;
    while (r < rowEnd && !visited[r + 1] && matches(r + 1)) r++;
    visited.fill(1, l, r + 1);
    dst.fill(colour, l, r + 1);
    if (rowStart > 0) pushRuns(l - w, r - w);
    if (rowEnd < w * h - 1) pushRuns(l + w, r + w);
  }
  return out;
}
