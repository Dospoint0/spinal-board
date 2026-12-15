# Long-term goals

Improvements the owner wants eventually but not now. Each entry says what, why, and where to start. Move an entry into `BACKLOG.md` when the owner schedules it.

## Smooth PNG resize baked at export
From: owner, 2026-12-14 ("keep the smooth resize bake at export option as a Long Term Optimization Goal").
What: when exporting a wallpaper, run a careful resize (Lanczos/Hamming/Box) once and package the finished PNG, so the wallpaper shows the best-quality result with no work at startup. The editor keeps the browser's built-in resize for previews.
Start from: commits `9027dc4` and `2c6d240` on `test` (pica-based `src/pixel-editing/smooth-resize.js`, `features: ["js"]` for identical bytes in Node and browsers, budget weights, tests in `pixel-editing.spec.js` and `png-resize.spec.js`), removed when the owner chose the browser's built-in resize.

## Backdrop adjustments on background videos
From: owner, 2026-12-14 ("images only for now, videos for long term plan").
What: tint, brightness, RGB channels, size, position and rotation for video backdrops (images already have them, B-033).

## Constant on-screen size for handles at any zoom
From: owner, 2026-12-14 (handles currently scale with the view zoom).
What: selection-box handles, guide dots and labels keep the same on-screen size at every zoom level.

## Effects and blend modes left for later
From: owner, 2026-12-14.
What: depth blur; saturation/contrast/hue for all sprite types; edge feather, outline and rim light; Overlay, Soft light, Darken/Lighten and Colour/Luminosity blend modes.

## Animation authoring beyond the first release
From: owner decisions 2026-12-14.
What: Live2D authoring; reversing and trimming animations into new ones; rewriting edits into Spine JSON of the same version (companion file first).

## Pixel-exact part picking in the configurer
From: owner, 2026-12-15 (B-047; outlines are enough for now).
What: ignore transparent texture pixels when clicking or box-selecting parts; needs a texture readback per pick.
Start from: `slotsAtPoint` / `slotsInRect` in `src/runtime/spine-player.js`.

## Duplicate an asset
From: owner, 2026-12-15 (B-052).
What: make a copy of an asset in the library so edits can differ between copies.

## Save a layer's collapsed state
From: owner, 2026-12-15 (B-058; collapse is view-only for now).

## Restart a running click action
From: owner, 2026-12-15 (B-009; a click during an action currently does nothing).
What: an option to let a repeated click restart the running action.
