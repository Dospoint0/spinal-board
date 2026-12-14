# src/pixel-editing/
Responsible for: validating a replayable image edit list and applying it to RGBA pixels.
Not responsible for: UI, pointer input, image decoding, scene storage, asset writes or hitbox shapes (`src/drawing/`).
How it works: `normaliseEdits` keeps valid operations in order. `applyEdits` (async) replays them against a source buffer and resolves to a new image plus any operations it could not apply. Smooth resize methods run through pica; everything else is plain JS here. The runtime calls both for saved PNG sprites; no editor controls yet.

## Public interface (other modules may call only these)
- `edit-list.js`: `normaliseEdits(raw) -> { v: 1, ops }`; `applyEdits(image, edits) -> Promise<{ image, skipped }>` (rejects with TypeError for a malformed image); `RESIZE_METHODS` (methods `applyEdits` runs: `nearest`, `lanczos3`, `lanczos2`, `hamming`, `box`).
- `image` is `{ width, height, data }` with straight-alpha RGBA bytes; `ImageData` works as input. `skipped` entries carry `index`, `op`, and `reason`.

## Files
| File | Holds |
|---|---|
| `edit-list.js` | Versioned format, validation, size limits and replay dispatch |
| `image-buffer.js` | Buffer validation, allocation, pixel views and packing |
| `geometry-ops.js` | Crop, flip, quarter-turn rotate, nearest-neighbour resize |
| `smooth-resize.js` | Filtered resize (lanczos3/lanczos2/hamming/box) through pica |
| `colour-ops.js` | Brightness, contrast, saturation, hue and colour-key operations |
| `fill-op.js` | Four-connected flood fill |

## Depends on
No other `src/` module.

## Libraries used
- pica 10 (`smooth-resize.js` only, imported as `pica/pica_main`, the build without the unused inline worker): `resizeBuffer` with `features: ["js"]`, so Node, the editor and exported wallpapers run the same integer maths and give identical bytes. No workers (resizeBuffer never uses them; the probe worker is a blob URL), no WASM (same bytes, but keeps its memory for the page's lifetime and needs `wasm-unsafe-eval` under a strict CSP), no `cib` (browser-dependent). Adds ~63 KB (unminified) to each bundle.
- Cropper.js, jSquash, glfx.js and gl-chromakey are approved for later UI/browser paths, not installed.

## Performance-critical
- Replay works on whole image buffers; keep it off pointer-move hot paths unless preview performance has been measured.
- Local Node check at 2048×2048: median of five runs per operation was ~2–28 ms, depending on the operation and input.
- Smooth resize, same check (Node 26, `applyEdits` with one op, median of five), ms for 2048²→1024² / 1024²→2048² / 2048²→2048²: box 47 / 93 / 135, hamming 66 / 110 / 128, lanczos2 114 / 149 / 141, lanczos3 146 / 179 / 141 (nearest: 2 / 4). The cost is per pixel of pica's horizontal buffer (new width × old height) and of the result, plus per filter tap (downscaling widens the filter). It runs as one blocking call on the calling thread.

## Gotchas
- Crop coordinates and fill seeds refer to the result of the preceding operation, not the original image.
- Unsupported resize methods are kept in the list but reported as skipped. Names are case-sensitive (`Lanczos3` is skipped).
- Straight alpha in, straight alpha out: pica premultiplies internally whenever any source alpha is below 255, so colour under transparent pixels never bleeds in (no dark halos, and hidden RGB does not change the result). Lanczos ringing at hard alpha edges can brighten the outermost opaque pixels slightly, because pica clamps alpha before dividing.
- Smooth resize allocates a 16-bit buffer of new width × old height pixels (8 bytes each) on top of input and output.

## Tests
`tests/e2e/pixel-editing.spec.js` (Node-side, run with the Playwright suite).
