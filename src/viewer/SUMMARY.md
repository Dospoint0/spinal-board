# src/viewer/
Responsible for: previewing one local asset in the standalone browser viewer.
Not responsible for: editing scenes, saving assets, or embedding the configurer in the editor (Phase 4).
How it works: `viewer.html` mounts `createAssetConfigurer` and adds file, folder and drop controls. The browser library scanner prepares URLs for the selected files; a non-persisting `SceneController` draws one asset. Opening another replaces it.

## Public interface (other modules may call only these)
- `createAssetConfigurer({ host })` mounts a preview with `element`, `bar`, `tools`, `showCharacter(character|null)`, `setMessage(text)`, `inspect()`, `drawnPixels()` and `dispose()`. The host supplies a library entry whose URLs already resolve.
- `viewer-page.js` is the standalone entry. Browser diagnostics: `window.__spinalViewer` (`ready`, `inspect`, `drawnPixels`).

## Files
| File | Holds |
|---|---|
| `viewer-page.js` | Mount the standalone page and connect its open controls |
| `asset-configurer.js` | Single-asset preview, stage layout and status bridge |
| `asset-open.js` | File/folder buttons and drag/drop using browser library files |
| `animation-select.js` | Preview and switch the active animation |
| `background-toggle.js` | Preview against transparency or a plain colour |

## Depends on
`src/runtime/` (`SceneController`, local asset URLs) and `src/library/` (browser selection and scanning).

## Gotchas
- The open controls are standalone-only: they own the document's local asset source and revoke its Blob URLs on replacement or disposal. Embedded hosts must reuse the editor's asset source.
- A Spine asset needs its skeleton, atlas and textures selected together. A folder with several entries currently opens the first scanner result; there is no asset chooser within a folder yet.
- PLACEHOLDER: not designed: page layout, open controls, animation and background controls, status wording and the empty tool area. Editing and draft retention are not implemented here.

## Tests
`tests/e2e/viewer.spec.js`. Set `LWPG_VIEWER_STATIC_ROOT` to the directory printed by `node scripts/build-pages.mjs` to exercise the actual Pages artifact.
