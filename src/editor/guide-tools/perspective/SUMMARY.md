# src/editor/guide-tools/perspective/
Responsible for: the Perspective tool's UI and wiring: the floating panel and footer button, the SVG guide overlay, placing guides, eye test and head/feet calibration, applying presets on empty backdrops (B-011), the sprite "Size & height" section, and applying auto-size and depth order to the sprites on the stage.
Not responsible for: guide maths, guide data validation, frame conversions, sizing and depth formulas, preset numbers (`src/guides/`), the aspect-ratio frame (`../aspect-guides.js`), sprite drag/resize (`../../stage/`).
How it works: `../guide-tools.js` calls `initPerspective(ctx)` once at boot. It creates a shared state object (`tool-state.js`), then the parts in their original DOM/listener order: model, auto-sizing, presets (no DOM), panel, overlay, calibration interaction, sprite section. Parts created first reach later ones through late-bound wrappers made in `perspective-tool.js`, which also owns `recompute`, the lifecycle hooks and the `debug` test handle.

## Public interface (only `../guide-tools.js` calls this)
- `initPerspective(ctx)` in `perspective-tool.js` -> `{ isActive, isAutoFor, applyAll, applyAuto, isDepthOrdering, applyDepthOrder, footOf, placeFeet, setCharScale, scaleBy, syncScaleControl, syncSpritePanel, decorateOverlay, onSceneLoaded, onBackgroundChanged, onStageResize, setBundledBackdropGuides, getEffectiveGuides, setPanelOpen, debug }`; other sub-modules reach it via `getPerspective()`.

## Files
| File | Holds |
|---|---|
| `perspective-tool.js` | Composition, master switch, recompute, frame tracking, scene hooks, public API and `debug` |
| `tool-state.js` | Shared state object, localStorage keys, `readJson`/`writeJson`/`clone` |
| `perspective-model.js` | Frame, backdrop key, effective guides and solve, character profiles, markers, heights |
| `auto-sizing.js` | Sizing sprites at their feet, depth re-stacking, haze depth (B-036), `applyAll`, Transform › Scale sync |
| `guide-panel.js` | Bottom-strip Guides button and floating panel (aspect-ratio field right under the header, then master switch, status, settings, presets, guides and actions) |
| `preset-guides.js` | Empty-backdrop presets: seed on explicit activation, switch presets, detect exact matches |
| `preset-text.js` | Preset option labels and the select's accessible label (PLACEHOLDER wording) |
| `guide-id.js` | `guideId`: ids for new guide elements (placed and preset) |
| `panel-fields.js` | `h` element builder and the ft/in or cm `heightField` |
| `height-text.js` | Pose labels and height/length text (`poseLabel`, `formatHeight`, `formatLength`) |
| `solver-text.js` | Words for the solver's `needs`/`note` codes (`needsText`, `noteText`) |
| `placement-recipes.js` | `RECIPES`: on-screen steps for each guide kind (user-facing text) |
| `guide-overlay.js` | SVG overlay drawing and its rAF scheduling; ruler height |
| `calibration-interaction.js` | Placing guides, eye test, head/feet calibration, overlay pointer drags, Esc/P keys |
| `sprite-size-section.js` | "Size & height" section for the selected sprite |

## Depends on
`src/guides/` (all files), `src/runtime/` `SceneController` (`relayout`, `persistStage`, `sprites`, `layers`, `spriteDrawOrder` and `setSpriteDrawOrder(ids)` for `applyDepthOrder` and the `debug.drawOrder` test handle; `setSpriteHazeDepth` for `applyHazeDepth`; `bgAdjust`/`bgIsVideo` for the placed backdrop frame (B-033); the sprite record's `locked` flag (B-007)), the `ctx` passed in (scene, stage elements, scale control, stage callbacks, sfx, backdrop presets, `clientToStage` from `../../view-zoom/`: every pointer position goes through it in `localPoint`). localStorage keys `spinalBoard.units`, `.characterProfiles`, `.backdropGuides`, `.guidesVisible`.

## Performance-critical
- `renderOverlay` (`guide-overlay.js`) runs once per animation frame while the pointer moves over the stage with the panel open; it rebuilds the SVG. Keep it free of extra allocation and indirection.
- `applyAll` runs on every pointermove while a guide handle or auto-sized sprite is dragged.

## Gotchas
- `state.settings` is the same object as `scene.perspective`; `onSceneLoaded` replaces both. Read `state.settings` at use time in event handlers.
- Creation order is the listener order; keep it. The panel goes into `#stage` (UI, never zoomed); the overlay SVG into `#stage-content` (stage px, zoomed with the canvas).
- `ctx.isSceneModalOpen()` guards the window capture listener so the configurer keeps Escape and P does not toggle the scene panel behind it.
- B-011: the master switch lives inside the panel; neither opening the panel nor loading a scene seeds guides. Explicit off→on uses eye level only with a transparent/colour backdrop and no guides (including a cleared set). The select is present only for an exact preset match on those backdrops; no preset id is saved.
- Off pauses overlay, sizing and depth re-stacking without changing the guides, anchors, draw order or independent options. Guide editing and calibration controls are inactive; any unfinished placement/eye test/marker work is canceled. Ordinary stage edits still work.
- PLACEHOLDER: not designed: the master button (`#persp-enabled`) and off wording; the preset select (`#persp-preset`) and its wording (`preset-text.js`).
- Lock rule (B-007): `applyAuto`, `placeFeet` and `setCharScale` leave a locked sprite's (`scene.isSpriteLocked`: own, layer or category lock) layout, anchor and character scale alone (`setCharScale` re-renders the scale control with the real value). `isAutoFor` still counts it, so its controls look the same, and `applyDepthOrder` still stacks it.

## Tests
`tests/e2e/zoom.spec.js` (overlay and handles aligned at 50%/200%, handle drag at 200%), `tests/e2e/perspective.spec.js` (real panel switch, overlay/sizing/order suspension, presets, reload/import and legacy settings; `debug.presetId`), `tests/e2e/elements.spec.js` (locked sprite: not auto-sized, character scale refused, still depth-stacked), `tests/e2e/guides-math.spec.js` (the maths it calls), `tests/e2e/perspective-math.spec.js` (pins `height-text.js` and `solver-text.js` output).
