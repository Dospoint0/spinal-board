/**
 * colour-ops.js: edit-list ops that change pixel colours in place (same size).
 *
 * INDEX
 *   adjustColours  brightness / contrast, then hue / saturation (glfx.js maths)
 *   colourKey      make pixels near one colour transparent, with a soft edge
 *   _toneTable     internal: 256-entry brightness + contrast lookup table
 *   _hueSatMatrix  internal: 3x3 matrix for hue rotation then saturation
 *
 * NOTES
 *   Every function takes (image, op) with a normalised op from edit-list.js and
 *   returns a new image; the input is never changed. Alpha is never premultiplied.
 *   adjust uses the formulas of glfx.js brightnessContrast + hueSaturation (all
 *   four values -1..1, 0 = unchanged) so a later GPU live preview matches the
 *   saved result up to rounding.
 */

import { copyImage } from "./image-buffer.js";

const MAX_RGB_DISTANCE = 255 * Math.sqrt(3);

/** In: image; op { brightness, contrast, saturation, hue }, each -1..1, 0 = unchanged.
 * Out: new image with RGB adjusted; alpha unchanged.
 * Why: one op for the four common sliders; brightness/contrast are per channel
 *   (a lookup table), hue/saturation are linear (one 3x3 matrix), so a pixel costs
 *   three lookups and at most nine multiplies. Uint8ClampedArray does the clamping. */
export function adjustColours(image, op) {
  const out = copyImage(image);
  const d = out.data, n = d.length;
  const tone = _toneTable(op.brightness, op.contrast);
  if (op.hue === 0 && op.saturation === 0) {
    for (let i = 0; i < n; i += 4) {
      d[i] = tone[d[i]]; d[i + 1] = tone[d[i + 1]]; d[i + 2] = tone[d[i + 2]];
    }
    return out;
  }
  const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = _hueSatMatrix(op.hue, op.saturation);
  for (let i = 0; i < n; i += 4) {
    const r = tone[d[i]], g = tone[d[i + 1]], b = tone[d[i + 2]];
    d[i] = m0 * r + m1 * g + m2 * b;
    d[i + 1] = m3 * r + m4 * g + m5 * b;
    d[i + 2] = m6 * r + m7 * g + m8 * b;
  }
  return out;
}

/** In: image; op { r, g, b } key colour 0..255, tolerance and softness 0..1 as
 *   fractions of the largest RGB distance (black to white).
 * Out: new image: pixels within `tolerance` of the key get alpha 0; pixels up to
 *   `softness` further keep alpha * (distance - tolerance) / softness; RGB unchanged.
 * Why: background removal for flat-colour backdrops; the soft band avoids hard,
 *   jagged edges. Compares squared distances so most pixels need no square root. */
export function colourKey(image, op) {
  const out = copyImage(image);
  const d = out.data, n = d.length;
  const t = op.tolerance * MAX_RGB_DISTANCE, s = op.softness * MAX_RGB_DISTANCE;
  const t2 = t * t, e2 = (t + s) * (t + s);
  const { r: kr, g: kg, b: kb } = op;
  for (let i = 0; i < n; i += 4) {
    const a = d[i + 3];
    if (a === 0) continue;
    const dr = d[i] - kr, dg = d[i + 1] - kg, db = d[i + 2] - kb;
    const dist2 = dr * dr + dg * dg + db * db;
    if (dist2 <= t2) d[i + 3] = 0;
    else if (dist2 < e2) d[i + 3] = (a * (Math.sqrt(dist2) - t)) / s;
  }
  return out;
}

/** In: brightness, contrast: -1..1.
 * Out: Uint8ClampedArray(256) mapping an input channel byte to its adjusted byte.
 * Why: glfx brightnessContrast: c += brightness, then contrast stretches about 0.5
 *   (divides by 1 - contrast when positive); the GPU writes 8-bit output between
 *   its two filters, so rounding here keeps CPU and preview in step. */
function _toneTable(brightness, contrast) {
  const table = new Uint8ClampedArray(256);
  const stretch = contrast > 0 ? 1 / Math.max(1 - contrast, 1 / 1024) : 1 + contrast;
  for (let v = 0; v < 256; v++) {
    const c = v / 255 + brightness;
    table[v] = ((c - 0.5) * stretch + 0.5) * 255;
  }
  return table;
}

/** In: hue: -1..1 (times 180 degrees), saturation: -1..1.
 * Out: row-major 3x3 matrix [r', g', b'] = M x [r, g, b] (works on 0..255 values).
 * Why: glfx hueSaturation rotates colours about the grey axis, then moves each
 *   channel toward (saturation < 0) or away from the pixel's average. Both steps are
 *   linear and keep greys grey, so they fold into M = (1 - k) * H + k / 3. */
function _hueSatMatrix(hue, saturation) {
  const angle = hue * Math.PI, sn = Math.sin(angle), cs = Math.cos(angle);
  const w0 = (2 * cs + 1) / 3;
  const w1 = (-Math.sqrt(3) * sn - cs + 1) / 3;
  const w2 = (Math.sqrt(3) * sn - cs + 1) / 3;
  const k = saturation > 0 ? 1 - 1 / (1.001 - saturation) : -saturation;
  const H = [w0, w1, w2, w2, w0, w1, w1, w2, w0];
  return H.map((v) => (1 - k) * v + k / 3);
}
