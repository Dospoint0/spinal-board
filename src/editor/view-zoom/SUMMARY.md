# src/editor/view-zoom/
Responsible for: the editor's view-only stage zoom (10%–800%): the zoom field and Fit button, Ctrl/Cmd + wheel over the stage (around the pointer), Ctrl/Cmd + "+" / "-" / "0", blocking the browser's page zoom for those inputs, sizing and transforming the stage box `#stage-content` inside the scroll view `#stage-scroll`, showing 100% in preview, and `clientToStage`, the one pointer (client px) -> stage px conversion.
Not responsible for: sprite layout or rendering (`src/runtime/`; zoom never calls `relayout` and never touches the scene), pointer editing itself (`../stage/`, `../guide-tools/`), the shortcut router's order (`onKeyDown` in `../main.js`), preview (`../chrome/`, which calls `applyView`), styles and the final control design (owner).
How it works: `main.js` calls `createViewZoom(deps)` right after `createSceneSettings` (before the stage and guide tools, which get `clientToStage`). `view-geometry.js` sizes `#stage-content` to `#stage`'s box (so the canvas never resizes, whatever the scrollbars do) and sets `translate(...) scale(z)` with origin 0 0 (centred while smaller than the view; no transform at 100%), then scrolls `#stage-scroll` so an anchor's stage point stays under its view point. `clientToStage` measures the canvas rect, so it is right at any zoom, scroll and in preview. Nothing here imports `main.js`.

## Public interface (only `main.js` calls these; `clientToStage` is handed on)
- `createViewZoom(deps)` in `view-zoom.js` -> `{ clientToStage, fit, applyView, handleZoomKey, wireControls }`
- `deps`: `isPickerOpen()`, `elements { stage, stageScroll, stageContent, stageCanvas, zoomInput, zoomFitBtn }`
- `clientToStage(clientX, clientY) -> { x, y }` stage (canvas CSS) px: handed to `../stage/` and `../guide-tools/` (perspective calibration); `applyView()` to `../chrome/` (preview on/off); `fit()` is called by `main.js` after a scene loads; `handleZoomKey(ev) -> bool` by `onKeyDown`.

## Files
| File | Holds |
|---|---|
| `view-zoom.js` | `createViewZoom`: zoom level and steps, field, Fit, Ctrl keys, Ctrl + wheel, preview, resize observer |
| `view-geometry.js` | `createViewGeometry`: `clientToStage`, anchors, sizing/transform/scroll of the stage box |

## Depends on
`#stage`, `#stage-scroll`, `#stage-content`, `#stage-canvas`, `#zoom-input`, `#zoom-fit` (both editor pages), `body.preview`. No localStorage, no scene data.

## Performance
Nothing here runs per frame. A zoom change only sets a CSS transform (the canvas keeps its size, so the renderer's per-frame cost is unchanged); `clientToStage` does one `getBoundingClientRect` per pointer event that needs it.

## Gotchas
- Definitions: Fit = 100% (the stage always fills the view area, so "whole stage visible" and 100% are the same view). Ctrl+0 = Fit. Ctrl + "+"/"-" step through 10, 25, 50, 75, 100, 125, 150, 200, 300, 400, 600, 800%. Ctrl + wheel is continuous (a touchpad pinch arrives as Ctrl + wheel). Plain +/- (no Ctrl) stay the active sprite's resize keys (`../stage/sprite-keys.js`).
- View only: not saved in scene files or localStorage; it resets to Fit whenever a scene loads (boot, switch, new, import). Preview (F) shows 100% and restores the zoom and scroll when it ends. Exports never see it.
- Page zoom is blocked for Ctrl/Cmd + wheel anywhere in the editor (capturing, non-passive window listener) and for the zoom keys even while typing in a field; in preview or while the picker is open they only block the page zoom. Untested in Electron: whether the default app menu's zoom accelerators still act after the page prevents the key.
- Order: `wireControls` must run before `../chrome/`'s `wireStageResize`, so this ResizeObserver resizes `#stage-content` before the chrome's observer re-lays out the sprites.
- Everything in stage px must live in `#stage-content` and convert pointers with `clientToStage`; client-px deltas are wrong while zoomed. The runtime's speech-bubble layer is not transform-aware yet (see `../SUMMARY.md`).
- Overlay handles, labels and edit buttons scale with the zoom (they are inside the zoomed box).
- PLACEHOLDER: not designed: the "Zoom" field (`#zoom-input`) and "Fit" button (`#zoom-fit`) in the bottom bar after Guides.

## Tests
`tests/e2e/zoom.spec.js` (field, Fit, clamping, preview, scene file byte-identical, Ctrl keys incl. in a field, plain +, Ctrl + wheel around the pointer and outside the stage, plain wheel scroll, drag at 200% vs 100%, edit box, perspective overlay/handles and aspect frame at 50% and 200%, handle drag at 200%, reset on scene load).
