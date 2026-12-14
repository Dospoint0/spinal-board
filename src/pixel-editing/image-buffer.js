/**
 * image-buffer.js: the plain RGBA image shape every pixel-editing op reads and writes.
 *
 * INDEX
 *   isImage      whether a value has the { width, height, data } RGBA shape
 *   createImage  blank, fully transparent image of a given size
 *   copyImage    deep copy of an image (new data buffer)
 *   pixels32     Uint32Array view with one element per pixel
 *   packColour   one RGBA colour as a pixels32 element value
 *
 * NOTES
 *   image = { width, height, data } with data a Uint8ClampedArray (Uint8Array is
 *   also read) of width * height * 4 bytes: RGBA, straight (not premultiplied)
 *   alpha, rows top to bottom. This is the browser ImageData shape, so ImageData
 *   can be passed in directly. Ops always return a Uint8ClampedArray.
 *   Uint32 views use the platform byte order; ops only copy or compare whole
 *   pixels through them, or write colours built by packColour, so the byte order
 *   never leaks into results.
 */

const _packBytes = new Uint8ClampedArray(4);
const _packWord = new Uint32Array(_packBytes.buffer);

/** In: value: anything.
 * Out: true when it has positive integer width/height and a byte array of exactly
 *   width * height * 4 elements.
 * Why: applyEdits checks its input once so the ops can trust sizes and skip checks. */
export function isImage(value) {
  if (!value || typeof value !== "object") return false;
  const { width, height, data } = value;
  return Number.isInteger(width) && width > 0 && Number.isInteger(height) && height > 0
    && (data instanceof Uint8ClampedArray || data instanceof Uint8Array)
    && data.length === width * height * 4;
}

/** In: width, height: positive integers.
 * Out: new image with all pixels transparent black (0, 0, 0, 0).
 * Why: geometry ops write every output pixel, so a zeroed buffer is all they need. */
export function createImage(width, height) {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

/** In: image (see NOTES).
 * Out: new image with the same size and a copied Uint8ClampedArray.
 * Why: colour ops and fill change some pixels in place on a copy; inputs must
 *   never be mutated (callers keep the original for undo and re-replay). */
export function copyImage(image) {
  return { width: image.width, height: image.height, data: new Uint8ClampedArray(image.data) };
}

/** In: image (see NOTES).
 * Out: Uint32Array of width * height elements over the image's bytes; when the
 *   bytes are not 4-byte aligned (a subarray), a view over an aligned copy instead.
 * Why: moving or comparing one 32-bit word per pixel is several times faster than
 *   four byte moves. Writes go through the view only for images an op created. */
export function pixels32(image) {
  const { data } = image;
  const n = image.width * image.height;
  if (data.byteOffset % 4 === 0) return new Uint32Array(data.buffer, data.byteOffset, n);
  return new Uint32Array(data.slice().buffer, 0, n);
}

/** In: r, g, b, a: numbers, clamped and rounded to 0..255.
 * Out: the Uint32 value a pixels32 view holds for that colour on this platform.
 * Why: lets fill write and compare whole pixels without assuming byte order. */
export function packColour(r, g, b, a) {
  _packBytes[0] = r; _packBytes[1] = g; _packBytes[2] = b; _packBytes[3] = a;
  return _packWord[0];
}
