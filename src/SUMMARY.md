# src/
Responsible for: composing and playing wallpaper scenes in the browser.
Not responsible for: desktop process management, filesystem serving, or server-side packaging.
How it works: the editor coordinates a `SceneController` and browser controls. Both wallpaper entries use the same scene runtime without editor controls.

## Public interface (other modules may call only these)
- Browser bundle entry points: `main.js`, `wallpaper.js`, `export-wallpaper.js`.
- Server consumers: `createLibraryScanner`, `bundledWallpaperAsset`, `BUNDLED_CHARACTERS`, and the export font API in `bubble-config.js`.
- Existing browser test hook: `window.__spineViewer`.

## Files
| File | Holds |
|---|---|
| `main.js` | Editor boot, selection and stage interaction, scene persistence, library picker, inspector and export wiring |
| `scene-list.js` | Named-scene list and prompt-free rename form |
| `scale-control.js` | Shared slider and numeric entry for manual/perspective scale |
| `scene.js`, `spine-player.js`, `live2d.js`, `sprite-adapters.js`, `runtime-loader.js` | Scene controller and model rendering |
| `perspective.js`, `perspective-ui.js` | Guide solving, stage calibration, automatic sizing and depth order |
| `library-scan.js`, `browser-library.js`, `asset-source.js`, `manifest*.js`, `bundled-library.js` | Library inventory and asset resolution |
| `thumbnailer.js`, `preview-queue.js` | Picker previews |
| `audio.js`, `audio-snippet-editor.js`, `sfx.js` | Audio catalog, clipping and editor sounds |
| `bubble-config.js`, `speech-bubble.js`, `site-chrome.js` | Bubble configuration/rendering and editor chrome |
| `browser-export.js`, `browser-export-zip.js` | Browser-only package creation |
| `wallpaper.js`, `export-wallpaper.js`, `wallpaper-core.js` | Wallpaper boot from editor state or packaged scene data |

## Depends on
Root HTML/CSS, bundled assets and animation runtimes, and optionally local server APIs.

## Libraries used
- `gifuct-js`: GIF frames; `wavesurfer.js`: audio trimming; Spine and optional Cubism: model rendering.

## Performance-critical
- `StageRenderer` draws shared-canvas sprites each frame; avoid introducing work into that loop without measurement.

## Gotchas
- Editor HTML is duplicated in `index.html` and `editor.html`; keep equivalent controls in both.
- The editor exposes test hooks that bypass the DOM. Use real controls when verifying an interaction bug.
- Pinned `fw`/`fh` exclude the multiplier in `scale`; store unscaled bounds when freezing rendered dimensions.
- Electron does not support `window.prompt`; scene rename uses the same HTML form on desktop and web.

## Tests
`tests/e2e/`; run `pnpm test` after building.
