# src/editor/chrome/
Responsible for: editor chrome: screen layouts and the panel tabs (top bar, bottom bar, settings panel, remembered per layout), the settings panel's close/open buttons, the H "hide all" toggle, fullscreen preview and its button, closing the popovers (scenes, shortcut help) on an outside click and on entering preview (the layers list is docked since B-039), refitting the stage on window/stage resize, the status toast, and the site controls (theme and sound toggles, credits and disclaimer dialogs).
Not responsible for: the shortcut router (`onKeyDown` in `../main.js`, which calls `setPreview` and `toggleAllUiParts`), the popovers' own contents and toggle buttons (`../scenes/`, `../shortcut-help/`), sound playback (`../sfx.js`), styles and markup (owner-only).
How it works: `main.js` calls `createChrome(deps)` last, because it calls into most other sub-modules, and keeps the result as `chrome`. `chrome.js` builds two parts (`layout-tabs.js`, `preview.js`) into one `parts` object and uses the plain functions in `status-toast.js` and `site-chrome.js`. Nothing here imports `main.js`.

## Public interface (only `main.js` calls these)
- `createChrome(deps)` in `chrome.js` -> `{ setPreview, toggleAllUiParts, restorePanelState, initSiteControls, wireControls, wireStageResize }`
- `deps`: `scene`, factory results `stageInteraction` (`../stage/`), `guideTools` (`../guide-tools/`), `inspector` (`stopBubblePlacement`), `picker` (`closePicker`, `fitPickerStrips`), `sprites` (`updateStageEmpty`), `viewZoom` (`applyView`, `../view-zoom/`), `elements { stage, statusEl, previewBtn, previewHint, panelToggle, panelOpen, popovers }` (`popovers`: `#scenes-panel`, `#shortcut-help-panel`)
- `setPreview` also reaches `../inspector/` through a late-bound wrapper in `main.js`.

## Files
| File | Holds |
|---|---|
| `chrome.js` | `createChrome` factory, boot steps, panel/popover/preview wiring, stage refit on resize |
| `layout-tabs.js` | Layouts (desktop/portrait/landscape), panel tabs, CSS chrome metrics |
| `preview.js` | `setPreview`: enter/leave preview |
| `status-toast.js` | `initStatusToast`: flash the status line per message |
| `site-chrome.js` | Theme toggle, sound toggle, credits dialog, disclaimer dialog (plain exported functions) |

## Depends on
`src/runtime/` (`SceneController.relayout`), `../sfx.js` (`isSfxOn`, `setSfxOn`), localStorage keys `spinalBoard.uiTabs`, `spineViewer.panelCollapsed`, `spinalBoard.theme`, `spinalBoard.disclaimerSeen`.

## Gotchas
- Listener order matters: `wireControls` adds the document click (popover closing) at its old spot after `layers.wireControls`; `wireStageResize` runs last in `wireEvents`; `initSiteControls` runs after `initSound` (the credits dialog adds a document keydown listener).
- A popover's toggle button must stop its click's propagation, or the document click closes the popover it just opened.
- B-045: the sound toggle's label is a fixed ♪ (U+266A) in the markup, which only Press Start 2P (`--font-head`) has, so `.sfx-toggle` uses that font; on/off is `aria-pressed` only, the name is `aria-label="Sound effects"`.
- `restorePanelState` must run after `guideTools.restoreGuides` and before `guideTools.initPerspectiveTool` (boot order).
- Layout media queries must match the `@media` blocks at the end of `style.css`.
- Entering preview leaves edit mode and bubble placement first; leaving it redraws overlays. `setPreview` calls `viewZoom.applyView()` after toggling `body.preview`: preview shows 100%, leaving it restores the zoom.

## Tests
`tests/e2e/layout.spec.js` (layouts, tabs, panel buttons), `disclaimer.spec.js` (disclaimer, credits, theme), `basics.spec.js`, `editing.spec.js`, `bubbles.spec.js` (preview), `editor-layout.spec.js` (sound toggle ♪, font, name, aria-pressed), `shortcut-help.spec.js` (outside click closes the help popover).
