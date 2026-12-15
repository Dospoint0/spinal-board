# src/runtime/
Responsible for: scene playback, model and media rendering, click animations, voice, bubbles and sprite state. Shared by the editor, wallpapers and viewer.
Not responsible for: editor controls, library inventory (`src/library/`), guide solving (`src/guides/`) or packaging (`src/export/`).
How it works: `SceneController` (scene.js) owns sprites and layers. Each sprite loads through `SpriteAdapters` into a `SpineModel`, drawn every frame by `StageRenderer`. Still PNG edits replay asynchronously from the decoded original on load or explicit authoring calls. The runtime gives `src/pixel-editing/` a high-quality canvas resize hook. `runtime-loader` picks the Spine runtime version, `live2d` wraps the user-provided Cubism runtime, and `asset-source` resolves asset URLs.

## Public interface (other modules may call only these)
- `scene.js`: `SceneController`, `MAX_SPRITES`, `CLICK_DEFAULTS`, `defaultClickAnimation`, `defaultVariant`. Option `applyHidden` (default false; editor passes true): only then do hidden sprites/parts stop drawing and hit-testing.
  - scene sprite settings (`addSprite` / `serializeSprite`): optional `imageEdits` is a normalised PNG edit list; `rotation` is clockwise degrees, normalised to `[-180, 180)` and omitted at zero.
  - `getSpriteImageEdits(spriteId) -> { v: 1, ops } | null`: detached current logical PNG history (empty when unset); null for missing or non-PNG sprites.
  - `setSpriteImageEdits(spriteId, edits, { allowFallback }?) -> Promise<boolean>`: replay a complete v1 list on the loaded PNG; `{ v: 1, ops: [] }` resets. Stale, malformed or unreplayable updates leave pixels and history untouched. Only for restoring imported edits, `allowFallback: true` permits original-load fallback. A successful edit emits `loaded` without progress events; callers persist only after true.
  - `setSpriteRotation(spriteId, degrees) -> changed`: refuses locked sprites and invalid angles; emits `settingsApplied` and persists when changed.
  - backdrop: `bgAdjust` (null = plain cover), `setBackdropAdjust(adjust|null) -> changed` (images only; emits `bgChanged`, persists), `backgroundState() -> { mode, color[, adjust] }` (the scene-state `bg` shape).
  - Scene look: `grade` setting `{ color, strength }` (omitted when off); `setSpriteGrade(spriteId, grade|null) -> changed` folds it into the model colour (reset by `resetEdits`).
  - Auto-match (B-037, one-shot): `backdropColourAround(spriteId) -> Promise<{ r, g, b } | null>` (backdrop around the sprite box + 25%; null if transparent/not ready); `autoMatchSprite(spriteId) -> Promise<changed>` sets `tint` and `grade` from `matchLook` (no lock check, like tint/grade), emits `settingsApplied`, persists.
  - Contact shadow: `shadow` `{ size, softness, darkness, offset, direction }` (omitted when off); `setSpriteShadow(spriteId, shadow|null)` persists.
  - Depth haze: `haze` `{ color, strength }` and `hazeDepth` 0..1 (saved only with haze; null = no perspective, full strength). `setSpriteHaze(spriteId, haze|null)` persists; `setSpriteHazeDepth(spriteId, depth|null)` is fed by the editor's perspective tool and does not persist on its own.
  - `blendMode` setting: `normal` (omitted when saved), `multiply`, `screen`, `additive`; unknown values load as Normal. `setSpriteBlendMode(spriteId, mode) -> changed` emits `settingsApplied` and persists.
  - flags: `setSpriteLocked/setSpriteHidden(spriteId, bool)`, `setPartLocked/setPartHidden(spriteId, partName, bool)`, `spriteParts(sprite) -> string[]`; event `elementFlagsChanged(sprite)`; record fields `locked`, `hidden`, `hiddenParts`, `lockedParts` (part-name arrays)
  - `setSpineDraftParts(spriteId, hiddenSlotNames) -> boolean`: replace resolved asset-hidden slots for the loaded preview (empty list clears); no scene or file writes.
  - `playSpineAction(spriteId, action) -> Promise<boolean>`, `stopSpineAction(spriteId) -> boolean`: preview a companion-format action (animation, parts, bubble). Play returns true on completion; invalid/empty actions, `loop:true`, overlapping Play, and cancellation return false. Stop returns true only when it cancels an action.
  - clicks: `spriteAtPoint(x, y) -> sprite|null`, `pressSprite(sprite, x, y)`, `releaseSprite()`. Press plays the companion action at the pressed canvas point via `spineActionAtPoint` + Play; no companion, no point, a null result, or any `loop:true` step (PROVISIONAL, set-level loop pending) keeps the legacy voice + bubble + hold animation. A press while that sprite's action runs is ignored. Callers gate Edit vs Preview (the editor never presses in Edit mode).
  - `findSpriteByModel(model) -> sprite|null`, `relayout()`, `playAudioUrl(sprite, url)` (stops the sprite's audio; plays even when muted or at volume 0)
  - z-order by sprite id, bottom→top: `spriteDrawOrder() -> ids`, `setSpriteDrawOrder(ids) -> bool` (unknown ids dropped; unless the rest names every sprite once, no change and false; no persist), `bringSpriteToFront(spriteId)`
  - tests and diagnostics: `renderOnce()`, `canvasPixels() -> {w,h,drawn,total}`, `pixelSignature() -> number`, `bubbleKeys() -> ids`, `bubbleBox(spriteId) -> {x,y,hx,hy,tip}|null`
  - load status: event `status(sprite, status)`, field `sprite.status` (null until the first). `status = { code, ...data }`: `loading {kind}`, `parsingSkeleton {version, runtime}`, `preparing {kind}`, `loaded {kind, url}` (image adds rendered pixel `width`, `height`; gif adds `frames`; spine has `name`, `animations` instead of url), `error {errorCode, ...data}`, `variantMissing {variant, characterId}`. Kinds: spine, image, video, gif, live2d, live2dModel (loading), live2dRenderer (preparing).
  - A Spine companion settling for the current load re-emits `loaded`, adding `companion: "loaded" | "rejected"`, `companionIssues` (count), and `companionReason` on rejection. Spine assets without a companion emit only their original `loaded`.
  - error data: see `RuntimeLoadFailure` in `load-error.js`; `errorCode: "native"` instead carries the original browser/vendor `message`. `webglUnavailable` (stage/thumbnail setup) and `live2dMotionFetchFailed` (optional motions) are not emitted as sprite statuses.
- `spine-player.js`: `SpinePlayer` (`load(entry)`, `renderFrame()`, `unload()`, `dispose()`), `SPEEDS`
- SpineModel (via sprite.model / getActivePlayer()): `layoutConfig` (x, y = on-screen centre fractions, fw, fh, scale; editor writes it, then `relayout()`), `modelRect(w, h)` (unrotated fit), `rotation` (read-only), `mirror`, `setMirror`, `animationNames`, `currentAnimation`, `speed`, `loop`, `paused`, `playing`, `setAnimation`, `togglePause`, `restart`, `setLoop`, `setSpeed`, `live2d?.defaultClickName`, `onStatus(status)`, read-only `companion` (decoded `.spinal.json` of the loaded Spine variant, or null), read-only `spineActionActive` (an action's steps are running; false during its endIdle), `slotBone(slotName) -> string | null` (bone the slot is attached to; null if not Spine or unknown slot)
  - `boneStageTransform(name, canvasWidth, canvasHeight) -> { a, b, c, d, worldX, worldY } | null`: current bone-local to stage CSS px (same affine convention as `src/drawing/`); null if unavailable.
  - `spineActionAtPoint(x, y, canvasWidth, canvasHeight, companion?) -> Action | null`: resolves the first hitbox on an active bone (an empty action still wins), otherwise the default only on visible artwork. Uses the loaded companion unless a draft is supplied.
  - `imageSize() -> { width, height } | null`: pixel dimensions of the installed still image after replay, not its on-stage size.
  - Part queries (B-047–B-049; [] / null unless a laid-out Spine model): `slotsAtPoint(x, y, canvasW, canvasH) -> string[]` and `slotsInRect(left, top, right, bottom, canvasW, canvasH) -> string[]` (any overlap; rotation/mirror honoured) return visible slot names topmost first, under the same visibility/outline rule as `hitTest`; `animationParts(name) -> { slots: { keyed, moved }, bones: { keyed, moved } } | null` in skeleton order (moved = keyed + descendant bones + IK/transform/path-constrained bones, and slots on moved bones).
- `asset-source.js`: `assetUrl`, `setLocalAssetSource`, `normalizeAssetPath`; `audio.js`: `saveAudioUpload`, `deleteAudioUpload`, `listAudioUploads`
- `png-replay.js`: `isPngAsset(url) -> boolean` checks the logical path before local URL resolution; shared by PNG replay and the configurer's tool routing.
- `png-replay.js`: `resizeSmooth(image, w, h) -> Promise<ImageData>` is the browser's high-quality canvas resize hook used by PNG replay and file export.
- `companion-encode.js`: `encodeCompanionBytes(draft) -> Uint8Array | null` validates and serialises a v1 companion for file writes.
- `bubble-config.js` (no DOM; also used by `scripts/export-package.mjs`): `BUBBLE_SHAPES/THEMES/SIZES/FONTS`, `EXPORT_FONT_DIR`, `normaliseBubble`, `bubbleFontFiles`
- `colour-match.js` (no DOM): `averageColour(rgba, w, h, rect?) -> { r, g, b } | null`, `matchLook(colour) -> { tint, grade }`; tunable `MATCH_*` constants.
- `backdrop-adjust.js` (no DOM): `normaliseBackdropAdjust(raw) -> adjust|null`, `BACKDROP_ADJUST_DEFAULTS`; shape and ranges in its NOTES.
- `companion-format.js` (no DOM): `decodeCompanion(raw) -> { companion, issues }`; `readCompanionBytes(bytes) -> { companion, issues, reason }` checks byte size and parses UTF-8 first. `COMPANION_VERSION`, `COMPANION_LIMITS`; `.spinal.json` v1 schema, limits and codes are in the file.

## Files
| File | Holds |
|---|---|
| `scene.js` | Scene controller: sprites, layers, flags, click handling, serialisation |
| `spine-player.js` | Model playback and the shared-canvas `StageRenderer` |
| `model-orientation.js` | Fit-centred camera roll, mirror composition and point rotation |
| `blend-compositor.js` / `stage-backdrop.js` | Lazy WebGL pass that blends whole sprites / backdrop colour, image or video in WebGL with CSS cover framing |
| `scene-look.js` | DOM-free per-sprite Scene look settings (grade, haze, depth, shadow normalisers and factors) |
| `contact-shadow.js` | Ground ellipse geometry under the feet and the lazily created shadow GL pass |
| `backdrop-adjust.js` / `backdrop-painter.js` | Saved backdrop image adjustments (pure) / bake colour once and draw the placed image into one stage-sized canvas |
| `colour-match.js` / `backdrop-sample.js` | Pure backdrop-average and tint/grade mapping (B-037) / one-shot low-res readback of the backdrop around a stage box |
| `sprite-adapters.js` | Classify library entries and load them as sprites |
| `png-replay.js` | Bound PNG replay and bridge decoded images, RGBA edit lists, native smooth resize and WebGL textures |
| `runtime-loader.js` | Detect skeleton version, choose the Spine runtime, attach 3.x atlas textures |
| `load-error.js` | Internal error codes and data; convert thrown failures to load status objects |
| `live2d.js` / `asset-source.js` | Live2D/Cubism integration (user-supplied runtime) / map asset paths to URLs or local files |
| `audio.js` | Voice-line catalog and uploaded audio storage |
| `speech-bubble.js`, `bubble-config.js` | Speech-bubble drawing and its DOM-free settings |
| `companion-format.js` / `companion-load.js` | Pure `.spinal.json` v1 decoder (untrusted input, frozen copy) / optional fetch + decode for a Spine load |
| `companion-encode.js` | Validated v1 companion serialisation for saving |
| `companion-hitboxes.js` / `spine-action.js` | Current-bone shape projection and lookup / finite Spine action preview on the animation clock |
| `outline-geometry.js` / `animation-parts.js` | Allocation-free point-in-polygon and polygon overlap on slot outlines / keyed and moved parts of an animation, read from 3.7–4.2 timeline fields |

Depends on: `src/pixel-editing/` (normalise and apply PNG edit lists), `src/drawing/` (hitbox shapes, bone space and hit testing), vendored Spine runtimes (globals), optional Cubism runtime. Libraries: `gifuct-js` (GIF frame decoding for GIF sprites).

## Performance-critical
- `StageRenderer._frame` draws every sprite each frame; measure before adding work. Hidden flags cost one boolean check per model; hidden parts cost nothing when none are hidden.
- Blend modes (B-032a): Normal-only scenes only check one set size per frame. 30 Normal PNG sprites, local Chromium `renderOnce` median: 0.110 ms before, 0.104 ms after. A non-Normal sprite costs one offscreen clear, one stage copy and one fullscreen pass.
- Local Chromium smooth resize (one op, median of five, excluding decode/upload to WebGL): 2048²→1024² ~19 ms; 1024²→2048² ~50 ms; 2048²→2048² ~23 ms. Nearest took ~3/8/9 ms; the former Lanczos3 path was ~146/179/141 ms in Node (different harness).

## Gotchas
- PNG replay (main thread) caps source, intermediates and result at 4096 px per side and 4,194,304 pixels, with a total budget of 25,165,824 weighted visits (smooth resize adds 2 per input pixel and 8 per output pixel). The result must fit `MAX_TEXTURE_SIZE`; on budget failure the original loads and edits stay saved.
- Smooth resize draws a premultiplied canvas source into a high-quality 2D target so transparent pixels do not darken visible edges. Straight-alpha readback can round RGB under partial transparency; native filtering can vary by browser.
- `loadImageAsset` awaits replay before disposing the current model and re-checks `_loadToken`. Live authoring checks the same token plus scene identity and uploads a replacement body before installing it. The last operation must replay, but earlier legacy skips stay in history. Lists belong to their character ID for the lifetime of the sprite; across a swap only the current character's list replays or serializes.
- Statuses carry codes and data; words live in the editor (B-018, B-023). Only native errors carry `message` as diagnostic data. Spine `loaded.name` is "" for unnamed skeletons (the editor picks the fallback word).
- Pinned `fw`/`fh` exclude the multiplier in `scale`; store unscaled bounds when freezing rendered dimensions.
- Mirror uses a negative camera width (B-025); the camera rolls in the opposite direction when mirrored so rotation still follows mirror. This only updates on layout or orientation edits, not in the draw loop. Point conversion inverts the same transform.
- Backdrop path (owner decision): CSS by default. While a visible, loaded non-Normal sprite exists, the stage draws the backdrop in WebGL (same cover crop; the existing `<video>` is reused, only hidden) and hides CSS only after the GL draw succeeds; it switches back when none remain. B-033 adjustments must render the same on both paths.
- Adjusted backdrop images (B-033a) replace the CSS background image with `canvas.bg-image`; the WebGL path uploads that same canvas, so both paths show identical pixels. Placement maths must stay equal to `src/guides/backdrop-frame.js` `imageFrame`. The canvas is filled with `bgColor` first (shows around a scaled-down/turned image). Repaints only on settings or stage-size/DPR change; colour is re-baked only when colour changes. Videos ignore adjustments.
- Contact shadows draw just before their sprite (one small quad each, premultiplied source-over); flat on the ground, following feet, rotation, mirror and fitted size. 30 shadowed PNG sprites: median 0.148 ms/frame with and without shadows (local Chromium).
- Hazed sprites also go through the offscreen compositor (source-over with the haze mix), but only non-Normal blends move the backdrop into WebGL.
- A non-Normal sprite is drawn whole into an offscreen target (keeps Spine slot blending), then blended with premultiplied maths in one shader; Multiply also keeps `(1 − dst alpha) × src`. If compositor setup fails, blended sprites fall back to Normal drawing and CSS stays.
- `modelRect` and `layoutConfig` describe the unrotated fit, so centring and perspective sizing are unchanged by rotation. Scene files still store mirrored `x` as 1 − centre (`savedMirrorX`).
- Hidden Spine parts null `slot.attachment` only around the draw call (field write, not `setAttachment`, which clears deform). `update()` returns early when paused, so never rely on it for visibility.
- Variant/character changes reuse the sprite record and its `SpineModel`; the model re-resolves scene flags on load and drops the asset-hidden names on unload. While drawing and hit-testing, a slot hidden by either source stays hidden; asset parts apply even without `applyHidden`.
- Live2D hidden parts (Cubism part opacity 0, re-applied after motions) are untested (no Cubism runtime in tests). Live2D hit tests use the whole canvas rectangle, so hidden parts still catch clicks.
- A variant's companion is optional and fetched in parallel; it never delays `loaded`. A current companion applies its default mask unless a draft was already installed for that load. Failed loads leave `model.companion` null; thumbnails don't fetch companions.
- Play skips missing animation names and part steps ignore missing slots. A usable `endIdle` loops on the rendered track instead of changing the scene's selected animation; otherwise Play resumes the prior track. Preview advances even if the main track is paused, and restores the paused pose on exit. Manual playback changes and unload cancel active Play.
- Click routing (B-009) only sees sprites `spriteAtPoint` finds, i.e. on visible artwork; hitbox area outside the artwork does not catch clicks. A resolved empty or unplayable action (e.g. an empty hitbox) consumes the click and plays nothing.
- Speech bubbles work in layout (stage) px even when an ancestor of the stage element is CSS-scaled (the editor's view zoom): text is measured as screen rect ÷ the layer's screen scale and "Position on stage" drag deltas are divided by it (B-042). Keep new bubble measurements and pointer maths on that path.
- 3.x atlases take the page size from the parse-time stand-in texture (1×1), so region UVs are in pixels until `attachPageTexture` rescales them; skipping that draws nothing (B-019).
- Slot outlines (`_slotOutline`): region `computeWorldVertices` takes the bone in 3.7–4.0 but the slot in 4.1+ (detected by the `sequence` field); 3.7 bones have no `active`; a mesh outline is its hull (`hullLength` floats), not all vertices. Before 2026-12-15 these made hit tests miss on 3.x/4.0 regions, all of 3.7, and parts of meshes.

Tests: `png-replay`, `png-resize` (PNG edits), `companion-format` (Node), `companion`, `click-actions` (B-009 click routing), `playback`, `stage`, `bubbles`, `elements` (flags), `editor-controls` (mirror, B-025), `rotation`, `blend`, `backdrop-adjust`, `auto-match`, `spine-parts` (part queries, outline rules, `slotBone`) under `tests/e2e/`
