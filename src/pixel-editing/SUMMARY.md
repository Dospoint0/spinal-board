# src/pixel-editing/
Responsible for: validating a replayable image edit list and applying it to RGBA pixels.
Not responsible for: UI, pointer input, image decoding, scene storage, asset writes or hitbox shapes (`src/drawing/`).
How it works: `normaliseEdits` keeps valid operations in order. `applyEdits` replays them against a source buffer and resolves to a new image plus skipped operations. The module is DOM-free: the browser runtime supplies the smooth resize hook; all other operations run here.

## Public interface (other modules may call only these)
- `normaliseEdits(raw) -> { v: 1, ops }`; `RESIZE_METHODS`: `nearest`, `smooth`; `MAX_SIDE`: schema dimension limit (browser replay is more restrictive).
- `applyEdits(image, edits, { resizeSmooth }?) -> Promise<{ image, skipped }>`; the optional `resizeSmooth(image, w, h)` resolves to a same-format image of exactly `w × h` and must not mutate the input. Bad images reject with `TypeError`.
- `image` is `{ width, height, data }` with straight-alpha RGBA bytes; `ImageData` works as input. Skipped entries carry `index`, `op`, and `reason`; `smooth` without a hook is skipped as `no-resizer`.

## Files
| File | Holds |
|---|---|
| `edit-list.js` | Versioned format, validation, size limits and replay dispatch |
| `image-buffer.js` | Buffer validation, allocation, pixel views and packing |
| `geometry-ops.js` | Crop, flip, quarter-turn rotate, nearest-neighbour resize |
| `colour-ops.js` | Brightness, contrast, saturation, hue and colour-key operations |
| `fill-op.js` | Four-connected flood fill |

## Depends on
No other `src/` module.

## Libraries used
None.

## Performance-critical
- Replay works on whole image buffers; keep it off pointer-move hot paths unless preview performance has been measured. See `../runtime/SUMMARY.md` for browser resize costs.

## Gotchas
- Crop coordinates and fill seeds refer to the result of the preceding operation, not the original image.
- `lanczos3`, `lanczos2`, `hamming` and `box` are read as `smooth`. Other method names are case-sensitive, kept in the list and reported as skipped when unsupported.

## Tests
`tests/e2e/pixel-editing.spec.js` (DOM-free); `tests/e2e/png-resize.spec.js` (browser hook and bundled replay).
