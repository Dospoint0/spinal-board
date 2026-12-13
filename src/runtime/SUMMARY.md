# src/runtime/
Responsible for: playing a scene: loading models and media, shared-canvas rendering, click animations, voice audio and speech bubbles. Shared by the editor, wallpapers and (later) the viewer.
Not responsible for: editor controls, library inventory (`src/library/`), guide solving (`src/guides/`) or packaging (`src/export/`).
How it works: `SceneController` (scene.js) owns sprites and layers. Each sprite loads through `SpriteAdapters` into a `SpineModel`, drawn every frame by `StageRenderer`. `runtime-loader` picks the Spine runtime version, `live2d` wraps the user-provided Cubism runtime, and `asset-source` resolves asset URLs.

## Public interface (other modules may call only these)
- `scene.js`: `SceneController`, `MAX_SPRITES`, `CLICK_DEFAULTS`, `defaultClickAnimation`, `defaultVariant`
- `spine-player.js`: `SpinePlayer`, `SPEEDS`
- `asset-source.js`: `assetUrl`, `setLocalAssetSource`, `normalizeAssetPath`
- `audio.js`: `saveAudioUpload`, `deleteAudioUpload`, `listAudioUploads`
- `bubble-config.js`: `BUBBLE_SHAPES/THEMES/SIZES/FONTS`, `BUBBLE_SAMPLE_TEXT`, `EXPORT_FONT_DIR`, `normaliseBubble`, `bubbleFontFiles` (also imported by `scripts/export-package.mjs`; no DOM)

## Files
| File | Holds |
|---|---|
| `scene.js` | Scene controller: sprites, layers, click handling, serialisation |
| `spine-player.js` | Model playback and the shared-canvas `StageRenderer` |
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
- `StageRenderer` draws every sprite each frame; measure before adding work to that loop.

## Gotchas
- Pinned `fw`/`fh` exclude the multiplier in `scale`; store unscaled bounds when freezing rendered dimensions.

## Tests
`tests/e2e/playback.spec.js`, `stage.spec.js`, `bubbles.spec.js`
