# Backlog

Original notes are preserved below from `TODO.MD`; items marked done include their verification.

## Questions for the owner

Answered 2026-12-14 and recorded in `DECISIONS.md`: Live2D scope, saving edited models (folder, backups, website, ZIP fallback), companion file first (C, then A), hitboxes, layout direction, asset configurer mode entry, lock rules, presets, drawing modules, runtime interface (B-016). Still open; work continues around them:

### Clarification needed: is the standalone viewer (B-010) the asset configurer mode on its own page?
Context: asset configurer mode shows one asset on a coloured/transparent background with the asset tools on the right. B-010 asks for a standalone `viewer.html`. If they are the same thing, one implementation serves both.

### Clarification needed: three perspective paths on a locked sprite
Lock now blocks drag, resize, keys, scale control and auto-size. These still act on a locked sprite (none moves or resizes it on screen):
1. "Set scale from selected" folds the sprite's character scale into the guide calibration and resets its character scale to 1.
2. Eye test / head-feet calibration rewrite its stored layout numbers (same on-screen box) and reset its character scale.
3. Mirror (an inspector edit) clears its ground anchor.
For each: leave as is, or refuse on a locked sprite.

### Design input still needed (layout direction given 2026-12-14; details per section)
Direction: Photoshop locations first, Blender where Photoshop has no default; scenes and library picker top left; guides and overall zoom in a bottom-left strip whose button pops out the guides panel; asset configurer mode swaps the right-side tools and shows only the asset. Still needed when each section is built: which controls each section shows and their order (D1 guides panel, D2 quick-edit/properties, D3 layers/elements rows with visibility, lock and edit buttons, D4 asset configurer tools, D5 animation authoring). PNG tool list depends on B-021 library approval.

## Ready

### B-023: Runtime-thrown error messages are English text
From: found by agent (B-018).
Type: refactor | Status: ready | Size: S
Modules: `src/runtime/` (thrown `Error`s in `spine-player.js`, `live2d.js`, `runtime-loader.js`), `src/editor/status-text.js`
What: the `error` status carries `message`, often an English sentence the runtime throws itself ("Cannot fetch {path} (HTTP {n})", "No frames found in {url}", "Cubism runtime is not installed (see vendor/cubism/README.md)"). Give runtime-thrown errors a code plus data; keep browser messages as data.
Done when: runtime throws no user-facing sentences; editor shows identical text (pinned); full suite passes.
Needs: nothing | Depends on: none

### B-024: Bubble sample text lives in the runtime
From: found by agent (B-018).
Type: refactor | Status: ready | Size: S
Modules: `src/runtime/bubble-config.js` (`BUBBLE_SAMPLE_TEXT`), `scripts/export-package.mjs`, `src/editor/inspector/`
What: user-facing sample text sits in a logic module. Move it to the editor (and check whether export needs it at all).
Done when: no user-facing text in `bubble-config.js`; bubble and export specs pass.
Needs: nothing | Depends on: none

### B-022: Save edited assets (companion file, folders, backups)
From: owner answers 2026-12-14.
Type: feature | Status: ready (storage parts) | Size: L
Modules: `scripts/serve.mjs` (file writes, backups), `src/library/` (find companion files), `src/runtime/` (read/apply), browser folder-access path, editor (PLACEHOLDER controls)
What: companion file `name.spinal.json` next to a skeleton holds sequences, part toggles, hitboxes and triggers (Option C; JSON skeleton rewrite later). Save to a separate folder (picked once, remembered) or in place with a backup per save (undo steps back; deleted when the server stops; website: browser private storage, swept at next start). Browsers without folder access download a ZIP.
Done when: specified per step before coding (schema, read path, write path, backups).
Needs: nothing for schema/read path | Depends on: B-020 (hitbox shapes)

## In progress

None.

## Parked

