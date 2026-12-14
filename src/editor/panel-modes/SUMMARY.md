# src/editor/panel-modes/
Responsible for: which parts of the right panel show (B-039, owner D2): the appearance panel in asset or background mode, the Asset/Background switch, and the "Select an item to begin editing" message.
Not responsible for: the contents of each part (asset settings: `../inspector/`; background and volume controls: `../scene-settings/`; layers: `../layers/`), panel collapse and tabs (`../chrome/`), markup and styles (owner).
How it works: `main.js` calls `createPanelModes(deps)` after the export controls and calls `sync()` on `activeChanged` and at boot. With no selection the background panel and the empty message show and the switch hides. A newly selected asset opens in asset mode; the switch moves between asset and background while it stays selected. Nothing here imports `main.js`.

## Public interface (only `main.js` calls these)
- `createPanelModes(deps)` in `panel-modes.js` -> `{ sync, setBackgroundMode, isBackgroundShown, wireControls }` (`isBackgroundShown` is handed late-bound to `../scene-settings/` for the backdrop drag)
- `deps`: `getActiveSprite()`, `elements { modeSwitch, modeAssetBtn, modeBackgroundBtn, backgroundPanel, panelEmpty, panelContent }`

## Files
| File | Holds |
|---|---|
| `panel-modes.js` | `createPanelModes`: mode state, `sync`, the switch buttons |

## Depends on
`#appearance-mode`, `#mode-asset`, `#mode-background`, `#background-panel`, `#panel-empty`, `#panel-content` (both editor pages). No scene data, no storage.

## Gotchas
- This module is the only writer of the `hidden` class on `#panel-empty`, `#panel-content` and `#background-panel`; the inspector only refreshes values.
- The mode is not saved; it resets to asset on every selection change.
- PLACEHOLDER: not designed: the switch (`#appearance-mode`, labels "Asset" / "Background").

## Tests
`tests/e2e/editor-layout.spec.js` (modes, empty message); other specs reach background controls through `selectBackground`/`showBackgroundPanel` in `tests/e2e/helpers.js`.
