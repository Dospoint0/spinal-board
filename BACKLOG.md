# Backlog

Original notes are preserved below from `TODO.MD`; items marked done include their verification.

## Questions for the owner

Answered 2026-12-14 (round 2): `.spinal.json` uses inline steps per trigger (Option B; copy/paste and apply-to-all are editor actions); smooth resize originally used pica (superseded by B-040); D1/D2 layout details, rotation, blend modes, backdrop adjustments, per-sprite scene-fit effects and overall zoom are specified (see the local `DECISIONS.md`, 2026-12-14 entries). Work reaches `main` through a test→main PR at milestones.

For a new chat: start with `MAP.md`, this backlog, and each module's `SUMMARY.md`. Bring local `AGENTS.md`, `DECISIONS.md` and `LIBRARIES.md` separately if needed; never commit them.

### Open for confirmation
- Handles when zoomed: read as "keep scaling with zoom; constant on-screen size is a long-term goal" (DECISIONS 2026-12-14). Confirm or swap.

All D1–D5 design questions are answered (local `DECISIONS.md`, 2026-12-14). Deferred ideas live in `LONG_TERM_GOALS.md`.

## Ready

Order agreed 2026-12-14: effort and safety first, foundations before what builds on them. Phase 1 done (B-028, B-029, B-030, B-038; PR #2 merged). Phase 2: B-042 first, then B-040 and B-041, then runtime B-031a → B-032a → B-033a → B-034a–B-036a; B-010 plumbing and B-039 layout in parallel. Phase 3: editor wiring (B-031b, B-032b, B-033b, B-034b–B-037). Phase 4: B-007 layers UI, B-008/B-010 asset configurer, B-021 PNG tools, B-009 authoring, B-022 saving. While the owner is away: park anything needing an answer and move on to the next smallest easily changed step.

### B-031: Sprite rotation
From: owner D2 answers 2026-12-14.
Type: feature | Status: B-031a done / B-031b waits on B-039 | Size: M
Modules: (a) `src/runtime/` (layout, drawing, hit-testing, serialisation); (b) `src/editor/` (quick-edit slider + number, rotate handle on the selection box, lock)
What: per-sprite `rotation` in degrees around the asset centre, saved only when nonzero, drawn in the editor and wallpapers, composes with mirror. Lock blocks rotation; perspective auto-size ignores it. (b) slider + number in quick edit; on stage, Photoshop style: hover just outside a corner, then drag.
B-031a done 2026-12-14: rotate the camera around the fitted model centre; hit-testing inverts rotation, mirroring composes first, and saved scenes and offline exports retain the angle. Fit geometry is unchanged for perspective sizing. 181/181 tests including Electron and the built Pages artifact passed.
B-031b done when: the slider/number and on-stage handle work, including lock and stage zoom. Needs: nothing | Depends on: B-039

### B-032: Sprite blend modes (Normal, Multiply, Screen, Additive)
From: owner D2 answers 2026-12-14.
Type: feature | Status: B-032a done / B-032b waits on B-039 | Size: L
Modules: (a) `src/runtime/` (StageRenderer, backdrop); (b) `src/editor/` (selector)
B-032a done 2026-12-14: `blendMode` saved/exported; non-Normal sprites drawn whole offscreen then blended in one premultiplied shader pass; backdrop colour/image/video drawn in WebGL only while a visible non-Normal sprite exists, CSS restored after. Pixel tests pin each mode, translucent Multiply, Normal above a blend, CSS↔GL cover match for image and video, switch-back, offline export. 30 Normal sprites: 0.110 → 0.104 ms/frame. 190/190 incl. Electron.
What: per-sprite blend mode, saved and exported. Owner decision 2026-12-14: the backdrop stays a CSS background/video by default; while at least one sprite uses a non-Normal mode, the runtime draws the backdrop (image or video, same cover framing) inside the WebGL canvas so the modes blend with it, and switches back when none do.
Done when: (a) each mode blends with the backdrop and sprites behind it in the editor and wallpapers; the CSS and WebGL backdrop paths match pixel-for-pixel within tolerance; Normal-only scenes keep today's frame cost; (b) selector in quick edit.
Needs: nothing | Depends on: (b) B-039

### B-033: Backdrop adjustments
From: owner D2 answers 2026-12-14.
Type: feature | Status: B-033a done / B-033b waits on B-039 | Size: L
Modules: `src/runtime/` (backdrop drawing and saving), `src/guides/` + `src/editor/guide-tools/` (guides follow the backdrop transform), `src/editor/` (appearance panel in background mode)
B-033a done 2026-12-15: `bg.adjust` { tint, brightness, rgb, scale, x, y, rotation } saved/imported/exported; adjusted images draw into one stage-sized canvas (colour baked once) shown on the CSS path and uploaded on the WebGL path, so both match; guides use the same placement via `imageFrame(..., place)`. Tests: normaliser, colours, surround colour, guides on image features under scale+move+turn, CSS↔GL ≤3/255, reload/reset, offline export. 194/194 incl. Electron. B-033b: background-mode panel controls + stage dragging.
What: tint, brightness, RGB channels, scale/position and rotation for backdrop IMAGES (videos: long-term), saved in the scene and exported. Default framing stays cover (largest crop that fills the scene); scaling down shows the scene background colour around it. Perspective guides follow the backdrop. Edited from the appearance panel in background mode (panel controls plus dragging on the stage in that mode); with no selection the panel shows the background.
Done when: each adjustment shows in the editor and an exported wallpaper; guides stay on the same image features after scale/move/rotate; full suite passes.
Needs: nothing; adjustments must render identically on the CSS path and the WebGL path (B-032) | Depends on: B-032a; B-039 for controls

### B-034: Per-sprite light / colour grade
From: owner D2 answers 2026-12-14 (scene-fit effects, per sprite, "Scene look" section).
Type: feature | Status: ready | Size: M
Modules: (a) `src/runtime/`; (b) `src/editor/` Scene look section
What: a per-sprite light colour and strength (colour grade) applied on top of tint/brightness/RGB, saved and exported.
B-034a done 2026-12-15: `grade { color, strength }` folds into the model colour (× (1 − s + s × light)); saved, reloaded, reset by Reset edits; pixel-tested. 196/196 incl. Electron.
Done when: grade changes pixels as specified in editor and wallpaper, round-trips; controls in Scene look; full suite passes.
Needs: nothing | Depends on: (b) B-039

### B-035: Per-sprite contact shadow
From: owner D2 answers 2026-12-14.
Type: feature | Status: ready | Size: M
Modules: (a) `src/runtime/` (shadow drawn under the feet, before the sprite); (b) editor Scene look section
What: optional soft shadow under a sprite's floor anchor with size, softness, darkness and offset/direction (off by default), following mirror, scale, rotation and perspective size; saved and exported.
B-035a done 2026-12-15: `shadow { size, softness, darkness, offset, direction }`; one small premultiplied quad per shadow before its sprite, flat on the ground under the rotated feet, mirrored offset. Pixel + geometry tests, offline export. 30 shadowed sprites: 0.148 ms/frame median, same as without. 202/202 incl. Electron.
Done when: shadow draws under the feet in editor and wallpaper, follows movement, round-trips; frame cost measured with 30 sprites.
Needs: nothing | Depends on: (b) B-039

### B-036: Per-sprite depth haze
From: owner D2 answers 2026-12-14.
Type: feature | Status: ready | Size: M
Modules: (a) `src/runtime/` (fade toward a haze colour), `src/guides/` (depth amount from the solved perspective); (b) editor Scene look section
What: optional per-sprite haze colour and strength, scaled by the sprite's perspective depth; without solved perspective the haze uses its strength alone.
B-036a done 2026-12-15: `haze { color, strength }` + saved `hazeDepth` (0 near .. 1 far, `hazeDepth(ppm, nearPpm)` in src/guides, fed by the perspective tool; null without a solve). Hazed sprites composite offscreen without moving the backdrop into WebGL. Tests: maths, pixels, farther sprite deeper, offline export. 200/200 incl. Electron.
Done when: farther sprites get more haze with perspective on; round-trips and exports; full suite passes.
Needs: nothing | Depends on: (b) B-039

### B-037: One-shot auto-match colour
From: owner D2 answers 2026-12-14.
Type: feature | Status: ready after B-039 | Size: S
Modules: `src/editor/` (button in Scene look), DOM-free sampling helper in the module that owns it
What: a button samples the backdrop around the selected sprite and sets that sprite's tint and light/colour grade; the user can adjust afterwards. Nothing stays live.
Done when: on a known-colour backdrop the button sets a predictable tint; manual edits afterwards persist; full suite passes.
Needs: nothing | Depends on: B-039

### B-039: Editor layout per D1/D2
From: owner layout direction and D1/D2 answers 2026-12-14.
Type: design (owner-specified) | Status: ready after Phase 1–2 | Size: L
Modules: `src/editor/` (chrome, inspector, guide-tools, layers, stage), both editor HTML pages, `style.css` (existing pixel-art language and themes)
What: top left: scenes and library picker. Top bar left: Add, Edit, Reset edits, Clear; right: Preview, Export, Open folder, Theme, Sound, Credits. Bottom-left strip: guides button (pops out the perspective panel with the aspect-ratio select; controls ordered by the agent), overall zoom, selected element name, active layer, target aspect + this screen's resolution, sprite count (n / 30), key hints for the current mode. Right panel: quick edit (scale, tint, opacity, blend mode, rotation), then the remaining sections, then "Scene look"; layers list below it. Background and Volume live in the appearance panel's background mode. Appearance panel switches between background and selected asset and shows the background with nothing selected; other panels with nothing selected show "Select an item to begin editing".
Done when: every existing control remains reachable and its tests pass with updated selectors; new layout states tested; screenshots provided for owner review.
Needs: nothing further | Depends on: B-038, B-031a, B-034a–B-036a

## In progress

None.

## Parked

### B-043: Server export keeps only the first variant used for each character
From: found by agent while reviewing B-041.
Type: bug | Status: parked | Size: S
Modules: `scripts/export-package.mjs` (`planCharacter`)
What: the server registry returns early for a repeated character id even if a later sprite uses a different variant. This predates B-041; the browser packager plans each referenced variant.
Done when: export a scene with two variants of the same character; both keep their own playable assets and usable companions in the server package.
Needs: nothing; separate checkpoint outside the current recovery order.

### B-026: Verify the Windows installer on a Windows runner
From: found by agent (follow-up to B-001 and B-001.4–B-001.9).
Type: improvement | Status: parked | Size: S
Modules: Electron packaging (`package.json`, `electron/`).
What: run `pnpm run dist:win --publish never` on a Windows runner and verify install, launch and uninstall. Do not release the verification artifact.
Done when: the build completes successfully and the installed editor opens and uninstalls on Windows.
Checked 2026-12-14: Windows x64 unpacked app was produced, but electron-builder failed when running its NSIS executable through Wine 11.23 (`ERR_ELECTRON_BUILDER_CANNOT_EXECUTE`), both on Wayland and under Xvfb after moving the download cache into the workspace. The installer is not verified.
Needs: Windows runner access. | Depends on: none.

### B-022: Save edited assets (companion file, folders, backups)
From: owner answers 2026-12-14.
Type: feature | Status: parked (writes); read path is B-030 | Size: L
Modules: `scripts/` (file writes, backups), `src/library/` (find companion files), `src/runtime/` (read/apply), browser folder-access path, editor controls
What: companion file `name.spinal.json` next to a skeleton holds sequences, part toggles, hitboxes and triggers (skeleton unchanged; Spine JSON rewrite later). Save to a separate remembered folder or in place with per-save undo until server shutdown. On the website, use folder access where supported and browser-private backups swept on next start; otherwise offer ZIP download.
Done when: versioned data round-trips, the loader reads it, and both save destinations work without unintended overwrite or loss of undo history. Missing or unusable optional metadata must leave the base model loadable; companions must not add picker cards or variants.
Needs: nothing for the read path (B-030; inline steps decided 2026-12-14). Writes stay parked (below). | Depends on: B-020b (done).
Next after the decision: pin the versioned decoder with tests, associate companions with the corresponding skeleton variant, and load optional metadata without changing the skeleton. Verify server, browser-folder and offline wallpaper read paths before adding writer routes.
Writes remain parked: the unshipped server draft is in local Git stash `c0fc41a877e0770b29b5490db1faa91df6c38cc3` (not on `origin/test`; carries unrelated copy-plumbing changes too). Do not restore its routes directly: first enforce trusted editor authorization and user-granted destination, canonical path containment and exact dependencies, conflict-safe writes/undo, and private backup cleanup on shutdown. No companion write endpoints are enabled in the shipped branch.

### B-021: PNG image-editing toolset
From: owner answer 2026-12-14.
Type: feature | Status: needs-design | Size: L
Modules: `src/pixel-editing/` (B-021a), `src/runtime/` (per-sprite replay), asset configurer UI
What: crop (required), existing colour/flip tools reused, plus resize, rotate, colour adjust, eraser, brush, fill and colour key. Edits are per-sprite replayable scene settings by default, with an option (with warning) to save to file.
Done so far: B-021a (pure edit-list core) and B-021b (scene storage and replay in the editor and wallpapers). Smooth resize is B-029. Remaining: authoring controls, saving to file; brush/eraser skipped for now (owner 2026-12-14).
Needs: D4 for UI and tool interactions. Approved library list in `MAP.md`; no new dependencies installed. | Depends on: B-022 for saving to file

### B-006: Define guide and quick-edit sections
From TODO: "perhaps following a restructuring and redesign of the app, we can focus on creating separate sections, akin to photo editing apps like gimp and photoshop. THere needs to be a section gor guides, perspective guides, etc. A section for quick edits to selected elements."
Type: design | Status: specified (now B-039) | Size: M
Modules: `src/editor/` (inspector and guide tools), editor HTML/CSS
What: wire existing guide and selection behavior to owner-specified sections.
Done when: both sections expose the approved controls and states.
Needs: nothing (D1, D2 answered 2026-12-14; carried out as B-039) | Depends on: B-001.3

### B-007: Manage layers and elements
From TODO: "A section for managing layers and elements, locking, toggling visibility, eetc.,"
Type: feature | Status: needs-design | Size: L
Modules: `src/runtime/` (scene state), `src/editor/` (layers)
What: lock and hide both stage sprites and model parts (Spine slots / Live2D parts). Flags are saved in the scene file; hidden elements still show in exported wallpapers.
Done when: lock/visibility work in the editor, survive save/reload and scene-file round trip, and exports ignore the hidden flag.
Needs: nothing (D3 answered 2026-12-14: rows show type icon and name on the left, eye, lock and edit grouped on the right; list on the right below properties; model parts only inside the asset configurer) | Depends on: B-039

### B-008: Add non-destructive viewer controls and model editing
From TODO: "The main viewport serves multiple purposes, akin to blender. Primarily, it allows users to view the spine models, zooming rotating without affecting the model in the scene. But being able to colour it, crop, etc assigning hit markers for specific actions (chat bubbles/animations)"
Type: feature | Status: needs-design | Size: L
Modules: `src/runtime/`, `src/editor/` (stage), `src/viewer/`
What: inspect without changing scene transforms and edit model appearance/action regions via explicit controls.
Done when: viewer camera changes leave scene transforms untouched; authored changes follow approved hit and export semantics.
Needs: no further D4 decisions for approved scope | Depends on: B-010 standalone plumbing (done), B-007 for layer-row entry

### B-009: Author animation sequences and part toggles
From TODO: "and configuring animations, along with animation sequences with the ability to set a series of animations with a click, ending at an idle state different to the previous idle state, being able to reverse it, being able to toggle individual elements like bd2 l2d allows, and even being able to customize animations by cutting them, reversing them, etc,. in order to save as a new animation."
Type: feature | Status: needs-design | Size: L
Modules: `src/runtime/` (model playback, asset writing), `src/editor/`
What: first release covers click-triggered animation sequences, bone-following hitboxes with triggers, and Spine part toggles. Save with the model in a `.spinal.json` companion first; rewriting Spine JSON is a later option. Live2D authoring, reversing and trimming are deferred.
Done when: an authored sequence/part toggle saves into the asset and plays back from it.
Needs: nothing (D5 answered 2026-12-14: steps as a vertical list with drag handles; copy/paste/apply-to-all via right-click menu and Ctrl+C/V; Play button per action) | Depends on: B-022, asset configurer (B-008)

### B-010: Support a standalone Spine viewer
From TODO: "the spine viewer mode will be a big undertaking, and needs to work as a standalone project as well."
Type: feature | Status: standalone plumbing done; shared configurer planned for Phase 4 | Size: L
Modules: `src/viewer/`, `viewer.html`, `src/runtime/`, `src/editor/`
What: reuse one asset-configurer implementation in the standalone browser viewer and embedded editor. D4 approved opening files/folders by button or drag/drop, a tool order for Spine and PNG, and keeping unsaved file-level edits as a draft when leaving embedded mode. Both embedded entry points are approved: the layer-row edit button and the edit control near the selected asset's transform controls.
Done when: both hosts open the shared configurer, with the approved tools and draft behavior. Standalone controls are marked placeholders until the Phase 4 wiring.
Needs: nothing further for approved D4 scope | Depends on: B-008 and B-007 for embedded integration

## Done

### B-010 standalone plumbing: Browser viewer entry
From: owner approval to build the read-only viewer in Phase 2.
Type: feature | Status: done 2026-12-14 | Size: M
Done: `/viewer.html` opens local Spine sets and media by file/folder picker or drop without booting the editor or saving a scene. Both local serving and the built Pages artifact were checked; 176/176 integrated tests including Electron passed. The shared configurer's editing tools and embedded host remain in B-008/B-010 Phase 4.

### B-041: Companion arrival status and export checks
From: owner answers 2026-12-14 (B-030 follow-ups).
Type: feature | Status: done 2026-12-14 | Size: S
Modules: `src/runtime/`, `scripts/`, `src/export/`, `src/editor/export-controls/`, Electron file list
Done: re-emit `loaded` with the same text on current companion settlement; no second event when there is no companion. Both packagers keep usable companions, omit invalid ones and return paths with reason codes; the editor warning wording is provisional. 167/167 tests including Electron, Pages build, and packaged Linux Electron `app.asar` decoder/import smoke check passed.

### B-040: PNG resize uses the browser's built-in high-quality resize
From: owner, 2026-12-14 (replaces B-029; baked resize remains in `LONG_TERM_GOALS.md`).
Type: improvement | Status: done 2026-12-14 | Size: S
Modules: `src/pixel-editing/`, `src/runtime/png-replay.js`, package manifests and lockfiles
Done: browser-native `smooth` via an injected hook; existing pica filter names normalise to `smooth`, and the core still runs without a DOM. Removed pica from both lockfiles and the bundles. Verified fractional alpha edges, work budget, both offline export paths, 163/163 full tests including Electron, and the Pages build.

### B-042: Speech bubbles while the view is zoomed
From: found by agent (B-038).
Type: bug | Status: done 2026-12-14 | Size: S
Modules: `src/runtime/speech-bubble.js`
Done: measure text and drag in stage px independent of view zoom. Reproduced the oversize bubble before the fix; all 11 focused bubble/zoom tests passed after it, including stable bubble size at 200% and 40 screen px of drag moving the bubble 20 stage px.

### B-038: Overall stage zoom (view only)
From: owner layout direction (D1) 2026-12-14.
Type: feature | Status: done | Size: M
Changed: new `src/editor/view-zoom/` (CSS scale on `#stage-content` inside a scrolling `#stage-scroll`; one `clientToStage` conversion used by stage editing and the perspective tool). Field 10–800 % + Fit (PLACEHOLDER controls in the bottom bar), Ctrl/Cmd + wheel around the pointer, Ctrl +/−/0 (0 = Fit = 100 %); browser page zoom blocked. Never saved; resets to Fit on scene load; preview and exports ignore it. Restructure first (stage content moved into one box, no visible change at 100 %).
Checked 2026-12-14: new `zoom.spec.js` 6/6 (byte-identical scene file, keys, wheel anchor, drag at 200 %, overlay alignment at 50 %/200 %, scene reset). Phase 1 merged: full suite with Electron 160/160.
Follow-ups: speech bubbles measure and drag in screen px while zoomed (runtime fix, Phase 2); overlay handles scale with zoom (design question); Electron menu zoom shortcuts not checked.

### B-030: `.spinal.json` v1 read path
From: B-022 (owner chose inline steps per trigger, 2026-12-14).
Type: feature | Status: done | Size: L
Changed: `src/runtime/companion-format.js` (pure decoder: frozen copy, codes only, limits, untrusted keys ignored; shapes through `src/drawing/` `normaliseShape`) and `companion-load.js` (parallel fetch, `model.companion` set just after `loaded`, null on any failure with a coded console warning). The shared scanner puts `companion` on variants with a `<stem>.spinal.json` beside the skeleton (server manifest and browser folder library); companions never become cards or variants. Server and browser exporters copy companions verbatim and the offline wallpaper loads them.
Checked 2026-12-14: `companion-format.spec.js` 8/8, `companion.spec.js` 2/2 (server + folder library, both exports offline, broken companion still loads), `library.spec.js` 9/9; full suite 144 passed, 3 skipped on the branch; after merging with B-029, the affected specs 33/33.
Open (owner): arrival signal for `model.companion`; validating companions during export (see Questions).

### B-029: Smooth PNG resize through pica
From: owner choice 2026-12-14 (B-021 remainder).
Type: feature | Status: done | Size: M
Changed: `src/pixel-editing/smooth-resize.js` runs `lanczos3`, `lanczos2`, `hamming`, `box` through `pica/pica_main` (`features: ["js"]`: identical bytes in Node, editor and wallpapers; no workers or WASM). `applyEdits` is async; `png-replay.js` awaits it with its own smooth-resize weight; `SpinePlayer.loadImageAsset` awaits replay before disposing the current model and re-checks its load token.
Checked 2026-12-14: three Node tests (sizes, dark-fringe metric ≤ 1 vs 22–24 naive, determinism, limits) and new `png-resize.spec.js` (editor, budget fallback, offline server export); full suite 140 passed, 3 skipped. Switching to `pica/pica_main` saved ~20 KB per bundle; PNG specs 23/23 after. Timings at 2048² in `src/pixel-editing/SUMMARY.md`.
Open (owner): see "Questions for the owner" (smooth-resize budget; lanczos light rim).

### B-028: Regression test for PNG edits after a character swap
From: found by agent (B-021b).
Type: improvement | Status: done | Size: S
Changed: `png-replay.spec.js` swaps a cropped `samples/sample.png` sprite to `img01.png` through `#character-btn` and picker search, then back.
Checked 2026-12-14: the replacement draws at its 96×96 source size and saves no `imageEdits`; swapping back restores 48×24 and the original list. 5/5 repeats; full suite 135 passed, 3 skipped. Mutating the built bundle (replay on any character; save under any character) made the test fail at the matching assertion.

### B-021b: Replay saved PNG edits on load
From: B-021 (owner-approved per-sprite edit lists).
Type: feature | Status: done | Size: M
Changed: PNG sprites accept an optional `imageEdits` list (`{ v: 1, ops }`, normalised by `src/pixel-editing/`) that is replayed once from the decoded original in the editor and in wallpapers (`src/runtime/png-replay.js`). Source files and URLs are unchanged. Valid lists persist even when replay is skipped, including unsupported resize methods. Lists are omitted for non-PNG, empty or unknown-version input and are tied to the sprite's original character. Replay limits: 4096 px per side, 4,194,304 px total, a weighted work budget and `MAX_TEXTURE_SIZE`; above these, or without a 2D canvas, the original image loads. No authoring UI (waits on D4).
Checked 2026-12-14: `png-replay.spec.js` covers independent replay of one PNG by three sprites across import and reload, invalid/non-PNG lists and unavailable canvas. Server and browser offline-export tests check baked edits and rendered aspect. Full Chromium + Electron suite: 137 passed.

### B-027: Include the renderer in media-only wallpaper exports
From: found by agent while testing B-021b.
Type: bug | Status: done | Size: S
Root cause: both packagers copied Spine runtimes only when a Spine model was exported, but still images, GIF, video and Live2D draw through the Spine 4.1 compositor. A PNG-only wallpaper therefore drew nothing.
Changed: the final packaged registry picks runtimes for both script tags and copied files: all versions with any Spine model, only 4.1.56 for media-only scenes, and none for empty scenes. The server exporter also now escapes `<` in inline scene JSON, as the browser exporter already did.
Checked 2026-12-14: Node smokes in both modules failed before and passed after (PNG, GIF/video, Live2D, mixed, empty). The two PNG-only offline Playwright tests are kept as regressions. Full suite: 137 passed. `scripts/SUMMARY.md` added.

### B-023: Move runtime load error wording to the editor
From: found by agent (B-018).
Type: refactor | Status: done | Size: S
Changed: runtime-owned load failures now emit `errorCode` and associated data; browser/vendor messages pass through as native diagnostics. `status-text.js` reconstructs the existing editor wording. Console diagnostics for runtime-owned failures use the code.
Checked 2026-12-14: formatter tests pin the complete wording table and fallback, browser tests pin the Cubism script and GIF HTTP failure paths, and all 132 Chromium + Electron tests passed. Static Pages build passed.

### B-011b: Perspective master switch
From: owner follow-up to B-011.
Type: feature | Status: done | Size: M
Changed: a native panel button (placeholder styling/label) toggles perspective without changing the independent auto-size or depth-order settings. OFF hides guides and warnings and suspends sizing, depth order and calibration. New scenes start ON; older saves use their prior auto-size setting for the master switch. The panel itself never seeds a preset. An explicit off→on transition over an empty backdrop with no guides applies eye level; the preset selector is hidden for nonmatching guides.
Checked: eight perspective browser tests cover real controls, sizing/order suspension, warnings, preset matching, legacy migration, reload and scene-file import; guide settings tests pin the saved defaults. Full Chromium + Electron suite: 128 passed.

### B-024: Keep bubble sample lines in the inspector
From: found by agent (B-018).
Type: refactor | Status: done | Size: S
Changed: the sample lines moved unchanged to `bubble-controls.js`; export used only the shared font settings, so no exporter change was needed.
Checked: all five bubble and export tests pass.

### B-025: Mirror around the asset centre
From: owner report that mirror flipped around screen centre and lost the floor anchor.
Type: bug | Status: done | Size: M
Changed: mirror now reflects around the asset centre in both fitted and pinned layouts. Live `x` follows the on-screen centre; the serialized mirrored `x` keeps the old convention for compatibility. The inspector keeps the anchor, including when the sprite is locked.
Checked: three browser regressions cover off-centre mirror/anchor, drag and nudge, and legacy import/reload (`editor-controls.spec.js`).

### B-020b: Save hitbox outlines as polygons or thick strokes
From: owner follow-up to B-020.
Type: feature | Status: done (core) | Size: M
Changed: primitive and lasso drawing aids return polygons; saved strokes are open paths with width and round caps/joins. Optional open/closed smoothing is available in the core; Alt and its tooltip are deferred to the drawing UI.
Checked: 11 drawing-math tests pass.

### B-021a: Replay per-sprite image edits on RGBA buffers
From: owner chose replayable edit lists (B-021).
Type: feature | Status: done (core) | Size: M
Changed: versioned list and pure replay for crop, flip, quarter-turn rotate, nearest resize, colour adjustment, colour key and fill. The scene/runtime and UI do not use it yet. Brush/eraser and browser resize paths remain separate work.
Checked: 13 pixel-editing tests pass; in a 2048×2048 Node smoke benchmark, per-op medians ranged from 2 to 28 ms.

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
Checked 2026-12-14: `src/guides/presets.js` (`PERSPECTIVE_PRESETS`: eyeLevel 160 cm / horizon 0.5, lowAngle 50 cm / 0.75, highAngle 300 cm / 0.25; three height posts each, aspect-independent) solves exactly on 16:9, 9:16 and 1:1 (Node tests). Initial editor integration applied eye level on panel open; B-011b supersedes that trigger. `#persp-preset` is a placeholder with labels "Eye level", "Low angle", "High angle" and accessible label "Preset". Three new tests in `perspective.spec.js` (one import wait fixed: it waited on a transient `#status` text; 8 repeats 56/56). Full Electron run 109/109.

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
