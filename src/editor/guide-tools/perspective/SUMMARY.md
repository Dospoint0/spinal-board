# src/editor/guide-tools/perspective/
Responsible for: the Perspective tool's UI and wiring: the floating panel and footer button, the SVG guide overlay, placing guides, eye test and head/feet calibration, applying presets on empty backdrops (B-011), the sprite "Size & height" section, and applying auto-size and depth order to the sprites on the stage.
Not responsible for: guide maths, guide data validation, frame conversions, sizing and depth formulas, preset numbers (`src/guides/`), the aspect-ratio frame (`../aspect-guides.js`), sprite drag/resize (`../../stage/`).
How it works: `../guide-tools.js` calls `initPerspective(ctx)` once at boot. It creates a shared state object (`tool-state.js`), then the parts in their original DOM/listener order: model, auto-sizing, presets (no DOM), panel, overlay, calibration interaction, sprite section. Parts created first reach later ones through late-bound wrappers made in `perspective-tool.js`, which also owns `recompute`, the lifecycle hooks and the `debug` test handle.

## Public interface (only `../guide-tools.js` calls this)
- `initPerspective(ctx)` in `perspective-tool.js` -> `{ isActive, isAutoFor, applyAll, applyAuto, isDepthOrdering, applyDepthOrder, footOf, placeFeet, setCharScale, scaleBy, syncScaleControl, syncSpritePanel, decorateOverlay, onSceneLoaded, onBackgroundChanged, onStageResize, setBundledBackdropGuides, getEffectiveGuides, setPanelOpen, debug }`; other sub-modules reach it via `getPerspective()`.

## Files
| File | Holds |
|---|---|
| `perspective-tool.js` | `initPerspective`: composition, recompute, backdrop frame tracking, lifecycle hooks, scene subscriptions, API, `debug` |
| `tool-state.js` | Shared state object, localStorage keys, `readJson`/`writeJson`/`clone` |
| `perspective-model.js` | Frame, backdrop key, effective guides and solve, character profiles, markers, heights |
| `auto-sizing.js` | Sizing sprites at their feet, depth re-stacking, `applyAll`, Transform › Scale sync |
| `guide-panel.js` | Footer button and floating panel (status, settings, preset select, add buttons, guide list, actions) |
| `preset-guides.js` | Presets on empty backdrops: apply default on open, switch, which preset the guides equal |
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
`src/guides/` (all files), `src/runtime/` `SceneController` (`relayout`, `persistStage`, `sprites`, `layers`, `spriteDrawOrder` and `setSpriteDrawOrder(ids)` for `applyDepthOrder` and the `debug.drawOrder` test handle; the sprite record's `locked` flag (B-007)), the `ctx` passed in (scene, stage elements, scale control, stage callbacks, sfx, backdrop presets). localStorage keys `spinalBoard.units`, `.characterProfiles`, `.backdropGuides`, `.guidesVisible`.

## Performance-critical
- `renderOverlay` (`guide-overlay.js`) runs once per animation frame while the pointer moves over the stage with the panel open; it rebuilds the SVG. Keep it free of extra allocation and indirection.
- `applyAll` runs on every pointermove while a guide handle or auto-sized sprite is dragged.

## Gotchas
- `state.settings` is the same object as `scene.perspective`; `onSceneLoaded` replaces both. Read `state.settings` at use time in event handlers.
- Creation order is the DOM order (panel before overlay SVG in the stage) and the listener order; keep it.
- Presets (B-011): "perspective on" = the panel going from closed to open (`setPanelOpen`: footer button, P, Eye test, Mark head & feet). It applies `DEFAULT_PRESET_ID` only when the backdrop is empty (`bgMode` not image) and no guides are in force (none, or cleared to `[]`); existing guides are never replaced. No preset id is stored: the select shows one only while the guides equal it.
- PLACEHOLDER: not designed: the preset select (`#persp-preset`) and its wording (`preset-text.js`).
- Lock rule (B-007): `applyAuto`, `placeFeet` and `setCharScale` leave a `sprite.locked` sprite's layout, anchor and character scale alone (`setCharScale` re-renders the scale control with the real value). `isAutoFor` still counts it, so its controls look the same, and `applyDepthOrder` still stacks it.

## Tests
`tests/e2e/perspective.spec.js` (through `window.__spineViewer` and the panel; presets: the three B-011 tests at the end, `debug.presetId`), `tests/e2e/elements.spec.js` (locked sprite: not auto-sized, character scale refused, still depth-stacked), `tests/e2e/guides-math.spec.js` (the maths it calls), `tests/e2e/perspective-math.spec.js` (pins `height-text.js` and `solver-text.js` output).