### B-021: PNG image-editing toolset
From: owner answer 2026-12-14.
Type: feature | Status: needs-decision | Size: L
Modules: pixel-painting module (planned), `src/runtime/` (per-sprite crop), asset configurer UI
What: crop (required), existing colour/flip tools reused, plus resize, rotate, colour adjust, eraser, brush, fill, colour-key where cheap; libraries where they exist unless custom is faster. Edits are per-sprite scene settings by default, with an option (with warning) to save to file.
Needs: library approval (research in progress) and D4 | Depends on: B-022 for saving to file

### B-006: Define guide and quick-edit sections
From TODO: "perhaps following a restructuring and redesign of the app, we can focus on creating separate sections, akin to photo editing apps like gimp and photoshop. THere needs to be a section gor guides, perspective guides, etc. A section for quick edits to selected elements."
Type: design | Status: needs-design | Size: M
Modules: `src/editor/` (inspector and guide tools), editor HTML/CSS
What: wire existing guide and selection behavior to owner-specified sections.
Done when: both sections expose the approved controls and states.
Needs: D1, D2 | Depends on: B-001.3

### B-007: Manage layers and elements
From TODO: "A section for managing layers and elements, locking, toggling visibility, eetc.,"
Type: feature | Status: needs-design | Size: L
Modules: `src/runtime/` (scene state), `src/editor/` (layers)
What: lock and hide both stage sprites and model parts (Spine slots / Live2D parts). Flags are saved in the scene file; hidden elements still show in exported wallpapers.
Done when: lock/visibility work in the editor, survive save/reload and scene-file round trip, and exports ignore the hidden flag.
Needs: D3 for the controls; the state/persistence logic can proceed after B-001.3 | Depends on: B-001.3

### B-008: Add non-destructive viewer controls and model editing
From TODO: "The main viewport serves multiple purposes, akin to blender. Primarily, it allows users to view the spine models, zooming rotating without affecting the model in the scene. But being able to colour it, crop, etc assigning hit markers for specific actions (chat bubbles/animations)"
Type: feature | Status: needs-design | Size: L
Modules: `src/runtime/`, `src/editor/` (stage), `src/viewer/`
What: inspect without changing scene transforms and edit model appearance/action regions via explicit controls.
Done when: viewer camera changes leave scene transforms untouched; authored changes follow approved hit and export semantics.
Needs: D4 | Depends on: B-010

### B-009: Author animation sequences and part toggles
From TODO: "and configuring animations, along with animation sequences with the ability to set a series of animations with a click, ending at an idle state different to the previous idle state, being able to reverse it, being able to toggle individual elements like bd2 l2d allows, and even being able to customize animations by cutting them, reversing them, etc,. in order to save as a new animation."
Type: feature | Status: needs-design | Size: L
Modules: `src/runtime/` (model playback, asset writing), `src/editor/`
What: first release covers click-triggered sequences and toggling individual model parts (Spine elements), saved by baking into model assets (decided 2026-12-14). Reversing and trimming are deferred.
Done when: an authored sequence/part toggle saves into the asset and plays back from it.
Needs: D5 (Live2D out of scope; saving per B-022; hitboxes per B-020, decided 2026-12-14) | Depends on: B-022

### B-010: Support a standalone Spine viewer
From TODO: "the spine viewer mode will be a big undertaking, and needs to work as a standalone project as well."
Type: feature | Status: needs-design | Size: L
Modules: new `src/viewer/` + `viewer.html`, `src/runtime/`, `esbuild.config.mjs`, `scripts/build-pages.mjs`
What: a browser-only viewer entry in this repo, built and released with the editor (decided 2026-12-14).
Done when: `viewer.html` opens supported models without starting the scene editor.
Needs: viewer page layout (part of D4; the runtime boundary is ready since B-001.5) | Depends on: none remaining

## Done

