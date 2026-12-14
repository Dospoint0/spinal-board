# src/editor/stage/
Responsible for: direct sprite editing on the stage: edit mode and the Edit button, edit overlays (remove button, resize handle, perspective warning box), pointer selection and click-animation press/release, edit-mode drag and resize, active-sprite keys (Delete/Backspace, arrow nudges, +/-), applying scale edits (`setSpriteScale`), and keeping locked sprites from being dragged, resized or nudged.
Not responsible for: the global shortcut router and its guards (`onKeyDown` in `../main.js`), preview and chrome (`../chrome/`), the perspective tool and aspect frame (`../guide-tools/`), the inspector's scale display (`../inspector/`), rendering (`src/runtime/`).
How it works: `main.js` calls `createStageInteraction(deps)` once, before `createGuideTools`, `createLayers` and `createInspector`, and keeps the result as `stageInteraction`. `stage.js` builds four parts into one `parts` object (read at call or wire time) and owns the edit state (`editMode`, `dragState`, `resizeState`) in one `state` object. Nothing here imports `main.js`.

## Public interface (only `main.js` calls these)
- `createStageInteraction(deps)` in `stage.js` -> `{ pinSprite, updateEditOverlays, removeOverlay, setEditMode, isEditMode, setSpriteScale, handleSpriteKey, wireControls }`
- `deps`: `scene`, `scaleControl`, `getActiveSprite()`, `getPerspective()` (late-bound to `../guide-tools/`), `syncControlsToActive()` (late-bound to `../inspector/`), `elements { stage, stageCanvas, editToggleBtn }`
- `pinSprite` and `updateEditOverlays` are also handed to `../guide-tools/` (perspective tool); `setSpriteScale` and `updateEditOverlays` to `../inspector/`.

## Files
| File | Holds |
|---|---|
| `stage.js` | `createStageInteraction` factory, edit state, `setEditMode`, `isEditMode`, `wireControls` |
| `sprite-layout.js` | `canvasSize`, `pinSprite`, `scaleActiveSprite` (keys), `setSpriteScale` (scale control) |
| `edit-overlays.js` | Overlay boxes: create, place/hide, remove; the resize handle starts a resize |
| `pointer-editing.js` | Canvas pointerdown (select, press, start drag), window pointermove/up/cancel/blur |
| `sprite-keys.js` | `handleSpriteKey`: delete, arrow nudge, +/- resize of the active sprite |

## Depends on
`src/runtime/` (`SceneController`: `spriteAtPoint`, `activateSprite`, `pressSprite`, `releaseSprite`, `removeSprite`, `persistStage`, `sprites`, `activeSpriteId`; the sprite record's `locked` flag (B-007a); also `scene.stageRenderer.resize/bringToFront` and `sprite.model.modelRect/layoutConfig/mirror`, not listed in the runtime interface), the perspective tool through `getPerspective()`.

## Performance
Nothing here runs per frame. `updateEditOverlays` runs on edits, pointer moves during a drag, resizes and scene events; idle pointer moves return before any work.

## Gotchas
- Pinned `fw`/`fh` exclude the multiplier in `scale` (see `src/runtime/SUMMARY.md`); `pinSprite` stores unscaled bounds, and keyboard resize clamps against `scale`.
- `cfg.x` is the camera centre: a mirrored sprite stores the reflected fraction and moves opposite the pointer.
- `wireControls` runs right after the window keydown listener in `wireEvents`; drag-end listeners come before the sprite-release ones (same order as before the split).
- `handleSpriteKey` assumes `onKeyDown`'s guards already ran (no field focused, no preview, picker closed).
- Lock rule: a `sprite.locked` sprite can be selected, but the edit-mode drag (`pointer-editing.js`), the resize handle (`edit-overlays.js`) and arrow / +/- keys (`sprite-keys.js`) start no edit; each checks at the start of the gesture. Delete, the scale control (`setSpriteScale`) and perspective auto-size are not blocked. Hidden sprites are never hit here because the editor's scene uses `applyHidden`.

## Tests
`tests/e2e/editing.spec.js` (edit mode, drag, Delete key), `editor-controls.spec.js` (Edit button, scaled drag keeps size, overlays), `basics.spec.js` and `playback.spec.js` (select and press), `perspective.spec.js` (warning boxes, Shift+Arrow, E key), `elements.spec.js` (locked sprite: real drag, resize handle, arrow and +/- keys blocked; unlocked: drag, handle and arrow move/resize it; hidden sprite not hit by a click).
