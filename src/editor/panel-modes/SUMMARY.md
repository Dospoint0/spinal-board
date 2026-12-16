# src/editor/panel-modes/
Responsible for: the context-based right panel (B-039, owner D2; B-056): which panel part shows for the selection context (nothing → background + "Select an item to begin editing"; sprite → asset settings; background → background panel; bubble → bubble panel `#bubble-panel`), and the Asset/Background switch.
Not responsible for: the contents of each part (asset settings and bubble panel: `../inspector/`; background and volume controls: `../scene-settings/`; layers: `../layers/`), which bubble is selected (`../bubble-selection/`), panel collapse and tabs (`../chrome/`), markup and styles (owner).
How it works: `main.js` calls `createPanelModes(deps)` after the export controls and calls `sync()` on `activeChanged`, on bubble selection changes and at boot. `currentContext()` maps the selection (and the switch) to a key of `PANEL_CONTEXTS`; each entry names the panel to show, whether the empty message and the switch show. A selected bubble wins over the sprite context and hides the switch. A newly selected asset opens in the sprite context; the switch moves between sprite and background while it stays selected. Nothing here imports `main.js`.

## Public interface (only `main.js` calls these)
- `createPanelModes(deps)` in `panel-modes.js` -> `{ sync, setBackgroundMode, isBackgroundShown, wireControls }` (`isBackgroundShown` is handed late-bound to `../scene-settings/` for the backdrop drag)
- `deps`: `getActiveSprite()`, `getSelectedBubble()` (sprite id or null), `elements { modeSwitch, modeAssetBtn, modeBackgroundBtn, backgroundPanel, panelEmpty, panelContent, bubblePanel }`

## Files
| File | Holds |
|---|---|
| `panel-modes.js` | `PANEL_CONTEXTS` table, `createPanelModes`: context, `sync`, the switch buttons |

## Depends on
`#appearance-mode`, `#mode-asset`, `#mode-background`, `#background-panel`, `#panel-empty`, `#panel-content`, `#bubble-panel` (both editor pages). No scene data, no storage.

## Gotchas
- Adding a context: one `PANEL_CONTEXTS` line, its element in `panels`, and the branch in `currentContext()` that reaches it.
- This module is the only writer of the `hidden` class on `#panel-empty`, `#panel-content`, `#background-panel` and `#bubble-panel`; the inspector only refreshes values.
- The context is not saved; the switch resets to the sprite context on every selection change. Only the Background switch unlocks the backdrop drag (owner 2026-12-15); with nothing selected the background panel shows but the backdrop stays locked (`../scene-settings/` checks the selection too).
- PLACEHOLDER: not designed: the switch (`#appearance-mode`, labels "Asset" / "Background").

## Tests
`tests/e2e/editor-layout.spec.js` (modes, empty message), `tests/e2e/bubble-panel.spec.js` (bubble context); other specs reach background controls through `selectBackground`/`showBackgroundPanel` in `tests/e2e/helpers.js`.