### B-018: Runtime builds user-facing status text
From: found by agent (B-007a).
Type: refactor | Status: done | Size: S
Modules: `src/runtime/` (`SpineModel._setStatus` callers in `spine-player.js`, `live2d.js`, `SceneController.loadSprite`), `src/editor/` (where `status` events are shown)
What: the runtime emits English sentences such as "Loading…", "Parsing skeleton (Spine 4.1, runtime …)…" and `Variant "x" is not available for …`. Emit status codes plus data instead (like B-017), and turn them into the same text in the editor.
Done when: `src/runtime/` holds no user-facing text for status; the editor shows identical text (pinned by a test); full suite passes.
Needs: nothing | Depends on: B-007a (same module; one agent per module at a time)
Checked 2026-12-14: runtime emits `{ code, ...data }` (`loading`, `parsingSkeleton`, `preparing`, `loaded`, `error`, `variantMissing`); `sprite.statusText` became `sprite.status`; words live in `src/editor/status-text.js`. A script compared all 18 old literals from `git show HEAD:` with the new output: identical. New `status-text.spec.js` pins every template; `degradation.spec.js` (reads "Error") passes. Full Electron run 109/109.

### B-011: Bundle perspective presets for empty backdrops
From TODO: "Default perspectives bundled in for empty bg scenes."
Type: feature | Status: done | Size: M
Modules: `src/guides/` (new `presets.js`), `src/editor/guide-tools/perspective/` (apply on enable, switch)
What: eye-level, low-angle and high-angle presets (by camera height). Turning perspective on over a transparent/solid backdrop with no guides applies eye-level; the user can switch (PLACEHOLDER control until D1) and adjust the applied guides like normal ones. Hand-authored guides are never replaced automatically.
Done when: presets solve to their camera height/horizon on 16:9 and 9:16 (Node tests); enabling perspective on an empty backdrop applies eye-level; switching replaces the guides; scene files keep the chosen guides.
Needs: nothing | Depends on: none
Checked 2026-12-14: `src/guides/presets.js` (`PERSPECTIVE_PRESETS`: eyeLevel 160 cm / horizon 0.5, lowAngle 50 cm / 0.75, highAngle 300 cm / 0.25; three height posts each, aspect-independent) solves exactly on 16:9, 9:16 and 1:1 (Node tests). Editor: opening the Perspective panel over a transparent/colour backdrop with no guides applies eye level; `#persp-preset` (PLACEHOLDER: not designed; labels "Eye level", "Low angle", "High angle", "Preset") switches; existing guides are kept. Three new tests in `perspective.spec.js` (one import wait fixed: it waited on a transient `#status` text; 8 repeats 56/56). Full Electron run 109/109.

### B-020: Shapes/hitbox core module (`src/drawing/`)
From: owner answer 2026-12-14 (hitboxes drawn with a small drawing tool; separate drawing module).
Type: feature | Status: done | Size: M
Modules: new `src/drawing/`
What: DOM-free shapes (rect, ellipse, polygon, freehand), outlines, simplification, point-in-shape, bone-space transforms. On-screen tools wait on design; pixel painting is a separate later module.
Done when: module with SUMMARY.md and Node tests (`drawing-math.spec.js`); MAP.md lists it.
Needs: nothing | Depends on: none
Checked 2026-12-14: `src/drawing/` (`shapes.js`, `outline.js`, `hit-test.js`, `shape-geometry.js`, `bone-space.js`, SUMMARY.md); `drawing-math.spec.js` 9 tests pass in the suite. 100,000 click tests (bone transform + 400-point freehand) in 65 ms. MAP.md lists the module.

### B-007b: Lock also blocks scale control and auto-sizing
From: owner decision 2026-12-14.
Type: feature | Status: done | Size: S
Modules: `src/editor/stage/sprite-layout.js` (`setSpriteScale`, `scaleActiveSprite`), `src/editor/guide-tools/perspective/auto-sizing.js` (`applyAuto`, `placeFeet`, `setCharScale`)
Checked 2026-12-14: two new tests in `elements.spec.js` (scale slider and numeric field refused on a locked sprite; auto-size leaves a locked sprite unchanged, resizes an unlocked one, and depth order still stacks both). 5 repeats of the spec 40/40; full Electron run 93/93. A refused scale edit re-renders the control with the real value.

