# src/pixel-editing/
Responsible for: validating a replayable image edit list and applying it to RGBA pixels.
Not responsible for: UI, pointer input, image decoding, scene storage, asset writes or hitbox shapes (`src/drawing/`).
How it works: `normaliseEdits` keeps valid operations in order. `applyEdits` replays them against a source buffer and returns a new image plus any operations it could not apply. The runtime calls both for saved PNG sprites; no editor controls yet.

## Public interface (other modules may call only these)
- `edit-list.js`: `normaliseEdits(raw) -> { v: 1, ops }`; `applyEdits(image, edits) -> { image, skipped }`.
- `image` is `{ width, height, data }` with straight-alpha RGBA bytes; `ImageData` works as input. `skipped` entries carry `index`, `op`, and `reason`.

## Files
| File | Holds |
|---|---|
| `edit-list.js` | Versioned format, validation, size limits and replay dispatch |
| `image-buffer.js` | Buffer validation, allocation, pixel views and packing |
| `geometry-ops.js` | Crop, flip, quarter-turn rotate, nearest-neighbour resize |
| `colour-ops.js` | Brightness, contrast, saturation, hue and colour-key operations |
| `fill-op.js` | Four-connected flood fill |

## Depends on
Nothing.

## Libraries used
None. Cropper.js, pica, jSquash, glfx.js and gl-chromakey are approved for later UI/browser paths, not installed here.

## Performance-critical
- Replay works on whole image buffers; keep it off pointer-move hot paths unless preview performance has been measured.
- Local Node check at 2048×2048: median of five runs per operation was ~2–28 ms, depending on the operation and input.

## Gotchas
- Crop coordinates and fill seeds refer to the result of the preceding operation, not the original image.
- Unsupported resize methods are kept in the list but reported as skipped; the core currently runs only nearest-neighbour.

## Tests
`tests/e2e/pixel-editing.spec.js` (Node-side, run with the Playwright suite).
