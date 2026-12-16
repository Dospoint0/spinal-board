# src/editor/shortcut-help/
Responsible for: the keyboard-shortcut help (B-055): the list of every editor and configurer shortcut, kept as data in one place with the view(s) each group belongs to (B-076), and the popover at the right end of the bottom strip that shows the current view's groups.
Not responsible for: handling the shortcuts themselves (`../main.js` `onKeyDown`, `../stage/`, `../view-zoom/`, `../guide-tools/`, `../inspector/`, `../chrome/`, `../asset-configurer-dialog.js`, the configurer in `src/viewer/`), routing the "?" and Escape keys (`onKeyDown`), outside-click closing (`../chrome/`), markup and styles (owner).
How it works: `main.js` calls `createShortcutHelp(deps)`; the factory renders the `SHORTCUT_GROUPS` of its view (`groupsForContext`, "editor" by default) into the popover once. `onKeyDown` toggles it on "?" (after its typing, preview and picker guards) and closes it on Escape; the "?" button toggles it; `../chrome/` closes it on an outside click and on entering preview, like the Scenes popover. Nothing here imports `main.js`.

## Public interface (only `main.js` calls these; tests also call `groupsForContext`)
- `createShortcutHelp(deps)` in `shortcut-help.js` -> `{ close, toggle, wireControls }` (`close()` returns true when it was open)
- `deps`: `elements { button, panel, list }` (`#shortcut-help-btn`, `#shortcut-help-panel`, `#shortcut-help-list`), optional `context` (`"editor"` default or `"configurer"`)
- `groupsForContext(groups, context)` in `shortcut-help.js` -> the groups listed in that view (throws on an unknown context)

## Files
| File | Holds |
|---|---|
| `shortcuts.js` | `SHORTCUT_GROUPS`: every shortcut as `{ title, contexts, items: [{ keys, action }] }`; `SHORTCUT_CONTEXTS` (`"editor"`, `"configurer"`) |
| `shortcut-help.js` | `createShortcutHelp`: fill the popover, open/close/toggle, the button; `groupsForContext` |

## Depends on
`#shortcut-help-*` nodes in both editor pages; the existing `.multiselect` / `.multiselect-panel` / `.multiselect-options` classes.

## Gotchas
- PLACEHOLDER: not designed: the "?" button label, the list markup (native `<section>`/`<h3>`/`<dl>`/`<kbd>`), the grouping and all wording.
- The list is not generated from the handlers: when a shortcut is added or changed, update `shortcuts.js` too (the files are named in its header). A new group needs `contexts`; a group of editor keys that also work inside the configurer lists both views.
- B-076: the help only ever shows the "editor" view today. While the configurer dialog is open, "?" does not reach `onKeyDown` (the dialog stops keydown; `onKeyDown` ignores keys while it is open), and this popover sits outside the modal dialog, so it would be under it and inert. A configurer-view help needs its own popover inside the dialog (or a top-layer popover) created with `context: "configurer"`.
- While the bottom bar is hidden (H or its tab) the button stays hidden, but "?" still opens the popover on its own at the bottom-right (owner 2026-12-15; `style.css` `body.hide-bottom #shortcut-help-wrap:has(...)`).
- B-075 (owner 2026-12-16): the popover is wider and taller than the shared `.multiselect-panel` (`style.css` `#shortcut-help-panel`: `min(560px, 100vw - 16px)` wide, up to `min(720px, 100vh - 120px)` tall; PLACEHOLDER: not designed values); text size unchanged. A longer list still scrolls vertically.

## Tests
`tests/e2e/shortcut-help.spec.js` ("?", typing guard, Escape, outside click, button, strip size, "?" with the strip hidden, B-075 size at 1280x800 / 1600x900, B-076 per-view groups in Node and no configurer group in the editor); `editor-layout.spec.js` (button at the strip's right end, no extra height).
