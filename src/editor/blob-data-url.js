/**
 * blob-data-url.js: read a Blob as a data: URL.
 *
 * INDEX
 *   blobToDataUrl   promise of a Blob's bytes as a data: URL string
 */

/** In: blob, an image/video/other Blob.
 * Out: promise of the blob as a data: URL string; rejects if it cannot be read.
 * Why: export payloads and scene files carry background bytes as base64
 *   (./export-controls/ and ./scenes/, the latter through main.js). */
export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ""));
    r.onerror = () => reject(r.error || new Error("cannot read blob"));
    r.readAsDataURL(blob);
  });
}
