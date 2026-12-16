# src/wallpaper/
Responsible for: booting a fullscreen wallpaper from a scene, either the live/dev page (`wallpaper.html`) or the static runtime inside exported packages.
Not responsible for: editing scenes (`src/editor/`), or building packages (`src/export/`, `scripts/export-package.mjs`).
How it works: both entries use `wallpaper-core` to create the canvas and a `SceneController`, apply the scene, attach input and set the `window.__lwpg` test probe. `wallpaper.js` reads URL overrides, else the editor's current scene from localStorage (`spineViewer.scenes`), else the legacy stage, with characters from the manifest; `export-wallpaper.js` reads only the baked `#lwpg-scene` JSON.

## Public interface (other modules may call only these)
- Bundle entries: `wallpaper.js` (dist/template), `export-wallpaper.js` (dist/template-static)

## Files
| File | Holds |
|---|---|
| `wallpaper.js` | Live/dev wallpaper entry |
| `export-wallpaper.js` | Static entry shipped in exported packages |
| `wallpaper-core.js` | Shared boot helpers for both entries |

## Depends on
`src/runtime/` (public `SceneController` only: `applyState`, `spriteForPress`, `pressSprite`, `releaseSprite`, `relayout`; test probe `window.__lwpg.stage` uses `renderOnce`, `canvasPixels`, `spriteDrawOrder`, `bubbleBox`), `src/library/` (live entry only).

## Gotchas
- `export-wallpaper.js` must not import the manifest, storage or URL-override code; exports must stay self-contained.

## Tests
`tests/e2e/export.spec.js`, `bundled-export.spec.js`, `degradation.spec.js`, `click-actions.spec.js` (live page and export clicks), `bubble-elements.spec.js` (bubble look in a package)
