# src/editor/status-strip/
Responsible for: the bottom strip's read-outs (B-039, owner D1): selected element name, its layer, target aspect with this screen's resolution, and key hints for the current mode.
Not responsible for: the sprite count `#character-count` (`../sprites/`), the status line `#status` (status messages from every module; toast in `../chrome/`), zoom (`../view-zoom/`), the Guides button (`../guide-tools/`), the "?" shortcut help at the strip's right end (`../shortcut-help/`), markup and styles (owner).
How it works: `main.js` calls `createStatusStrip(deps)` and calls `update()` on sprite add/remove, `activeChanged`, `layersChanged` and at boot; `wireControls` also refreshes after any click, key release, aspect change and window resize (cheap: a few text writes, skipped when unchanged). Nothing here imports `main.js`.

## Public interface (only `main.js` calls these)
- `createStatusStrip(deps)` in `status-strip.js` -> `{ update, wireControls }`
- `deps`: `scene` (`layers`), `charactersById`, `getActiveSprite()`, `isEditMode()` (`../stage/`), `guidesSelect`, `elements { selected, layer, aspect, hints }`

## Files
| File | Holds |
|---|---|
| `status-strip.js` | `createStatusStrip`: read-out texts and refresh wiring |

## Depends on
`#strip-selected`, `#strip-layer`, `#strip-aspect`, `#strip-hints`, `#guides-select` (both editor pages); `window.screen` and `devicePixelRatio` for the resolution.

## Gotchas
- PLACEHOLDER: not designed: all wording (labels, separators, hint texts).
- Empty read-outs are hidden by CSS (`.strip-readout:empty`); on desktop the strip stays one row and long texts end in an ellipsis, so the stage height never changes with a message.

## Tests
`tests/e2e/editor-layout.spec.js` (read-outs follow selection, layer, aspect, count and edit mode; one-row strip).