### B-016: Editor calls private runtime members
From: found by agent (B-001.3b).
Type: refactor | Status: done | Size: S
Modules: `src/editor/picker/thumbnailer.js`, `src/editor/inspector/audio-panel.js`, `src/runtime/`
What: `Thumbnailer` calls `SpinePlayer._render`/`_disposeModel`, and the audio panel calls `SceneController._playAudioUrl`; none are in the runtime's public interface. The stage sub-module also reads `scene.stageRenderer.resize()/bringToFront()` and `sprite.model.modelRect/layoutConfig/mirror`, which are public in practice but not listed in `src/runtime/SUMMARY.md`. Fixing it means adding a public method to `src/runtime/` (an interface change) or changing how thumbnails render.
Done when: the editor uses only runtime public interfaces; picker and audio specs pass.
Needs: nothing (owner chose Option A, named public methods, 2026-12-14) | Depends on: none
Checked 2026-12-14: `grep stageRenderer` and underscore calls into runtime objects return nothing in `src/editor/` and `src/wallpaper/`. New public runtime methods: `SpinePlayer.renderFrame/unload`; `SceneController.relayout`, `bringSpriteToFront`, `spriteDrawOrder`, `setSpriteDrawOrder`, `bubbleKeys`, `bubbleBox`, `renderOnce`, `canvasPixels`, `pixelSignature`; `playAudioUrl` now holds the old private body (its early return had no callers). Non-underscore `SpineModel` members used through `sprite.model` are listed in `src/runtime/SUMMARY.md`. Old private names deleted. Full Electron run 93/93.

### B-019: Spine 3.x models drew nothing
From: found by agent (B-007a).
Type: bug | Status: done | Size: S
Modules: `src/runtime/` (`StageRenderer._frame`, `_rendererFor`, `SpineModel.draw`)
What: a stage holding only a 3.7/3.8 model renders 0 pixels; it draws only when a 4.x model drew earlier in the same frame (suspected GL state only the 4.x renderer sets). `playback.spec.js` "every supported Spine version loads" passes only because the default 4.0 sprite stays on stage. Affects the editor and exported wallpapers.
Done when: a stage with only a 3.7 or 3.8 model draws it; reproducing test added; full suite passes.
Needs: nothing | Depends on: none
Root cause: the 3.7/3.8 atlas parsers take page size from the parse-time stand-in texture (reported 1×1), so region UVs were in pixels; `attachPageTexture` attached the real texture without fixing them, so every lookup hit the transparent edge. The "needs a 4.x model first" symptom was a misreading: 3.x never drew. Also affected 3.x picker thumbnails and exported wallpapers.
Checked 2026-12-14: new tests in `playback.spec.js` ("a Spine 3.8 / 3.7 JSON model alone on the stage draws") failed with 0 pixels before and pass after (3.8 alone: 0 -> 84,979 pixels). Fix in `runtime-loader.js` (`STAND_IN_PX`, `attachPageTexture` rescales UVs once per page at load; no per-frame work). Full Electron run 91/91.

### B-007a: Lock/visibility state and persistence (split from B-007)
From: B-007 ("the state/persistence logic can proceed after B-001.3"; B-001.3 is done).
Type: feature | Status: done | Size: M
Modules: `src/runtime/` (scene state, drawing, hit-testing), `src/editor/` (`main.js` option + test hook, `stage/` lock enforcement)
Spec:
- Sprite records gain `locked`, `hidden` (booleans) and `hiddenParts`, `lockedParts` (part names). Saved in the stage/scene file only when set (older files load unchanged; files without flags serialise exactly as before).
- `SceneController` methods: `setSpriteLocked`, `setSpriteHidden`, `setPartLocked`, `setPartHidden` (each persists and emits `elementFlagsChanged`), and `spriteParts(sprite)` -> part names (Spine slot names; Live2D part ids; `[]` for image/GIF/video).
- New constructor option `applyHidden` (default `false`). Only when `true` are hidden sprites/parts skipped when drawing and hit-testing. The editor passes `true`; wallpapers keep the default, so exports still show hidden elements (DECISIONS 2026-12-14). Hidden sprites keep animating.
- Lock, editor side: a locked sprite can still be selected, but pointer drag, resize handles and keyboard nudges do not move or resize it. Lock on parts is stored only (nothing edits parts yet; B-009).
- Edge cases: part names unknown to the loaded model are kept, so a scene round-trips even when a model fails to load; flags survive variant changes.
- No UI controls (waits on D3); reachable through `window.__spineViewer.elements` for tests.
Done when: flags survive reload and scene-file round trip; hidden sprites/parts are not drawn or hit in the editor; an exported wallpaper still draws them; a locked sprite does not move on drag/resize/keys; full suite passes.
Checked 2026-12-14: new `tests/e2e/elements.spec.js` (6 tests: reload and scene-file round trip; no keys when unset; hidden sprite not drawn or hit; hidden Spine part changes pixels; locked sprite ignores real drag, resize handle, arrows and +/-; exported wallpaper still draws a hidden sprite). Full Electron run 89/89. Hidden parts checked on every bundled runtime 3.7–4.2 (throwaway spec). Frame loop with 30 sprites: 0.49 ms/frame before, 0.48–0.52 ms after (noise). Live2D hidden parts implemented but untested (no Cubism runtime in tests). Not blocked by lock (open question): Delete, scale control, perspective auto-size.

