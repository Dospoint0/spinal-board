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
What: selection-box handles, the rotate zone outside the corners (owner 2026-12-15: same rule as the handles), guide dots and labels keep the same on-screen size at every zoom level.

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

## Top bar at narrow widths: alternatives to the overflow menu
From: owner, 2026-12-15 ("overflow menu for now, add other possible options in the long-term changes menu").
What: at ~1280 px the specified top bar does not fit. Alternatives to revisit: smaller buttons/icon-only buttons, two-row wrap, responsive breakpoints that move groups into the bottom strip.

## Tabled: click priority between sprites (B-061)
From: owner, 2026-12-15 (keep current, table for later).
Current: a lower sprite's hitbox beats a higher sprite's artwork at the same point. Alternative: the topmost sprite with either a hitbox or artwork there gets the click.
Start from: `spriteForPress` in `src/runtime/scene.js`.

## Tabled: Spine edits on Character swap (B-052)
From: owner, 2026-12-15 (keep, table for later).
Current: edits are kept per character (swap away starts clean; swap back restores). Alternative: one edit set follows the sprite to the new character where it applies.

## Explicit write grant for regular browsers on the local server
From: owner, 2026-12-15 ("not until all current phases are complete").
What: let a regular browser opened on `pnpm run serve` write files in place after an explicit grant; today the guarded writer is Electron-only.

## Tabled: should the sprite lock block auto-match and tint?
From: owner, 2026-12-15 (current behaviour correct, table for later).
Current: auto-match colour and tint ignore the lock (it blocks move, scale, rotate, auto-size). Alternative: the lock also blocks auto-match (and possibly tint).

## Tabled: browser-folder library refreshes written paths (B-063, Option A)
From: owner, 2026-12-15 ("for now, table implementing A for later").
Current: after an in-place save/undo the editor rescans the whole browser folder library. Later: `src/library` refreshes the File snapshot of each written/restored path (`assets.refresh(path)`, optional `assets` on `undoBrowserAsset`), avoiding the rescan.

## Tabled: edit animations in the configurer (B-085)
From: owner, 2026-12-16 ("as for editing the animation itself, that needs to be implemented as well, but table that for now").
What: create new animations from existing ones (cut a range, reverse, change speed) and save them as new animations; also the original B-009 note ("customize animations by cutting them, reversing them, etc,. in order to save as a new animation").

## Tabled: stop an action's voice and bubble when the action stops (B-069, question 2)
From: owner, 2026-12-16 ("leave them for now, but table the feature of stopping them immediately for later").
Current: Stop/Reset, a new action replacing a looping set, or picking another animation leaves the voice playing and the bubble showing until each ends. Later: stop the voice and hide the bubble together with the action.

## Tabled: remove the old one-type step reading code (B-069, question 3)
From: owner, 2026-12-16 ("keep it for now, table removal in a future update").
Current: the runtime reads and converts old steps (`_decodeLegacyStep`, legacy `stepContent`). Later options: delete it (old steps lost on load), or migrate stored files and scenes once, then delete it.

## Tabled: more ways to reach the bubble panel (B-056, question 12)
From: owner, 2026-12-16 ("keep as is, table alternates and a shortcut for future updates").
Current: the bubble's layer row, or clicking the bubble on the stage in Edit mode. Later: select a bubble clicked while it shows in Preview; a "select bubble" entry in the sprite panel; a keyboard shortcut.

## Tabled: hover preview on the End idle picker (B-084, question 14)
From: owner, 2026-12-16 ("same as now for now, table the alternative for later").
Current: plain dropdown. Later: the step animation picker (hover plays the animation in the preview).

## Tabled: Playback idle choice also drives the configurer preview (B-085, question 15)
From: owner, 2026-12-16 ("1 for now, table 2 for later").
Current: choosing the idle in the configurer's Playback menu changes only the stage sprite; the left Animations list drives the preview. Later: also play it in the preview and move the Animations list selection to it.

## Tabled: a "?" button inside the asset configurer (B-076)
From: owner, 2026-12-16 ("table adding the ? button").
Current: the configurer's shortcut help opens only with the "?" key. Later: a "?" button inside the configurer, like the editor's bottom strip.

## UI audit after item 30 — tabled in full
Owner, 2026-12-17. Only 1–30 authorized for implementation. Preserve existing features. Revisit these ideas only if rescheduled.
- 31–50 · animation favorites, recents, usage, filters, tags, pins, folder playback, thumbnails, scrubbing, audition and comparison.
- 51–80 · parts hierarchy, visual picking, isolation, bulk edits, groups, bone overlays and attachment comparison.
- 81–110 · universal pickers, preview transport, timeline, pose tools and playback comparisons.
- 111–140 · preview/instance/source scope, reset and history, action sequences, part change chooser and presets.
- 141–175 · hitbox editing and interaction testing, image operation stack, crop, masks, comparisons and appearance snapshots.
- 176–215 · scene layers, organization, transforms, guides, snapping, scene snapshots, diagnostics and relinking.
- All later unnumbered proposals · library browsing, global command palette, property shortcuts, undo/history, decorations, additional state indicators, performance proposals and roadmap beyond the first 30.
