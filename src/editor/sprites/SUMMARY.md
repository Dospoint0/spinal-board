# src/editor/sprites/
Responsible for: which characters are on the stage: adding/removing from a picker card, changing the active sprite's character, `selectCharacter` (test hook), the "Sprites n/max" counter, the empty-stage card (what to do next for the library state), and the Add character, Character, Reset and Reset edits buttons.
Not responsible for: the picker UI and library switching (`../picker/`), sprite loading and the stage snapshot (`SceneController` in `src/runtime/`), editing a sprite on the stage (`../stage/`), its settings (`../inspector/`).
How it works: `main.js` calls `createSprites(deps)` after the picker and scenes factories and keeps the result as `sprites`; the picker reaches it through late-bound wrappers. `main.js` calls `updateSpriteCounter` on `spriteAdded`/`spriteRemoved`. Nothing here imports `main.js`.

## Public interface (only `main.js` calls these)
- `createSprites(deps)` in `sprites.js` -> `{ changeActiveSpriteCharacter, toggleSprite, selectCharacter, updateSpriteCounter, updateStageEmpty, rebuildStageEmpty, wireControls }`
- `deps`: `scene`, `charactersById`, `browserMode`, `getLibrary()`, `getCharacters()`, `getFolderNeedsPermission()`, `getLibraryRestoreError()`, `getLoadingScene()` (state owned by `main.js`), `picker` (`../picker/` result), `scenes` (`../scenes/` result), `elements { characterCount, stageEmpty, statusEl, addCharBtn, characterBtn, resetBtn, resetEditsBtn }`
- `changeActiveSpriteCharacter`, `toggleSprite`, `rebuildStageEmpty` go to `../picker/`; `updateStageEmpty` to `../chrome/` (preview).

## Files
| File | Holds |
|---|---|
| `sprites.js` | `createSprites` factory, add/remove/change/select, counter, button wiring |
| `empty-stage.js` | Empty-stage card (welcome, library not found, reconnect, empty stage) |

## Depends on
`src/runtime/` (`MAX_SPRITES`, `defaultVariant`; `SceneController` sprite methods), `src/library/` (`BUNDLED_CHARACTERS` in `bundled-library.js`), `../picker/` and `../scenes/` through deps.

## Gotchas
- One instance per character: changing to a character already on stage is refused and the picker stays in change mode.
- Live2D Cubism 2 entries are listed but never added (`isUnsupportedLive2d`).
- The empty-stage card is built once per "library has items" kind (`data-library-has-items`); `rebuildStageEmpty` forces a rebuild after a library switch.
- Reset is ignored while a scene is being applied (`loadingScene`).

## Tests
`tests/e2e/stage.spec.js` (30-sprite cap), `picker.spec.js`, `library.spec.js` and `browser.spec.js` (empty-stage card), `editing.spec.js` (Reset edits), `degradation.spec.js`, `playback.spec.js`, `scenes.spec.js` (`selectCharacter`).
