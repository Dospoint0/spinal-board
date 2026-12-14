# src/runtime/
Responsible for: playing a scene: loading models and media, shared-canvas rendering, click animations, voice audio, speech bubbles and lock/visibility flags of sprites and their parts. Shared by the editor, wallpapers and (later) the viewer.
Not responsible for: editor controls (incl. enforcing locks), library inventory (`src/library/`), guide solving (`src/guides/`) or packaging (`src/export/`).
How it works: `SceneController` (scene.js) owns sprites and layers. Each sprite loads through `SpriteAdapters` into a `SpineModel`, drawn every frame by `StageRenderer`. Still PNG edits replay (async, through `src/pixel-editing/`; smooth resizes use pica) from the decoded source at load, before the previous model is disposed. `runtime-loader` picks the Spine runtime version, `live2d` wraps the user-provided Cubism runtime, and `asset-source` resolves asset URLs.

## Public interface (other modules may call only these)
- `scene.js`: `SceneController`, `MAX_SPRITES`, `CLICK_DEFAULTS`, `defaultClickAnimation`, `defaultVariant`. Option `applyHidden` (default false; editor passes true): only then do hidden sprites/parts stop drawing and hit-testing.
  - scene sprite settings (`addSprite` / `serializeSprite`): optional `imageEdits` is a nonempty normalised `{ v: 1, ops }` list for still `.png` entries only; saves independently of replay success.
  - flags: `setSpriteLocked/setSpriteHidden(spriteId, bool)`, `setPartLocked/setPartHidden(spriteId, partName, bool)`, `spriteParts(sprite) -> string[]`; event `elementFlagsChanged(sprite)`; record fields `locked`, `hidden`, `hiddenParts`, `lockedParts` (part-name arrays)
  - `findSpriteByModel(model) -> sprite|null`, `relayout()`, `playAudioUrl(sprite, url)` (stops the sprite's audio; plays even when muted or at volume 0)
  - z-order by sprite id, bottom→top: `spriteDrawOrder() -> ids`, `setSpriteDrawOrder(ids) -> bool` (unknown ids dropped; unless the rest names every sprite once, no change and false; no persist), `bringSpriteToFront(spriteId)`
  - tests and diagnostics: `renderOnce()`, `canvasPixels() -> {w,h,drawn,total}`, `pixelSignature() -> number`, `bubbleKeys() -> ids`, `bubbleBox(spriteId) -> {x,y,hx,hy,tip}|null`
  - load status: event `status(sprite, status)`, field `sprite.status` (null until the first). `status = { code, ...data }`: `loading {kind}`, `parsingSkeleton {version, runtime}`, `preparing {kind}`, `loaded {kind, url}` (gif adds `frames`; spine has `name`, `animations` instead of url), `error {errorCode, ...data}`, `variantMissing {variant, characterId}`. Kinds: spine, image, video, gif, live2d, live2dModel (loading), live2dRenderer (preparing).
  - error data: see `RuntimeLoadFailure` in `load-error.js`; `errorCode: "native"` instead carries the original browser/vendor `message`. `webglUnavailable` (stage/thumbnail setup) and `live2dMotionFetchFailed` (optional motions) are not emitted as sprite statuses.
- `spine-player.js`: `SpinePlayer` (`load(entry)`, `renderFrame()`, `unload()`, `dispose()`), `SPEEDS`
- SpineModel (via sprite.model / getActivePlayer()): `layoutConfig` (x, y = on-screen centre fractions, fw, fh, scale; editor writes it, then `relayout()`), `modelRect(w, h)`, `mirror`, `setMirror`, `animationNames`, `currentAnimation`, `speed`, `loop`, `paused`, `playing`, `setAnimation`, `togglePause`, `restart`, `setLoop`, `setSpeed`, `live2d?.defaultClickName`, `onStatus(status)`
- `asset-source.js`: `assetUrl`, `setLocalAssetSource`, `normalizeAssetPath`; `audio.js`: `saveAudioUpload`, `deleteAudioUpload`, `listAudioUploads`
- `bubble-config.js` (no DOM; also used by `scripts/export-package.mjs`): `BUBBLE_SHAPES/THEMES/SIZES/FONTS`, `EXPORT_FONT_DIR`, `normaliseBubble`, `bubbleFontFiles`

## Files
| File | Holds |
|---|---|
| `scene.js` | Scene controller: sprites, layers, flags, click handling, serialisation |
| `spine-player.js` | Model playback (incl. hidden parts) and the shared-canvas `StageRenderer` |
| `sprite-adapters.js` | Classify library entries and load them as sprites |
| `png-replay.js` | Bound async browser replay (incl. smooth-resize weight) and bridge PNG decode, RGBA edit lists and WebGL textures |
| `runtime-loader.js` | Detect skeleton version, choose the Spine runtime, attach 3.x atlas textures |
| `load-error.js` | Internal error codes and data; convert thrown failures to load status objects |
| `live2d.js` / `asset-source.js` | Live2D/Cubism integration (user-supplied runtime) / map asset paths to URLs or local files |
| `audio.js` | Voice-line catalog and uploaded audio storage |
| `speech-bubble.js`, `bubble-config.js` | Speech-bubble drawing and its DOM-free settings |

Depends on: `src/pixel-editing/` (normalise and apply PNG edit lists), vendored Spine runtimes (globals), optional Cubism runtime. Libraries: `gifuct-js` (GIF frame decoding for GIF sprites).

## Performance-critical
- `StageRenderer._frame` draws every sprite each frame; measure before adding work. Hidden flags cost one boolean check per model; hidden parts cost nothing when none are hidden.

## Gotchas
- PNG replay preflights the source and every intermediate/result: max 4096 px per side **and** 4,194,304 pixels total (4096×4096 does not fit), plus 25,165,824 weighted pixel visits per replay. The uploaded result must fit WebGL `MAX_TEXTURE_SIZE`. Over budget or unable to replay, load the original without dropping edits; resize methods other than nearest/lanczos3/lanczos2/hamming/box stay saved and are skipped. Smooth resizes weigh 6 passes per pixel plus 2 per filter tap on pica's two buffers, and pica's horizontal buffer (new width × old height) must fit the pixel cap; lanczos3 fits roughly up to 1024²→512². Replay runs on the main thread.
- `loadImageAsset` awaits PNG replay before disposing the current model and re-checks `_loadToken`; a superseded load frees its edited canvas and leaves the current model untouched.
- PNG canvas readback produces straight-alpha RGBA but can round RGB under partial transparency or discard it at zero alpha.
- PNG edits are bound to the restored character ID, not the reused sprite record. In-place swaps to other character IDs neither replay nor save them; switching back to the same ID on that live sprite can reuse them.
- Statuses carry codes and data; words live in the editor (B-018, B-023). Only native errors carry `message` as diagnostic data. Spine `loaded.name` is "" for unnamed skeletons (the editor picks the fallback word).
- Pinned `fw`/`fh` exclude the multiplier in `scale`; store unscaled bounds when freezing rendered dimensions.
- Mirror is a negative camera viewport width, which reflects about the canvas centre; `_placeCamera` and `setMirror` aim the camera so the flip is about the body's own centre and live `layoutConfig.x` is the on-screen centre (B-025). Scene files keep the old form (mirrored `x` = 1 − centre): `addSprite`/`serializeSprite` convert via `savedMirrorX`, so never read a saved `x` without it.
- Hidden Spine parts null `slot.attachment` only around the draw call (field write, not `setAttachment`, which clears deform). `update()` returns early when paused, so never rely on it for visibility.
- Variant/character changes reuse the sprite record and its `SpineModel`; the model keeps `hidden`/`hiddenParts` and re-resolves them on every load.
- Live2D hidden parts (Cubism part opacity 0, re-applied after motions) are untested (no Cubism runtime in tests). Live2D hit tests use the whole canvas rectangle, so hidden parts still catch clicks.
- 3.x atlases take the page size from the parse-time stand-in texture (1×1), so region UVs are in pixels until `attachPageTexture` rescales them; skipping that draws nothing (B-019).

Tests: `tests/e2e/png-replay.spec.js`, `png-resize.spec.js` (PNG edits), `playback.spec.js`, `stage.spec.js`, `bubbles.spec.js`, `elements.spec.js` (lock/hide flags), `editor-controls.spec.js` (mirror in place, old mirrored scene files, B-025)
