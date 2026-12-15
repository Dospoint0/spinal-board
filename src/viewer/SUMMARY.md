# src/viewer/
Responsible for: the shared standalone and embedded single-asset preview, including temporary Spine colour drafts and replayable PNG edit tools.
Not responsible for: editing scenes, saving assets, or owning the editor's embedding lifecycle.
How it works: both hosts mount `createAssetConfigurer`; standalone adds file/folder/drop controls and prepares URLs through the browser library scanner. An isolated, non-persisting `SceneController` previews the requested variant. The configurer keeps colour drafts in memory while mounted.

## Public interface (other modules may call only these)
- `createAssetConfigurer({ host })` mounts a preview with `element`, `bar`, `tools`, `showCharacter(character|null, { variantId, animation, draftKey, imageEdits, onImageEdits } = {})`, `setMessage(text)`, `inspect()`, `drawnPixels()` and `dispose()`. The host supplies a library entry whose URLs already resolve.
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
| `colour-draft.js` | Preview Spine tint and retain it in memory by draft key |
| `png-authoring.js` | PNG edit-list preview, validation and optional host commit |
| `png-tool-controls.js` | Native crop, resize, rotate/flip, colour adjust, colour key, fill and reset forms |

## Depends on
`src/runtime/` (PNG replay via `SceneController`, PNG classification, local asset URLs), `src/pixel-editing/` (edit-list format), and `src/library/` (browser selection and scanning).

## Gotchas
- The open controls are standalone-only: they own the document's local asset source and revoke its Blob URLs on replacement or disposal. Embedded hosts must reuse the editor's asset source.
- A Spine asset needs its skeleton, atlas and textures selected together. A folder with several entries currently opens the first scanner result; there is no asset chooser within a folder yet.
- `inspect()` reports `variantId`, `zoom` (percent), `rotation` (runtime-normalised degrees) and `colour` (Spine tint only). Zoom and rotation reset on asset switch or unload; they never become drafts.
- PNG coordinates are image pixels after the previous operation, not preview-canvas pixels. `inspect().png` reports `{ size, edits }`; original PNGs are never changed by these tools.
- PLACEHOLDER: not designed: page layout, open controls, animation/background/zoom/rotation/tint controls, PNG forms, status wording and tool sections. Spine Parts, Hitboxes and Actions have no editing controls yet.

## Tests
`tests/e2e/viewer.spec.js`. Set `LWPG_VIEWER_STATIC_ROOT` to the directory printed by `node scripts/build-pages.mjs` to exercise the actual Pages artifact.
