# src/editor/stage/
Responsible for: direct sprite editing on the stage: edit mode and the Edit button, edit overlays (remove button, resize handle, perspective warning box), pointer selection and click-animation press/release, edit-mode drag, resize and corner-zone rotate (B-031b), active-sprite keys (Delete/Backspace, arrow nudges, +/-), applying scale edits (`setSpriteScale`), and keeping locked sprites from being dragged, resized, rotated or nudged; speech-bubble elements in edit mode (B-056: pinned while edit mode is on, picked by a click, dragged, resized from the corner handle of their edit box; no rotation).
Not responsible for: the global shortcut router and its guards (`onKeyDown` in `../main.js`), preview and chrome (`../chrome/`), the perspective tool and aspect frame (`../guide-tools/`), the inspector's scale display (`../inspector/`), rendering (`src/runtime/`).
How it works: `main.js` calls `createStageInteraction(deps)` once, before `createGuideTools`, `createLayers` and `createInspector`, and keeps the result as `stageInteraction`. `stage.js` builds six parts into one `parts` object (read at call or wire time) and owns the edit state (`editMode`, `dragState`, `resizeState`, `rotateState`, `bubbleState`) in one `state` object. Nothing here imports `main.js`.

## Public interface (only `main.js` calls these)
- `createStageInteraction(deps)` in `stage.js` -> `{ pinSprite, updateEditOverlays, removeOverlay, setEditMode, isEditMode, setSpriteScale, handleSpriteKey, wireControls }`
- `deps`: `scene`, `scaleControl`, `getActiveSprite()`, `getPerspective()` (late-bound to `../guide-tools/`), `syncControlsToActive()` (late-bound to `../inspector/`), `clientToStage(clientX, clientY)` (`../view-zoom/`), `bubbleSelection` (`selectedId`, `select`, `clear` from `../bubble-selection/`), `elements { stageContent, stageCanvas, editToggleBtn }` (`stageContent` is `#stage-content`; overlay boxes go there, in stage px)
- `pinSprite` and `updateEditOverlays` are also handed to `../guide-tools/` (perspective tool); `setSpriteScale` and `updateEditOverlays` to `../inspector/`.

## Files
| File | Holds |
|---|---|
| `stage.js` | `createStageInteraction` factory, edit state, `setEditMode`, `isEditMode`, `wireControls` |
| `sprite-layout.js` | `canvasSize`, `pinSprite`, `scaleActiveSprite` (keys), `setSpriteScale` (scale control) |
| `edit-overlays.js` | Overlay boxes: create, place/turn/hide, remove; the resize handle starts a resize |
| `pointer-editing.js` | Canvas pointerdown (rotate, select, press, start drag) and hover, window pointermove/up/cancel/blur |
| `rotate-handle.js` | Rotate zones just outside the active box's corners: hit test, cursor, rotate drag (Shift: 15° steps) |
| `sprite-keys.js` | `handleSpriteKey`: delete, arrow nudge, +/- resize of the active sprite (none while its bubble is selected) |
| `bubble-editing.js` | B-056 bubble elements: pick under a stage point, drag (`setBubblePlace`), corner-handle resize (`setSpriteBubbleLook` scale), the selected bubble's edit box |

## Depends on
`src/runtime/` (`SceneController`: `spriteAtPoint` (edit-mode selection), `spriteForPress` (Preview presses, B-061), `setSpriteRotation`, `activateSprite`, `pressSprite`, `releaseSprite`, `removeSprite`, `persistStage`, `sprites`, `activeSpriteId`, `relayout`, `bringSpriteToFront`; B-056 `pinBubbleElements`, `bubbleAtPoint`, `bubbleBox`, `setBubblePlace`, `setSpriteBubbleLook`, the bubble's `locked` field; the sprite record's `locked` flag (B-007a); `sprite.model.modelRect/layoutConfig/mirror/rotation` on `SpineModel`), the perspective tool through `getPerspective()`.

## Performance
Nothing here runs per frame. `updateEditOverlays` runs on edits, pointer moves during a drag, resizes and scene events; idle pointer moves return before any work, except over the canvas in edit mode, where one `modelRect` corner-zone test sets the rotate cursor.

