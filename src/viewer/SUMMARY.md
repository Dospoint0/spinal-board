# src/viewer/
Responsible for: the shared standalone and embedded single-asset preview, Spine asset drafts, and replayable PNG edit tools.
Not responsible for: editing scenes, writing files, authorizing destinations, or owning the editor's embedding lifecycle.
How it works: both hosts mount `createAssetConfigurer`; standalone adds file/folder/drop controls and prepares URLs through the browser library scanner. An isolated, non-persisting `SceneController` previews the requested variant. The configurer keeps Spine colour, slot defaults, hitboxes and action drafts in memory while mounted.

## Public interface (other modules may call only these)
- `createAssetConfigurer({ host, saveAdapter? })` mounts a preview with `element`, `bar`, `tools`, `showCharacter(character|null, { variantId, animation, draftKey, imageEdits, onImageEdits } = {})`, `setMessage(text)`, `inspect()`, `drawnPixels()`, `getSaveData()`, `markSaved(id, hash)`, `setActiveBaseline(hash)` and `dispose()`. The host supplies a library entry whose URLs already resolve; a save adapter with at least one mode adds the placeholder save controls.
- `showCharacter` uses the default variant when none is specified; a missing explicit variant does not fall back. An initial animation plays if present on that variant. Passing null unloads the preview but keeps drafts; disposing the mount ends their lifetime.
- `draftKey` is an optional host key stable by asset and variant; the default uses library ID and exact variant. Standalone uses the fresh entry object from each successful open so same-named files from distinct opens do not share drafts.
- An embedded PNG starts with the sprite's `imageEdits`. Each accepted operation and PNG reset call `onImageEdits(list) -> Promise<boolean>` after isolated replay. Without the callback, no scene is written.
- `viewer-page.js` is the standalone entry. Browser diagnostics: `window.__spinalViewer` (`ready`, `inspect`, `drawnPixels`).

## Files
| File | Holds |
|---|---|
| `viewer-page.js` | Mount the standalone page and connect its open controls |
| `asset-configurer.js` | Single-asset lifecycle, exact variant selection, stage layout and status bridge |
| `asset-open.js` | File/folder buttons and drag/drop using browser library files |
| `animation-select.js` | Preview and switch the active animation |
| `background-toggle.js` | Preview against transparency or a plain colour |
| `preview-transform.js` | Zoom and rotate the preview without storing transforms |
| `preview-tools.js` | Show only the active asset's tools in D4 order |
| `asset-drafts.js`, `spine-draft-data.js`, `asset-baseline.js` | Mount-lifetime draft identity; validated companion edits; source SHA-256 baselines |
| `colour-draft.js` | Preview Spine tint and retain it in memory by draft key |
| `spine-authoring.js`, `spine-part-controls.js` | Coordinate live companion drafts; native Spine slot defaults |
| `name-filter.js` | Placeholder search field and case-insensitive name match for the slot list and bone select |
| `hitbox-controls.js`, `hitbox-overlay.js`, `hitbox-gesture.js` | Hitbox forms, bone-following SVG and pointer capture, bone-local saved shapes |
| `action-steps-editor.js`, `action-step-row.js` | Inline action steps, reorder, clipboard/apply-to-all, ending idle and Play |
| `png-authoring.js` | PNG edit-list preview, validation and optional host commit |
| `png-tool-controls.js` | Native crop, resize, rotate/flip, colour adjust, colour key, fill and reset forms |
| `png-export.js` | Bake an edited PNG preview into standalone PNG bytes for saving |
| `save-controls.js` | Placeholder destination/save/undo controls bound to a host save adapter |
| `standalone-save.js` | Standalone browser folder/ZIP save adapter |

## Depends on
`src/runtime/` (preview, companion validation, PNG replay/classification, local asset URLs), `src/pixel-editing/` (edit-list format), `src/drawing/` (hitbox shapes and bone transforms), `src/library/` (browser selection, scanning, hashing and save writers), and `src/export/` (`storedZip` for the standalone ZIP fallback).

## Gotchas
- The open controls are standalone-only: they own the document's local asset source and revoke its Blob URLs on replacement or disposal. Embedded hosts must reuse the editor's asset source.
- A Spine asset needs its skeleton, atlas and textures selected together. A folder with several entries currently opens the first scanner result; there is no asset chooser within a folder yet.
- `inspect()` reports `variantId`, `zoom` (percent), `rotation` (runtime-normalised degrees) and `colour` (Spine tint only). Zoom and rotation reset on asset switch or unload; they never become drafts.
- PNG coordinates are image pixels after the previous operation, not preview-canvas pixels. `inspect().png` reports `{ size, edits }`; original PNGs are never changed by these tools.
- `inspect().spine` reports the current validated companion and distinct draft (null until edited). Fresh drafts wait for a declared companion to settle. V1 files omit absent `defaultAction`, even though the decoded draft represents it as null.
- Native hitbox drawing uses stage pixels, saved as bone-local polygons or strokes; hold Alt during freehand drawing for smoothing. Play or clicking a drafted region auditions the finite action in the isolated preview.
- Action commands use a manual popover: Chromium can light-dismiss an automatic one on the same right-button release that opened it. Field editing retains its native context menu.
- `getSaveData()` returns only explicit drafts to save: a Spine companion draft or non-empty PNG edit list, with the source file's SHA-256 baseline. `markSaved`/`setActiveBaseline` update that baseline after a host write or undo. Save UI appears only when the host provides a save adapter.
- In-place PNG file saves clear the baked edit list in the originating scene sprite and preview; separate-folder saves leave the source and its per-sprite list untouched.
- The slot and bone filters only hide entries: hidden slots keep their checkbox draft, and the chosen bone stays listed (and chosen) even when it does not match. Test hooks: `data-viewer-spine-parts-filter`, `data-viewer-bone-filter`.
- PLACEHOLDER: not designed: page layout, native inputs and menus, outlines, PNG numeric crop/fill, slot/bone filter fields, and status wording. File saves and the final action click/retrigger behavior are separate from draft authoring.

## Tests
`tests/e2e/viewer.spec.js`. Set `LWPG_VIEWER_STATIC_ROOT` to the directory printed by `node scripts/build-pages.mjs` to exercise the actual Pages artifact.
