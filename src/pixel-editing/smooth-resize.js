/**
 * smooth-resize.js: filtered (smooth) resize of an RGBA image through pica.
 *
 * INDEX
 *   SMOOTH_RESIZE_METHODS  resize methods this file runs, in a fixed order
 *   resizeSmooth           filtered rescale to an exact size (async)
 *   _resizer               internal: the one shared pica instance, made on first use
 *
 * NOTES
 *   Method names are pica filter names: box (window 0.5 px), hamming (1 px),
 *   lanczos2 (2 px), lanczos3 (3 px). Larger windows look sharper but cost more
 *   and can ring (overshoot) next to hard edges.
 *   Straight alpha: pica's resizeBuffer premultiplies colour by alpha before the
 *   filter and divides it back afterwards whenever any source alpha is below 255,
 *   so colour hidden under fully transparent pixels never bleeds into edges (no
 *   dark halos). Ringing at hard alpha edges can brighten the outermost opaque
 *   pixels a little, because pica clamps alpha before dividing.
 *   Features: only "js". resizeBuffer never uses workers or tiles, so "ww" would
 *   only start an unused blob-URL worker; "wasm" gives the same bytes but keeps
 *   a WebAssembly memory sized for the largest image for the page's lifetime and
 *   needs 'wasm-unsafe-eval' under a strict CSP; "cib" depends on the browser.
 *   Plain JS runs the same integer maths in Node, the editor and exported
 *   wallpapers, so a list replays to identical bytes everywhere.
 */

import Pica from "pica/pica_main"; // a factory function, not a class; main-thread build without the unused inline worker

export const SMOOTH_RESIZE_METHODS = Object.freeze(["lanczos3", "lanczos2", "hamming", "box"]);

let _pica = null;

/** In: image (see image-buffer.js); op { w, h, method } with method in
 *   SMOOTH_RESIZE_METHODS (checked by the caller).
 * Out: Promise of a new w x h image, straight alpha, Uint8ClampedArray data.
 * Why: photos and painted sprites need filtered scaling; nearest-neighbour is
 *   only right for pixel art. The input is never changed.
 * Side effects / errors: creates the shared pica instance on first call; rejects
 *   if pica fails (applyEdits lets that reach its caller). */
export async function resizeSmooth(image, op) {
  const out = await _resizer().resizeBuffer({
    src: image.data,
    width: image.width,
    height: image.height,
    toWidth: op.w,
    toHeight: op.h,
    filter: op.method,
  });
  return { width: op.w, height: op.h, data: new Uint8ClampedArray(out.buffer, out.byteOffset, out.length) };
}

/** In: nothing.
 * Out: the pica instance every smooth resize shares.
 * Why: pica probes the platform once per instance; one instance, created lazily,
 *   keeps importing this module free of work. */
function _resizer() {
  _pica ??= Pica({ features: ["js"] });
  return _pica;
}
