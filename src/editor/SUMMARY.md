# src/editor/
Responsible for: the scene editor UI: library picker, named scenes, sprite inspector, layers, bubbles, audio clipping, guide tools, stage interaction, export wiring and editor chrome.
Not responsible for: playback (`src/runtime/`), library scanning (`src/library/`), guide maths (`src/guides/`), packaging (`src/export/`).
How it works: `main.js` boots the editor (library first, then scenes), creates a `SceneController`, creates the sub-modules and wires every control. It is being split into sub-modules (BACKLOG B-001.3); its file index lists the current concerns.

## Public interface (other modules may call only these)
- Bundle entry `main.js` (dist/editor/editor.js, loaded by `index.html` and `editor.html`)
- Browser test hook `window.__spineViewer`

## Files
| File | Holds |
|---|---|
| `main.js` | Editor boot and all editor wiring not yet split out |
| `picker/` | Sub-module: library picker, card previews, library bar, library switching and library boot steps (see `picker/SUMMARY.md`) |
| `scenes/` | Sub-module: named scenes, scene files, examples, scene list (see `scenes/SUMMARY.md`) |
| `inspector/` | Sub-module: sprite inspector: playback, appearance, audio, snippet trimming, speech bubbles (see `inspector/SUMMARY.md`) |
| `layers/` | Sub-module: layer select, layers panel (add, rename, reorder, delete) (see `layers/SUMMARY.md`) |
| `stage/` | Sub-module: stage interaction: edit mode, edit overlays, pointer select/drag/resize, active-sprite keys, scale edits (see `stage/SUMMARY.md`) |
| `guide-tools/` | Sub-module: aspect-ratio frame and the perspective tool instance (see `guide-tools/SUMMARY.md`) |
| `name-entry.js` | `requestName`: prompt-free in-page form to enter a new name (scene and layer rename) |
| `scale-control.js` | Shared slider and numeric entry for manual/perspective scale |
| `perspective-ui.js` | Guide panel, stage calibration, automatic sizing and depth order (created by `guide-tools/`) |
| `sfx.js` | Editor UI sounds |
| `site-chrome.js` | Colour theme switch and the no-AI-assets disclaimer |

## Depends on
`src/runtime/`, `src/library/`, `src/guides/`, `src/export/` (lazy import).

## Libraries used
- `wavesurfer.js`: audio trimming (`inspector/audio-snippet-editor.js`).

## Gotchas
- Editor HTML is duplicated in `index.html` and `editor.html`; keep equivalent controls in both.
- The editor exposes test hooks that bypass the DOM. Use real controls when verifying an interaction bug.
- Electron does not support `window.prompt`; use HTML forms (`name-entry.js` for names).
- Sub-modules export a factory (`createScenes(deps)`, `createPicker(deps)`, `createInspector(deps)`, `createLayers(deps)`, `createStageInteraction(deps)`, `createGuideTools(deps)`) and never import `main.js`; state other concerns share stays in `main.js` and is passed as get/set accessors. Steps that must run before a factory exists (library boot) are plain exported functions. Mutually dependent sub-modules (stage <-> guide tools, stage -> inspector) are created in that order and the earlier one gets late-bound wrappers.
- `perspective-ui.js` mixes DOM and sizing logic; separating it is part of B-001.3.

## Tests
`tests/e2e/` (editing, editor-controls, scenes, layers, picker, perspective, layout specs)