### B-017: Guide solver returns English status text
From: found by agent (B-015).
Type: refactor | Status: done | Size: S
Modules: `src/guides/perspective.js` (`solvePerspective`), `src/editor/guide-tools/perspective/` (panel status and guide rows)
What: `solvePerspective` returns user-facing `note` and `needs` sentences (e.g. "Add a guide to start."). Return codes plus numbers (e.g. camera height) instead, and turn them into the same text in the editor.
Done when: `src/guides/` holds no user-facing text; the panel shows identical text (pinned by a test); perspective specs pass.
Depends on: none
Checked 2026-12-14: `solvePerspective` returns codes (`needs`, `elementInfo.note`, plus `cameraHeightM`); the words moved to `src/editor/guide-tools/perspective/solver-text.js`, and the panel and `__spineViewer` debug hook show the same text. A Node sweep of 20,000 random guide sets comparing the old solver text with the new codes and text found 0 mismatches (13 of the 17 codes hit). A new test pins every string the sweep missed. Full Electron run 83/83.

### B-001: Restructure without changing behavior
From: owner request to start restructuring before taking on the TODO work.
Type: refactor | Status: done | Size: L
Modules: all of `src/`, plus import paths in `scripts/`, `tests/`, `esbuild.config.mjs` and `package.json`
What: migrate to the approved target map (DECISIONS 2026-12-14) one step at a time: B-001.4 → B-001.9 (done), then B-001.3, then B-001.10.
Done when: all steps are done, every module has an accurate `SUMMARY.md`, and the final structure is recorded in `DECISIONS.md`.
Checked 2026-12-14: every step left the build and full Electron suite passing (70 → 82 tests, with new layer, guide-maths and text tests); final structure recorded in `DECISIONS.md`; summaries are at or under their caps (`src/editor/SUMMARY.md` 43 lines); dependency directions match `MAP.md`; editor imports only public names, apart from the members listed in B-016. Not checked: `pnpm run dist:win`.

### B-001.10: Finish the migration
Type: refactor | Status: done | Size: S
What: check summaries against caps, remove leftovers, update `MAP.md` modules table, record final structure in `DECISIONS.md`.
Depends on: B-001.3
Checked 2026-12-14: MAP modules table and common tasks updated; final structure in DECISIONS.md; remaining exports used only inside their own file are not dead code.

