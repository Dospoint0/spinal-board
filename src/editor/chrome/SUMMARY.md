# src/editor/chrome/
Responsible for: editor chrome: screen layouts and the panel tabs (top bar, bottom bar, settings panel, remembered per layout), the settings panel's close/open buttons, the H "hide all" toggle, fullscreen preview and its button, the top bar's overflow menu (B-067: controls that do not fit on one row move into a "More" popover), closing the popovers (scenes, shortcut help, top-bar overflow) on an outside click and on entering preview (the layers list is docked since B-039), refitting the stage on window/stage resize, the status toast, and the site controls (theme and sound toggles, credits and disclaimer dialogs).
Not responsible for: the shortcut router (`onKeyDown` in `../main.js`, which calls `setPreview` and `toggleAllUiParts`), the popovers' own contents and toggle buttons (`../scenes/`, `../shortcut-help/`), sound playback (`../sfx.js`), styles and markup (owner-only).
How it works: `main.js` calls `createChrome(deps)` last, because it calls into most other sub-modules, and keeps the result as `chrome`. `chrome.js` builds three parts (`layout-tabs.js`, `preview.js`, `top-bar-overflow.js`) into one `parts` object and uses the plain functions in `status-toast.js` and `site-chrome.js`. Nothing here imports `main.js`.

## Public interface (only `main.js` calls these)
- `createChrome(deps)` in `chrome.js` -> `{ setPreview, toggleAllUiParts, closeTopBarOverflow, restorePanelState, initSiteControls, wireControls, wireStageResize }` (`closeTopBarOverflow` -> true if it was open; main.js's Escape)
- `deps`: `scene`, factory results `stageInteraction` (`../stage/`), `guideTools` (`../guide-tools/`), `inspector` (`stopBubblePlacement`), `picker` (`closePicker`, `fitPickerStrips`), `sprites` (`updateStageEmpty`), `viewZoom` (`applyView`, `../view-zoom/`), `elements { stage, statusEl, previewBtn, previewHint, panelToggle, panelOpen, popovers, topBarOverflow }` (`popovers`: `#scenes-panel`, `#shortcut-help-panel`, `#top-bar-more-panel`; `topBarOverflow`: `{ bar, wrap, button, panel, list }` = `#top-bar`, `#top-bar-more-wrap`, `-btn`, `-panel`, `-list`)
- `setPreview` also reaches `../inspector/` through a late-bound wrapper in `main.js`.

## Files
| File | Holds |
|---|---|
| `chrome.js` | `createChrome` factory, boot steps, panel/popover/preview wiring, stage refit on resize |
| `layout-tabs.js` | Layouts (desktop/portrait/landscape), panel tabs, CSS chrome metrics |
| `preview.js` | `setPreview`: enter/leave preview |
| `top-bar-overflow.js` | B-067 overflow menu: move the top-bar controls that do not fit (desktop layout) into the "More" popover and back |
| `status-toast.js` | `initStatusToast`: flash the status line per message |
| `site-chrome.js` | Theme toggle, sound toggle, credits dialog, disclaimer dialog (plain exported functions) |

## Depends on
`src/runtime/` (`SceneController.relayout`), `../sfx.js` (`isSfxOn`, `setSfxOn`), localStorage keys `spinalBoard.uiTabs`, `spineViewer.panelCollapsed`, `spinalBoard.theme`, `spinalBoard.disclaimerSeen`.

## Gotchas
- Escape closes one thing at a time (owner 2026-12-15): the Credits dialog's Escape listener (on `document`) stops propagation so `main.js` `onKeyDown` (on `window`) doesn't also close the More menu.
- Listener order matters: `wireControls` adds the document click (popover closing) at its old spot after `layers.wireControls`; `wireStageResize` runs last in `wireEvents`; `initSiteControls` runs after `initSound` (the credits dialog adds a document keydown listener).
- A popover's toggle button must stop its click's propagation, or the document click closes the popover it just opened.
- B-045: the sound toggle's label is a fixed ♪ (U+266A) in the markup, which only Press Start 2P (`--font-head`) has, so `.sfx-toggle` uses that font; on/off is `aria-pressed` only, the name is `aria-label="Sound effects"`.
- `restorePanelState` must run after `guideTools.restoreGuides` and before `guideTools.initPerspectiveTool` (boot order).
- View switches refit More even if all changing buttons are hidden inside the closed popover. Only rendered controls move into More.
- B-067: the overflow menu moves the existing controls (never clones), so ids, listeners and Theme/Sound state stay; it refits from a ResizeObserver on the bar and each control (window resize, layout switch, label changes) on the next frame. Compact layouts keep their scrolling bar (no menu). `Design (owner 2026-12-16: the former placeholder is final)`: trigger label/look and menu layout.
- Layout media queries must match the `@media` blocks at the end of `style.css`.
- Entering preview leaves edit mode and bubble placement first; leaving it redraws overlays. `setPreview` calls `viewZoom.applyView()` after toggling `body.preview`: preview shows 100%, leaving it restores the zoom.

## Tests
`tests/e2e/layout.spec.js` (layouts, tabs, panel buttons), `disclaimer.spec.js` (disclaimer, credits, theme), `basics.spec.js`, `editing.spec.js`, `bubbles.spec.js` (preview), `editor-layout.spec.js` (sound toggle ♪, font, name, aria-pressed), `shortcut-help.spec.js` (outside click closes the help popover), `editor-layout.spec.js` B-067 (one-row bar at 1280 px, More menu controls, Escape/outside click).
