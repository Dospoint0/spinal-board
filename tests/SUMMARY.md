# tests/
Responsible for: Chromium and Electron regressions, scanner and packager checks, and Node-side tests of pure functions.
Not responsible for: production code or packaging releases.
How it works: Playwright's global setup prepares a fixture library from public Spine samples and checked-in media. Browser specs exercise the built editor or wallpapers; Node-side specs check formats, maths and wording without opening a page.

## Public interface (other modules may call only these)
- None; this module is run through `pnpm test` or an individual spec per `MAP.md`.

## Files
| File | Holds |
|---|---|
| `global-setup.mjs` | Prepare the fixture library before the suite |
| `fixtures/media/` | Small image, GIF and video samples |
| `e2e/helpers.js` | Editor boot, stage diagnostics and interaction helpers shared by browser specs (`selectBackground`/`showBackgroundPanel` reach the background mode, B-039); `serveStatic` emulates a static site or unzipped wallpaper |
| `e2e/editor-layout.spec.js` | B-039 layout: top-bar groups and order, one-row bottom strip (shortcut help at its right end), appearance panel modes and empty message, docked layers, aspect field in the guides panel, read-outs; B-045 ♪ sound toggle; B-067 top-bar overflow ("More" menu at 1280 px, Escape/outside click) |
| `e2e/editor-controls.spec.js` | Scale slider/field (B-044: slider 10×, unlimited field, reload), +/- keys and resize handle past 5×, edit boxes, mirror (B-025), scene rename |
| `e2e/shortcut-help.spec.js` | B-055 shortcut help popover: "?" key and button, typing guard, Escape and outside click, strip size; B-075 size inside the window at 1280x800 / 1600x900; B-076 per-view groups (Node), no configurer group in the editor, and with the configurer open "?" shows only the configurer group inside the dialog (typing guard; Escape closes it before the configurer) |
| `e2e/layers-elements.spec.js` | B-007: real layer-row controls, type icons, visibility and lock across reload, selection, layer moves, removal and the Edit entry point |
| `e2e/layers-panels.spec.js` | B-057–B-060: panel indicators and swipe (mouse, touch), per-panel element lists and view-only, category eye (only/hidden/normal) and lock, layer collapse (not saved), layer eye (visible/hidden/only) and lock |
| `e2e/library.spec.js`, `e2e/browser.spec.js`, `e2e/content-folder.spec.js` | Scanner (incl. companions add no cards/variants and variants carry `companion` URLs), picker, browser folder access and local-server library behavior |
| `e2e/companion-format.spec.js`, `e2e/companion.spec.js` | `.spinal.json` v2 byte validation, decoding and encoding (v1 and step `loop` rejected, action `loop`); delayed and stale arrival statuses, unchanged editor text, and offline packages that preserve usable companions and report omissions |
| `e2e/click-actions.spec.js` | B-009 click routing through companions in editor Preview (Edit mode presses nothing) and an offline export: hitbox and default actions, ignored re-click, endIdle, looping set repeat and click-through (B-065), legacy fallback for no companion; B-062 live `wallpaper.html` (editor's current scene via localStorage) plays a hitbox action |
| `e2e/hold-actions.spec.js` | B-087 hold trigger in editor Preview and an offline export: no hold action = click on press as before; with one the press waits (quick release = click with voice/bubble at release, past the threshold = hold action), click/hold resolve separately, ignored press during a finite hold action, looping hold set (loops while held, finishes its current pass after release then idles; a release after another action replaced it changes nothing; a looping click set keeps looping), `scene.endSpineActionAfterPass` (true once on a running looping set, which then finishes its pass and idles; false otherwise; Q19), hold actions in `spineEdits` |
| `e2e/action-steps.spec.js` | B-069 combined action steps in the editor runtime: animation/voice/bubble/parts start together, advance on animation end (voice carries on), voice/bubble waits without an animation, voice lines by number/`next`, library clips by name, missing content never hangs, action voice/bubble replace the matching click default, ignored clicks stay silent, looping set (code-generated WAVs) |
| `e2e/spine-edits.spec.js` | B-052 per-sprite `spineEdits` (replace the file companion for one sprite: slot defaults, hitboxes, clicks; save/reload, setter validation, offline export) and B-061 `spriteForPress` for a hitbox outside the artwork |
| `e2e/spine-crop.spec.js` | B-078 Spine crop from the file companion and `spineEdits`: pixels (also turned, mirrored and through the blend compositor), hit tests (artwork, slots at a point / in a box, hitboxes), cropped bounds, draft preview/clear, reset, offline export |
| `e2e/group-flags.spec.js` | B-057/B-059/B-060 runtime layer and category hidden/locked (saved, element flags kept), editor-only view-only, effective lock refusing rotation, exported wallpaper still drawing hidden groups |
| `e2e/zoom.spec.js` | View-only stage zoom: field, Fit, Ctrl keys, Ctrl+wheel around the pointer, preview, scene reset, unchanged scene file, drag and overlay alignment at 50%/200% |
| `e2e/collapsible-sections.spec.js` | B-056: right-panel sections and configurer menus are native `<details>`, open by default, collapsible, not saved |
| `e2e/bubbles.spec.js` | Speech bubbles edited in the configurer's Speech bubble menu (B-056), placed from the bubble panel, and in the offline wallpaper, including layout size and placement-drag distance at 200% stage zoom |
| `e2e/bubble-panel.spec.js` | B-056 bubble elements in the editor: bubble panel (look, eye, lock, placement, save/reload, leaving the bubble context), bubble layer rows (All/Overlays, select, eye/lock, layer move), Edit-mode stage pick, drag and corner resize |
| `e2e/degradation.spec.js`, `e2e/status-text.spec.js` | Load failures and exact editor status wording |
| `e2e/pixel-editing.spec.js`, `e2e/png-replay.spec.js`, `e2e/png-resize.spec.js` | DOM-free edit-list tests; real PNG tool submissions, reset and over-budget rejection; replay across import, reload and Character swaps; native resize edges and offline export |
| `e2e/export.spec.js`, `e2e/browser.spec.js` | Server and browser packaging, including offline ZIP replay of a cropped and smooth-resized PNG |
| `e2e/viewer.spec.js` | Standalone viewer locally and on static Pages: open/drop, playback, tool order, PNG edits, Spine parts, hitbox drawing, action Play/clipboard and no scene writes |
| `e2e/viewer-layout.spec.js` | Configurer layout: bounded Parts box, Parts columns, left-side animation list (B-079–B-081) |
| `e2e/viewer-action-steps.spec.js` | B-069 (d): the action editor writes combined steps (animation, voice line/next/clip, bubble line/next/text, parts), refuses empty steps, offers clips only with the host `voiceClips`, converts LEGACY steps on load |
| `e2e/viewer-playback.spec.js` | B-085 configurer Playback menu with a stub host: absent standalone, shows/writes the host's animation, click, loop, speed, refusals revert, host changes show, unsubscribes on switch |
| `e2e/asset-workspace.spec.js` | Asset panel resizing, focus and maximization, contextual drawing controls, animation grouping, folds, keyboard search, filter restoration and device-local aliases and collections across reload |
| `e2e/configurer-playback.spec.js` | B-085 editor wiring: the configurer Playback menu changes the opening sprite (stage + inspector, sibling untouched), inspector changes show in the open menu, saved and kept after a reload |
| `e2e/viewer-hold-actions.spec.js` | B-087 (b) configurer hold actions: Press select keeps click/hold apart for the default and a hitbox, Play and Interact (quick press = click, held past the threshold = hold; a held looping hold loops while held, finishes its current pass after release, then idles, Q18), host `onSpineEdits`/`spineEdits` round trip, apply-to-all per kind, ZIP save, LEGACY hold steps converted |
| `e2e/viewer-crop.spec.js` | B-078 configurer Spine crop: Crop menu defaults, clipping the preview, Clear crop, Reset, refused rectangle, host `onSpineEdits`/`spineEdits` round trip and refusal, ZIP save carries `crop` |
| `e2e/asset-configurer.spec.js` | Embedded exact-variant preview, PNG/Spine tool routing, tint/part/action draft retention and unchanged scene state; B-069 (e) voice clips offered to action steps; B-077 Shift+E open/close and its guards, E alone toggles edit mode; the Spine tool order includes B-085's Playback menu and B-078's Crop menu |
| `e2e/asset-saving.spec.js` | Browser folder writes but private backups/undo, copied-library ZIP fallback, token/Origin guarded server saves, exact dependencies, conflicts and backup cleanup; after an in-place save/undo the stage uses the saved file (B-063: Spine companion, PNG pixels through the desktop writer and through a browser folder); B-071 a companion created/deleted by a browser in-place save/undo is used/dropped by later loads of the sprite; B-072 a looping folder video keeps playing across the rescans and after sprite/editor reloads; B-073 after a PNG save + undo the configurer preview is back on the restored file and edit list |
| `e2e/rotation.spec.js` | Sprite rotation pixels and hit-testing, mirror composition, lock/reset, saved scenes and offline export |
| `e2e/spine-parts.spec.js` | SpineModel `slotsAtPoint` / `slotsInRect` / `animationParts` on 3.7, 3.8, 4.0 and 4.2 spineboys: hidden parts, rotation/mirror, constraint-moved bones, shared hit-test outline rules |
| `e2e/scene-look.spec.js` | Per-sprite Scene look effects in the runtime: colour grade, depth haze and contact shadow maths/pixels, perspective-fed haze depth, save/reload/reset, offline export |
| `e2e/backdrop-adjust.spec.js` | Backdrop image adjustments: normaliser, colour/placement, guides on image features, CSS↔WebGL match, reload/reset, offline export |
| `e2e/auto-match.spec.js` | B-037 auto-match: `averageColour`/`matchLook` maths, backdrop sampling on colour, two-half image (plain and turned), video frame and transparent stages |
| `e2e/blend.spec.js` | Blend-mode pixel maths, translucent Multiply, Normal above blends, CSS↔WebGL image/video cover match and switch-back, offline export |
| `e2e/*.spec.js` | Remaining tests named by feature, including perspective, scene persistence and desktop startup |

## Depends on
Built editor and wallpaper bundles, the local server, `scripts/fetch-fixtures.mjs`, and the public interfaces tested by individual specs.

## Libraries used
- Playwright: runs the suite and drives browser and Electron pages.

## Gotchas
- Build first; browser specs run against the generated bundles, not unbundled source files.
- Electron tests are opt-in. See `MAP.md` for the headless Linux command.
- Use real controls for interaction regressions; use automation hooks for setup and diagnostics.
- Spine hitboxes follow animated bones: find a point and press it in the same `page.evaluate`, or the press can miss under load.
- A paused video's frame can reach a stage screenshot late: even after `seeked` and `requestVideoFrameCallback`, a screenshot without a GPU (GitHub runners) can show the older frame for ~0.75 s, stable across several samples (B-091). Don't treat "two screenshots agree" as settled; poll the screenshot against an independent reference (the WebGL readback in `blend.spec.js`, via `cssDifference`). Repro locally with `--disable-gpu`.
- A Select parts box (and a click pick) reads the parts under it at that moment; the idle animation moves them, so two boxes over the same pixels can list different parts. Compare against invariants (narrower than all, non-empty), not an earlier box. Same for click picks (B-090): assert one marked row and a bone from the list, and search a region for a part (e.g. a face slot on "head") instead of expecting a fixed part at a fixed point.

## Tests
`pnpm test`; see `MAP.md` for focused and Electron runs.