## Gotchas
- Pinned `fw`/`fh` exclude the multiplier in `scale` (see `src/runtime/SUMMARY.md`); `pinSprite` stores unscaled bounds, and keyboard resize keeps the on-screen box (`fw`/`fh` × `scale`) at least 0.05 of the canvas.
- B-044: growing has no upper limit anywhere here, like the scale field (no limit) and slider (10×): +/- keys have no box cap and a resize-handle drag only limits shrinking (0.1× per drag). Perspective auto-sizing keeps its own 0.1–2× character scale (`src/guides/perspective.js` `CHAR_SCALE_MAX`).
- Pointer positions and drag/resize distances are stage px from `clientToStage` (view zoom and scroll undone), so a drag moves a sprite by the same scene amount at any zoom; never use raw `clientX` deltas.
- `cfg.x` is the on-screen box centre, mirrored or not (B-025; the runtime owns the mirror transform and the saved-file form), so drags and nudges need no mirror case.
- `wireControls` runs right after the window keydown listener in `wireEvents`; drag-end listeners come before the sprite-release ones (same order as before the split).
- `handleSpriteKey` assumes `onKeyDown`'s guards already ran (no field focused, no preview, picker closed).
- Warning-only boxes require active perspective auto-sizing; turning perspective off hides them without clearing sprite anchors.
- Rotation (B-031b): the edit box is CSS-rotated around its centre with the sprite (`modelRect` stays the unrotated box), so the resize handle and remove button turn too; `rotate-handle.js` turns the pointer back by the rotation before testing the zone (6–24 stage px outside a corner, up to 12 px back along its edges). The handle and button are elements above the canvas, so they win where they overlap a zone. `setSpriteRotation` persists on every move (~0.3 ms with 10 sprites); drag and resize persist on pointerup.
- Lock rule (B-007; group locks B-057/059/060): a locked sprite (`scene.isSpriteLocked(sprite)`: its own, its layer's or its category's lock; do not read `sprite.locked` here) can be selected, but the edit-mode drag (`pointer-editing.js`), the resize handle (`edit-overlays.js`), the rotate zones (no cursor, no rotation), arrow / +/- keys (`sprite-keys.js`, and `scaleActiveSprite`) and the scale control (`setSpriteScale`: slider, numeric field, perspective character scale) change nothing; a refused scale edit re-renders the control with the sprite's real value. Perspective auto-size skips it too (`../guide-tools/perspective/`). Delete and other inspector edits are not blocked. Hidden sprites are never hit here because the editor's scene uses `applyHidden`.
- B-056 bubbles: edit mode calls `scene.pinBubbleElements(true)` (off when leaving it, also for Preview). A press tries `bubbleAtPoint` before `spriteAtPoint` (PLACEHOLDER: not designed: bubble wins where it overlaps a sprite; bubbles are drawn above all sprites). `bubbleAtPoint` skips locked bubbles, so a locked bubble is selected only from its layer row; its box handle then resizes nothing. While a bubble is selected its sprite has no edit box, no rotate zones and takes no stage keys. The bubble box follows `bubbleBox` on edits and scene events (a frame later, via `requestAnimationFrame`), not per frame, so a bubble that follows an animated bone can drift from its box until the next update. Each drag move persists (`setBubblePlace`), like rotation.

## Tests
`tests/e2e/bubble-panel.spec.js` (B-056: pinning in Edit mode, stage pick, drag, corner resize, locked bubble, sprite click deselects, reload), `tests/e2e/editing.spec.js` (edit mode, drag, Delete key), `zoom.spec.js` (drag at 200% vs 100%, edit box while zoomed), `editor-controls.spec.js` (Edit button, scaled drag keeps size, overlays, mirrored drag/nudge direction B-025, + key and resize handle past 5× B-044), `basics.spec.js` and `playback.spec.js` (select and press), `perspective.spec.js` (warning boxes, Shift+Arrow, E key), `elements.spec.js` (locked sprite: real drag, resize handle, arrow and +/- keys, scale slider and numeric field blocked; unlocked: drag, handle, arrow and scale controls change it; hidden sprite not hit by a click), `rotate-handle.spec.js` (corner-zone cursor and rotate drag, Shift snap, locked, 200 % zoom, resize handle and remove button keep priority).