### B-001.3: Split `editor/main.js` into editor sub-modules
Type: refactor | Status: done | Size: L
What: one step per sub-module, each verified: (a) scenes and persistence, (b) library picker and library switching, (c) inspector incl. audio and bubbles, (d) layers, (e) stage interaction and edit overlays, (f) chrome/layout. Also separate DOM-free sizing/depth logic in `perspective-ui.js` into `guides/`.
Done when: `main.js` only composes sub-modules; every sub-module has a `SUMMARY.md`; full test suite passes after each step.
Depends on: B-001.9
Progress: (a) done 2026-12-14: `src/editor/scenes/` (`createScenes(deps)` factory pattern); main.js 3763 → 3416 lines; full Electron run 70/70.
(b) done 2026-12-14: `src/editor/picker/` (picker, previews, library bar/switch/boot, folder drop; thumbnailer and preview-queue moved in); main.js → 2494 lines; full Electron run 70/70.
(c) done 2026-12-14: `src/editor/inspector/` (playback, appearance, audio panel, snippet trimming, bubbles; audio-snippet-editor moved in; unused `resetEdits` deleted); main.js → 1685 lines; full Electron run 70/70.
(d) done 2026-12-14: `src/editor/layers/` (`createLayers`); main.js → 1622 lines; full Electron run 70/70. No test clicks layer controls (B-014 adds one).
(e) done 2026-12-14: `src/editor/stage/` (sprite layout, edit overlays, pointer editing, sprite keys) and `src/editor/guide-tools/` (aspect guides, perspective tool owner); main.js → 1299 lines; full Electron run 71/71.
(f) done 2026-12-14: `chrome/`, `export-controls/`, `sprites/`, `scene-settings/`, plus `blob-data-url.js`; site-chrome moved into `chrome/`. main.js is now the composition root (730 lines: factory wiring, key router, test hook); full Electron run 71/71.
(g) done 2026-12-14: DOM-free logic moved from `perspective-ui.js` into `src/guides/` (`guide-settings`, `guide-elements`, `backdrop-frame`, `line-geometry`, `auto-size`, `depth-order`) with 10 new Node-side tests (`guides-math.spec.js`); the UI became `src/editor/guide-tools/perspective/` (10 files). Full Electron run 81/81. The guide overlay's per-frame `renderOverlay` was restructured with fewer allocations per frame, but not measured.

### B-015: Guide maths returns user-facing text
From: found by agent.
Type: refactor | Status: done | Size: S
Modules: `src/guides/perspective.js`, new `src/editor/guide-tools/perspective/height-text.js`
What: `POSE_BANDS` now carries ids instead of labels, and `poseLabel` became `poseBand` (returns an id). `formatHeight`/`formatLength` and the pose labels moved to `height-text.js`; the four editor importers were updated.
Checked 2026-12-14: a Node sweep comparing old and new functions (pose 0–6 in 0.005 steps plus edge cases, heights/lengths 0–3000 cm in both units) found 0 mismatches; `perspective-math.spec.js` pins band ids and displayed strings; full Electron run 82/82. The solver's `note`/`needs` text remains (B-017).

### B-014: Layer rename uses the same unsupported prompt
From: found by agent.
Type: bug | Status: done | Size: S
Modules: `src/editor/layers/`, new `src/editor/name-entry.js`
What: layer rename called `window.prompt` (unsupported in Electron). The prompt-free rename form moved from `scenes/scene-list.js` into `name-entry.js` (still marked PLACEHOLDER: not designed), and layers and scenes both use it. Field label for layers reuses the old prompt text "Layer name".
Checked 2026-12-14: new `tests/e2e/layers.spec.js` failed before the fix (no form appeared with `window.prompt` removed) and passes after it, covering trimmed rename, reload, Escape and blank input. Full Electron run 71/71. Like the B-012 test, it runs in Chromium with `window.prompt` removed rather than driving the Electron window. Behavior change: renaming a layer to its current name no longer commits.

### B-001.4–B-001.9: Move files into the approved modules
Type: refactor | Status: done | Size: M
What: moved files with no code change other than import paths into `src/guides/`, `src/runtime/`, `src/library/`, `src/export/`, `src/wallpaper/` and `src/editor/`. Updated `scripts/`, tests, esbuild entries, the `package.json` files list and path mentions in comments. Each module has a `SUMMARY.md`, and `src/SUMMARY.md` was replaced by them. `LIBRARIES.md` now documents the existing libraries.
Checked 2026-12-14: build and Chromium suite (67 passed, 3 Electron skipped) after every step; the final full run with Electron under Xvfb passed 70/70; `node scripts/build-pages.mjs` succeeded; `scan-assets` and `export-package` import cleanly in Node. Not checked: `pnpm run dist:win` (Windows installer).

