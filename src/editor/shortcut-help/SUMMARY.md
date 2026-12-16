# src/editor/shortcut-help/
Responsible for: the keyboard-shortcut help (B-055): the list of every editor shortcut, kept as data in one place, and the popover at the right end of the bottom strip that shows it.
Not responsible for: handling the shortcuts themselves (`../main.js` `onKeyDown`, `../stage/`, `../view-zoom/`, `../guide-tools/`, `../inspector/`, `../chrome/`, the configurer in `src/viewer/`), routing the "?" and Escape keys (`onKeyDown`), outside-click closing (`../chrome/`), markup and styles (owner).
How it works: `main.js` calls `createShortcutHelp(deps)`; the factory renders `SHORTCUT_GROUPS` into the popover once. `onKeyDown` toggles it on "?" (after its typing, preview and picker guards) and closes it on Escape; the "?" button toggles it; `../chrome/` closes it on an outside click and on entering preview, like the Scenes popover. Nothing here imports `main.js`.

## Public interface (only `main.js` calls these)
- `createShortcutHelp(deps)` in `shortcut-help.js` -> `{ close, toggle, wireControls }` (`close()` returns true when it was open)
- `deps`: `elements { button, panel, list }` (`#shortcut-help-btn`, `#shortcut-help-panel`, `#shortcut-help-list`)

## Files
| File | Holds |
|---|---|
| `shortcuts.js` | `SHORTCUT_GROUPS`: every editor shortcut as `{ title, items: [{ keys, action }] }` |
| `shortcut-help.js` | `createShortcutHelp`: fill the popover, open/close/toggle, the button |

## Depends on
`#shortcut-help-*` nodes in both editor pages; the existing `.multiselect` / `.multiselect-panel` / `.multiselect-options` classes.

## Gotchas
- PLACEHOLDER: not designed: the "?" button label, the list markup (native `<section>`/`<h3>`/`<dl>`/`<kbd>`), the grouping and all wording.
- The list is not generated from the handlers: when a shortcut is added or changed, update `shortcuts.js` too (the files are named in its header).
- While the bottom bar is hidden (H or its tab) the button stays hidden, but "?" still opens the popover on its own at the bottom-right (owner 2026-12-15; `style.css` `body.hide-bottom #shortcut-help-wrap:has(...)`).
- B-075 (owner 2026-12-16): the popover is wider and taller than the shared `.multiselect-panel` (`style.css` `#shortcut-help-panel`: `min(560px, 100vw - 16px)` wide, up to `min(720px, 100vh - 120px)` tall; PLACEHOLDER: not designed values); text size unchanged. A longer list still scrolls vertically.

## Tests
`tests/e2e/shortcut-help.spec.js` ("?", typing guard, Escape, outside click, button, strip size, "?" with the strip hidden, B-075 size at 1280x800 / 1600x900); `editor-layout.spec.js` (button at the strip's right end, no extra height).
