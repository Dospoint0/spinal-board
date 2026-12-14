# src/runtime/
Responsible for: playing a scene: loading models and media, shared-canvas rendering, click animations, voice audio, speech bubbles and lock/visibility flags of sprites and their parts. Shared by the editor, wallpapers and (later) the viewer.
Not responsible for: editor controls (incl. enforcing locks), library inventory (`src/library/`), guide solving (`src/guides/`) or packaging (`src/export/`).
How it works: `SceneController` (scene.js) owns sprites and layers. Each sprite loads through `SpriteAdapters` into a `SpineModel`, drawn every frame by `StageRenderer`. `runtime-loader` picks the Spine runtime version, `live2d` wraps the user-provided Cubism runtime, and `asset-source` resolves asset URLs.

## Public interface (other modules may call only these)
- `scene.js`: `SceneController`, `MAX_SPRITES`, `CLICK_DEFAULTS`, `defaultClickAnimation`, `defaultVariant`
  - option `applyHidden` (default false; editor passes true): only then do hidden sprites/parts stop drawing and hit-testing
  - `setSpriteLocked/setSpriteHidden(spriteId, bool)`, `setPartLocked/setPartHidden(spriteId, partName, bool)`, `spriteParts(sprite) -> string[]`; event `elementFlagsChanged(sprite)`
  - sprite record flags: `locked`, `hidden`, `hiddenParts`, `lockedParts` (arrays of part names)
- `spine-player.js`: `SpinePlayer`, `SPEEDS`
- `asset-source.js`: `assetUrl`, `setLocalAssetSource`, `normalizeAssetPath`
- `audio.js`: `saveAudioUpload`, `deleteAudioUpload`, `listAudioUploads`
- `bubble-config.js`: `BUBBLE_SHAPES/THEMES/SIZES/FONTS`, `BUBBLE_SAMPLE_TEXT`, `EXPORT_FONT_DIR`, `normaliseBubble`, `bubbleFontFiles` (also imported by `scripts/export-package.mjs`; no DOM)

## Files
| File | Holds |
|---|---|
| `scene.js` | Scene controller: sprites, layers, flags, click handling, serialisation |
| `spine-player.js` | Model playback (incl. hidden parts) and the shared-canvas `StageRenderer` |
| `sprite-adapters.js` | Classify library entries and load them as sprites |
| `runtime-loader.js` | Detect skeleton version and choose the Spine runtime |
| `live2d.js` | Live2D/Cubism integration (runtime supplied by the user) |
| `asset-source.js` | Map logical asset paths to URLs or local files |
| `audio.js` | Voice-line catalog and uploaded audio storage |
| `speech-bubble.js`, `bubble-config.js` | Speech-bubble drawing and its DOM-free settings |

## Depends on
Vendored Spine runtimes (globals), optional Cubism runtime.

## Libraries used
- `gifuct-js`: GIF frame decoding for GIF sprites.

## Performance-critical
- `StageRenderer._frame` draws every sprite each frame; measure before adding work to that loop. Hidden flags cost one boolean check per model; hidden parts cost nothing when none are hidden.

## Gotchas
- Pinned `fw`/`fh` exclude the multiplier in `scale`; store unscaled bounds when freezing rendered dimensions.
- Hidden Spine parts null `slot.attachment` only around the draw call (field write, not `setAttachment`, which clears deform). `update()` returns early when paused, so never rely on it for visibility.
- Variant/character changes reuse the sprite record and its `SpineModel`; the model keeps `hidden`/`hiddenParts` and re-resolves them on every load.
- Live2D hidden parts (Cubism part opacity 0, re-applied after motions) are untested: no Cubism runtime in tests. Live2D hit tests use the whole canvas rectangle, so hidden parts still catch clicks there.

## Tests
`tests/e2e/playback.spec.js`, `stage.spec.js`, `bubbles.spec.js`, `elements.spec.js` (lock/hide flags)
