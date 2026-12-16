# src/viewer/
Responsible for: the shared standalone and embedded single-asset preview, Spine asset drafts, replayable PNG edit tools, and view-only preview navigation and part finding.
Not responsible for: editing scenes, writing files, authorizing destinations, or owning the editor's embedding lifecycle.
How it works: both hosts mount `createAssetConfigurer`; standalone adds file/folder/drop controls. An isolated, non-persisting `SceneController` previews the requested variant. A tools field left of the stage picks one pointer tool (Interact default); the configurer keeps colour, slot defaults, hitboxes and action drafts in memory while mounted, and hands them to an embedded host that passes callbacks.

## Public interface (other modules may call only these)
- `createAssetConfigurer({ host, saveAdapter? })` -> `element`, `bar`, `tools`, `showCharacter(character|null, { variantId, animation, draftKey, imageEdits, onImageEdits, spineEdits, onSpineEdits, colour, onColour, onFileSaved, onFileUndone, bubble, onBubble } = {})`, `setMessage`, `inspect()`, `drawnPixels()`, `getSaveData()`, `markSaved(id, hash)`, `setActiveBaseline(hash)`, `dispose()`. The host supplies a library entry with resolved URLs; a save adapter with modes adds the save controls.
- `showCharacter`: default variant unless one is given (a missing explicit one does not fall back); null unloads but keeps drafts. `draftKey` defaults to library ID + exact variant. Embedded per-sprite edits (B-052): a PNG starts from `imageEdits`, accepted edits call `onImageEdits(list)`; a Spine draft starts from `spineEdits` (companion v2 or null), each accepted change calls `onSpineEdits(companion)`; tint starts from `colour` ("#rrggbb"|null), each settled change (`change` event) calls `onColour(hex)`. All return `Promise<boolean>`; false/throw reverts the preview. Passing a callback makes the seed value (absent = none) win over the retained draft. `onFileSaved()` runs after an in-place PNG or Spine save; `onFileUndone()` after that save is undone (B-064). B-056: `onBubble(settings|null)` adds the Speech bubble menu (any asset kind, last); `bubble` (the opening sprite's settings or null) seeds it, nothing is kept as a draft; same accept/revert contract.
- `viewer-page.js` is the standalone entry; `window.__spinalViewer` = `{ ready, inspect, drawnPixels, showOpened(options), getSaveData, markSaved }` (diagnostics; `showOpened` re-shows the last asset with host options).

## Files
| File | Holds |
|---|---|
| `viewer-page.js`, `asset-open.js` | Standalone page mount; file/folder buttons and drop via browser library files |
| `asset-configurer.js` | Single-asset lifecycle, exact variant selection, layout and status bridge |
| `pointer-tools.js` | Tools field (vertical strip, owner 2026-12-15): Draw hitboxes, Select parts, Pan, Interact (exactly one active) |
| `preview-transform.js`, `preview-navigation.js` | Zoom/rotate inputs and pan/pointer-anchored zoom maths; Pan drag and wheel gestures |
| `preview-tools.js`, `animation-select.js`, `background-toggle.js` | Per-asset tool sections in D4 order; animation select; background |
| `asset-drafts.js`, `spine-draft-data.js`, `asset-baseline.js` | Draft identity; validated companion edits; source SHA-256 baselines |
| `colour-draft.js` | Spine tint kept by draft key, or seeded/committed by a host |
| `bubble-menu.js` | Host-only Speech bubble menu (B-056): shape, theme, lines, order, size, duration, anchor bone, preview on the configurer's preview |
| `spine-authoring.js`, `hitbox-drawing.js` | Companion draft coordination and the Spine Reset button (B-066); Draw hitboxes lifecycle and tool switching |
| `spine-part-controls.js`, `name-filter.js` | Slot list; text filter |
| `part-finder.js`, `part-selection.js` | Combined box/animation/text part filters and picking; the click/box gesture |
| `hitbox-controls.js`, `hitbox-overlay.js`, `hitbox-gesture.js` | Hitbox forms, bone-following SVG and capture, bone-local shapes |
| `action-steps-editor.js`, `action-step-row.js` | Inline action steps, action Loop and End idle, reorder, clipboard/apply-to-all, Play |
| `png-authoring.js`, `png-tool-controls.js`, `png-export.js` | PNG edit lists, native forms, baked export |
| `save-controls.js`, `standalone-save.js` | Save/undo controls for a host adapter; standalone folder/ZIP adapter |

## Depends on
`src/runtime/` (preview, bubble settings lists `BUBBLE_SHAPES/THEMES/SIZES` and `setSpriteBubble`/`showSpriteBubble`/`spriteBones` on the preview scene, part queries `slotsAtPoint`/`slotsInRect`/`animationParts`/`slotBone`, companion validation, PNG replay, asset URLs), `src/pixel-editing/`, `src/drawing/`, `src/library/`, `src/export/` (`storedZip`).

## Gotchas
- Open controls are standalone-only (they own the local asset source and its Blob URLs). A Spine asset needs skeleton, atlas and textures together; a multi-asset folder opens the first scanner result.
- `inspect()`: `zoom` (%), `rotation`, `centre` ({x, y} canvas fractions), `tool`, `colour`, `png` `{ size, edits }`, `spine` (validated companion, draft or null, selected trigger). Zoom, pan and the tool reset on asset switch/unload; they are never drafts.
- Tools: only Interact auditions (click a drafted region); Draw hitboxes arms the form (the Draw button selects it) and returns to the previous tool after a shape or cancel; Pan drags; wheel zooms with any tool. A selection box takes the first Escape (document capture) so an embedding dialog stays open.
- Filters only hide entries: hidden slots keep their draft, the chosen bone stays listed. Box ∩ animation switch (`moved` slots/bones) ∩ text. Hooks: `data-viewer-spine-parts-filter`, `data-viewer-bone-filter`, `data-viewer-animation-parts`, `data-viewer-part-box`, `data-viewer-pointer-tool`; a picked row has `aria-current="true"`.
- PNG coordinates are image pixels after the previous op; originals never change. Hitboxes are drawn in stage px and saved bone-local; Alt smooths freehand.
- Action menus are manual popovers (Chromium light-dismisses auto ones on the opening right-button release). Copy/paste and apply-to-all carry the whole action: steps, Loop and End idle (owner 2026-12-15). Play over a running looping set replaces it (like a stage click); a looping Play shows Playing until replaced, the animation changes or the asset unloads.
- Fresh Spine drafts wait for a declared companion to settle; v2 files omit an absent `defaultAction`. Standalone uses each open's fresh entry as `draftKey`, so same-named files never share drafts.
- `getSaveData()` returns only explicit drafts plus the source SHA-256 baseline; `markSaved`/`setActiveBaseline` move that baseline after a write or undo. In-place PNG saves clear the originating sprite's edit list; separate-folder saves don't. The preview must then call `reloadFileImage` too: replay starts from the pixels decoded at load, so without it the preview shows the old file with no edits (B-070). Undoing that save does the reverse on the preview (B-073): `reloadFileImage`, then the pre-save list the preview kept at `markSaved` (none if the asset was reopened since); otherwise later preview edits build on the saved bytes.
- Drafts sent to `onSpineEdits` are normalized (absent `defaultAction` is `null`); `spineEdits` accepts that or v2 file form. An invalid `spineEdits` opens as none. After an in-place Spine save the preview keeps the (now saved) draft; the host clears the sprite's copy in `onFileSaved`. Reset (after the Spine sections, like the PNG reset; disabled without a draft) calls `onSpineEdits(null)` and drops the draft only if accepted; a refusal shows "Edit not applied". Standalone, it just drops the in-memory draft.
- B-056: each tool section on the right side (`[data-viewer-tools]`) is a collapsible menu: `<details data-viewer-tool open>` with its `<h2>` heading in `<summary>`. The menus are reused while the configurer is mounted, so a collapsed menu stays collapsed until the page reloads (never saved). Reset buttons and the PNG status stay outside the menus; save controls are in the top bar.
- B-056 Speech bubble menu: absent standalone (no `onBubble`). Preview pops the bubble on the configurer's own preview; the preview sprite carries the seeded `place` only so it sits like the stage one. The host keeps the on-stage placement (the editor writes its own `place`). Hooks: `data-viewer-tool="bubble"`, `data-viewer-bubble-{shape,theme,lines,order,size,seconds,preview,bone}`.
- PLACEHOLDER: not designed: layout, Speech bubble menu (native controls, wording from the old inspector section), tools field, collapsible menus, native inputs and menus, outlines (hitboxes, selection box), PNG numeric forms, filters and switch, status wording.

## Tests
`tests/e2e/viewer.spec.js`, `tests/e2e/asset-configurer.spec.js`. Set `LWPG_VIEWER_STATIC_ROOT` to the `node scripts/build-pages.mjs` output to test the Pages artifact.