Editor-controls verification (2026-12-14): build succeeded and all 70 Playwright tests passed with Electron enabled under Xvfb.

### B-003: Keep scale stable on release
From TODO: "le resets on releasing element, goes back to 1.00."
Type: bug | Status: done | Size: M
Modules: `src/` (`pinSprite`, `StageRenderer._layoutAll`, `applyAuto`)
What: preserve the displayed scale when moving/fitting a sprite without changing its rendered footprint.
Done when: a real pointer drag/release preserves non-default scale and size, including across reload.
Needs: nothing | Depends on: B-001.2
Checked 2026-12-14: Pointer drag and reload preserved the 1.35× value and the rendered height.

### B-004: Accept a manually entered scale
From TODO: "Make scale a manually enterable field as well. prevent reset."
Type: feature | Status: done | Size: S
Modules: `src/`, editor HTML (scale control)
What: a numeric value uses the same limits and scene persistence as the slider. Commit a valid number, clamp out-of-range input, and restore the current scale for blank input. No scene-format change.
Done when: manual and perspective scale can be entered and the slider reflects the value.
Needs: nothing for an unstyled numeric control | Depends on: B-003
Checked 2026-12-14: Typed manual and perspective values synced to the slider; blank and out-of-range input were checked.

### B-005: Keep perspective readouts from moving the scale track
From TODO: "Also, when using perspectives, scale descripitve text changes dynamically, chaniging the size of the bar, making it difficult to set certain scales."
Type: bug | Status: done | Size: S
Modules: `src/`, editor HTML/CSS (`syncScaleControl`)
What: decouple the slider width from changes in the pose description.
Done when: measuring the track before and after crossing a pose band yields the same width.
Needs: nothing | Depends on: B-004
Checked 2026-12-14: The previous pose change shrank the range by 114 CSS px; the updated track kept its width and horizontal position.

### B-012: Restore scene renaming
From TODO: "Scene name editing isnt currently working."
Type: bug | Status: done | Size: S
Modules: `src/` (`rebuildScenesPanel`, `renameScene`)
What: the existing pencil action must support renaming in Electron, where `window.prompt` is unavailable. Trim input and keep the current name on cancel/blank.
Done when: interactive rename (not a debug-hook call) persists across reload without relying on `window.prompt`.
Needs: nothing for an unstyled functional placeholder; final design by owner | Depends on: B-001.2
Checked 2026-12-14: The native HTML placeholder form saved a trimmed name with `window.prompt` unavailable; reload and Escape cancellation were checked.

### B-013: Limit the selection box to the selected element
From TODO: "The selection box should only appear around selected elements."
Type: bug | Status: done | Size: S
Modules: `src/` (`updateEditOverlays`)
What: show manipulation controls only for the active sprite, without discarding existing invalid-perspective warnings.
Done when: selecting a second sprite transfers its edit box, and nonselected sprites have no selection box.
Needs: nothing | Depends on: B-001.2
Checked 2026-12-14: Adding and selecting a second sprite transferred the edit box; the perspective-warning regression still passes.

### B-001.2: Extract scene-list rendering within `src/`
Type: refactor | Status: done | Size: S
Modules: `src/` (`rebuildScenesPanel`, `renderSceneList`)
What: separated list DOM rendering from the entry point while retaining scene state, callbacks and public entry points.
Done when: baseline tests pass unchanged. Checked 2026-12-14: build succeeded, Playwright 62 passed, 2 skipped.
Needs: nothing | Depends on: B-001.1

### B-001.1: Survey responsibilities and establish a baseline
Type: refactor | Status: done | Size: S
Modules: `src/`, `scripts/`, `electron/`, `tests/`
What: documented current structure and identified shared scene/library state, duplicate editor markup and mixed perspective UI/logic.
Done when: map is populated and baseline is known. Checked 2026-12-14: build succeeded, Playwright 62 passed, 2 skipped.
Needs: nothing | Depends on: none
