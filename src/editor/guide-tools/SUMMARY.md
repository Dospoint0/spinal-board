# src/editor/guide-tools/
Responsible for: the editor's guide tools: the aspect-ratio frame over the stage (guides select, remembered choice, G-key cycling, frame sizing) and the Perspective tool (`perspective/`: per-scene master switch, panel, overlay, calibration, empty-backdrop presets, auto-size and depth order), created and held here.
Not responsible for: guide maths, sizing and depth formulas (`src/guides/`), sprite editing (`../stage/`), the G key's place in the shortcut order (`onKeyDown` in `../main.js`).
How it works: `main.js` calls `createGuideTools(deps)` once, right after `createStageInteraction`, and keeps the result as `guideTools`. At boot it calls `restoreGuides()`, then (after the chrome is restored) `initPerspectiveTool()`. Other concerns reach the tool only through `getPerspective()`, which is null before boot. Nothing here imports `main.js`.

## Public interface (only `main.js` calls these)
- `createGuideTools(deps)` in `guide-tools.js` -> `{ getPerspective, initPerspectiveTool, restoreGuides, applyGuides, updateGuidesOverlay, cycleGuides, wireControls }`
- `deps`: `scene`, `charactersById`, `scaleControl`, `getActiveSprite()`, `pinSprite(sprite)` and `updateEditOverlays()` (`../stage/`), `playSound(name)` (`../sfx.js`), `backdropPresets()` (`../scene-settings/`), `clientToStage(clientX, clientY)` (`../view-zoom/`, passed to the perspective tool), `elements { stage, stageContent, stageCanvas, statusEl, guidesSelect, guidesOverlay, scaleRange, guidesSlot }` (`guidesSlot` = `#guides-slot` in the bottom strip: the Guides button goes before it; the aspect-ratio field's label is moved into the guides panel, B-039) (`stage` = `#stage` hosts the perspective panel; `stageContent` = `#stage-content` hosts the perspective overlay; the aspect frame `#guides-overlay` sits in `#stage-content` and is sized from `stageCanvas`)
- `getPerspective` is handed to `../stage/` (late-bound), `../inspector/` and `../scenes/`; `updateGuidesOverlay` and `getPerspective` are also called by `../chrome/` (resize, chrome changes).
- `isSceneModalOpen()` is passed through to the Perspective tool to suppress its capture-phase shortcuts in the asset configurer.

## Files
| File | Holds |
|---|---|
| `guide-tools.js` | `createGuideTools` factory, `initPerspectiveTool`, `getPerspective`, `wireControls` |
| `aspect-guides.js` | Aspect-ratio frame: `restoreGuides`, `applyGuides`, `updateGuidesOverlay`, `cycleGuides` |
| `perspective/` | Perspective tool, `initPerspective` (own `SUMMARY.md`) |

## Depends on
`perspective/` (`initPerspective`), `src/guides/` (through `perspective/`), localStorage key `spineViewer.guides`.

## Gotchas
- `initPerspectiveTool` must run after `restorePanelState` (same boot order as before); the perspective panel anchors next to the guides select's label and the scale slider's section.
- `window.__spineViewer.guides` sets `guidesSelect` directly and then calls `applyGuides`, so `main.js` keeps the select and overlay nodes.

## Tests
`tests/e2e/editing.spec.js` (aspect frame through `window.__spineViewer.guides`), `zoom.spec.js` (aspect frame and perspective overlay aligned at 50%/200%), `perspective.spec.js` (perspective tool), `guides-math.spec.js` (its maths). `editor-layout.spec.js` (aspect field inside the guides panel). No test covers the G key.
