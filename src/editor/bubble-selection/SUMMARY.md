# src/editor/bubble-selection/
Responsible for: which speech-bubble element is selected in the editor (B-056): select, clear, and dropping a selection that no longer matches the scene.
Not responsible for: bubble data, look, flags or placement (`src/runtime/`), what the selection shows (right panel: `../panel-modes/` + `../inspector/`; rows: `../layers/`; stage box: `../stage/`).
How it works: `main.js` creates it right after the `SceneController`, before every factory, with an `onChange` that fans out to the panel modes, inspector, status strip, layers list and edit overlays. A selected bubble always belongs to the active sprite: `select(id)` activates the sprite first, and `sync()` (called by `main.js` on `activeChanged`, `spriteRemoved`, `bubbleElementsChanged` and after a scene load) drops the selection when another sprite is active or the bubble has no lines left. Nothing here imports `main.js`.

## Public interface (only `main.js` calls the factory; the result goes to other sub-modules)
- `createBubbleSelection({ scene, onChange })` in `bubble-selection.js` -> `{ selectedId(), select(spriteId) -> bool, clear(), sync() }`

## Files
| File | Holds |
|---|---|
| `bubble-selection.js` | The selection state and its four functions |

## Depends on
`src/runtime/` (`SceneController.bubbleElements`, `activateSprite`, `activeSpriteId`).

## Gotchas
- View state only: never saved; a reload starts with no bubble selected.
- `select` returns false (and changes nothing) for a sprite whose bubble has no lines: only bubbles with lines are elements.
- Selecting the sprite itself (stage click, element row) must call `clear()`; `activateSprite` on the already active sprite emits nothing.

## Tests
`tests/e2e/bubble-panel.spec.js`; test hook `window.__spineViewer.bubbles` (`select`, `selected`).
