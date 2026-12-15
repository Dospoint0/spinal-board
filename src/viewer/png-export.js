/** png-export.js: render a PNG preview's applied edit list to a standalone PNG Blob. */
import { applyEdits } from "../pixel-editing/edit-list.js";
import { assetUrl } from "../runtime/asset-source.js";
import { resizeSmooth } from "../runtime/png-replay.js";

/** In: logical source URL and validated edit list.
 * Out: promise of a PNG Blob containing exactly the applied operations.
 * Why: saving to a file bakes the same replay the preview showed without touching scene settings. */
export async function exportEditedPng(url, edits) {
  const response = await fetch(assetUrl(url));
  if (!response.ok) throw new Error(`Cannot read PNG source (HTTP ${response.status})`);
  const bitmap = await createImageBitmap(await response.blob());
  const source = document.createElement("canvas");
  const target = document.createElement("canvas");
  try {
    source.width = bitmap.width;
    source.height = bitmap.height;
    const context = source.getContext("2d", { willReadFrequently: true });
    if (!context) throw new Error("Canvas 2D is unavailable");
    context.drawImage(bitmap, 0, 0);
    const input = context.getImageData(0, 0, bitmap.width, bitmap.height);
    source.width = 0;
    const { image, skipped } = await applyEdits(input, edits, { resizeSmooth });
    if (skipped.length) throw new Error("Some PNG edits cannot be saved by this browser");
    target.width = image.width;
    target.height = image.height;
    const output = target.getContext("2d");
    if (!output) throw new Error("Canvas 2D is unavailable");
    output.putImageData(new ImageData(image.data, image.width, image.height), 0, 0);
    const blob = await new Promise((resolve) => target.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("PNG encoding failed");
    return blob;
  } finally {
    bitmap.close?.();
    source.width = 0;
    target.width = 0;
  }
}
