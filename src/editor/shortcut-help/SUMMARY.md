# src/editor/shortcut-help/
Responsible for: the keyboard-shortcut help (B-055): the list of every editor and configurer shortcut, kept as data in one place with the view(s) each group belongs to (B-076), the popover at the right end of the bottom strip (editor view) and the configurer view's popover inside the configurer dialog (B-076).
Not responsible for: handling the shortcuts themselves (`../main.js` `onKeyDown`, `../stage/`, `../view-zoom/`, `../guide-tools/`, `../inspector/`, `../chrome/`, `../asset-configurer-dialog.js`, the configurer in `src/viewer/`), routing the "?" and Escape keys (`onKeyDown`; in the configurer `../asset-configurer-dialog.js`), outside-click closing (`../chrome/`), markup and styles (owner).
How it works: `main.js` calls `createShortcutHelp(deps)`; the factory renders the `SHORTCUT_GROUPS` of its view (`groupsForContext`, "editor" by default) into the popover once. `onKeyDown` toggles it on "?" (after its typing, preview and picker guards) and closes it on Escape; the "?" button toggles it; `../chrome/` closes it on an outside click and on entering preview, like the Scenes popover. For the configurer view `main.js` builds a second popover inside the dialog (`buildHelpPanel`) and a second `createShortcutHelp` with `context: "configurer"` and no button; the dialog host toggles it on "?" and closes it on Escape and on close. Nothing here imports `main.js`.

## Public interface (only `main.js` calls these; tests also call `groupsForContext`)
- `createShortcutHelp(deps)` in `shortcut-help.js` -> `{ close, toggle, wireControls }` (`close()` returns true when it was open)
- `deps`: `elements { button?, panel, list }` (`#shortcut-help-btn`, `#shortcut-help-panel`, `#shortcut-help-list`; no button for the configurer help), optional `context` (`"editor"` default or `"configurer"`)
- `buildHelpPanel(container, id)` in `shortcut-help.js` -> `{ panel, list }`: the same markup/classes as `#shortcut-help-panel`, appended hidden (configurer dialog: `#asset-configurer-shortcut-help`)
- `groupsForContext(groups, context)` in `shortcut-help.js` -> the groups listed in that view (throws on an unknown context)

## Files
| File | Holds |
|---|---|
| `shortcuts.js` | `SHORTCUT_GROUPS`: every shortcut as `{ title, contexts, items: [{ keys, action }] }`; `SHORTCUT_CONTEXTS` (`"editor"`, `"configurer"`) |
| `shortcut-help.js` | `createShortcutHelp`: fill the popover, open/close/toggle, the button; `buildHelpPanel`; `groupsForContext` |

## Depends on
`#shortcut-help-*` nodes in both editor pages; the existing `.multiselect` / `.multiselect-panel` / `.multiselect-options` classes.

## Gotchas
- PLACEHOLDER: not designed: the "?" button label, the list markup (native `<section>`/`<h3>`/`<dl>`/`<kbd>`), the grouping and all wording.
- The list is not generated from the handlers: when a shortcut is added or changed, update `shortcuts.js` too (the files are named in its header). A new group needs `contexts`; a group of editor keys that also work inside the configurer lists both views.
- B-076: while the configurer dialog is open, "?" does not reach `onKeyDown` (the dialog stops keydown) and the strip's popover is outside the modal dialog (under it, inert). So the configurer view has its own popover inside the dialog; `../asset-configurer-dialog.js` routes "?" (not while typing) and Escape from a window capture listener, so the open help takes the first Escape before the configurer's own Escape handlers (part box, pickers, step menu) and the dialog's cancel. Keyboard only (no "?" button in the dialog; PLACEHOLDER: not designed, as is its bottom-right placement in `style.css`).
- The "Asset configurer" group mirrors handlers in `src/viewer/` (part-selection, animation-combobox, animation-list, action-steps-editor, action-step-row, hitbox-overlay, preview-navigation); check them when the configurer's keys change.
- While the bottom bar is hidden (H or its tab) the button stays hidden, but "?" still opens the popover on its own at the bottom-right (owner 2026-12-15; `style.css` `body.hide-bottom #shortcut-help-wrap:has(...)`).
- B-075 (owner 2026-12-16): the popover is wider and taller than the shared `.multiselect-panel` (`style.css` `#shortcut-help-panel`: `min(560px, 100vw - 16px)` wide, up to `min(720px, 100vh - 120px)` tall; PLACEHOLDER: not designed values); text size unchanged. A longer list still scrolls vertically.

## Tests
`tests/e2e/shortcut-help.spec.js` ("?", typing guard, Escape, outside click, button, strip size, "?" with the strip hidden, B-075 size at 1280x800 / 1600x900, B-076 per-view groups in Node, no configurer group in the editor, and the configurer help: only its group, typing guard, Escape order, hidden after close); `editor-layout.spec.js` (button at the strip's right end, no extra height).
