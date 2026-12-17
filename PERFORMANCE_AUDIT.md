# Spinal Board performance audit

Read-only source review of revision 49d4d07, 2026-12-17. The measurements below use synthetic data with the existing code. They do not establish real GPU speed or end-to-end startup time. The probes ran independently of the workspace build and browser suite.

## 1. Flat folders spend most scan time matching audio

**Measured, high confidence.** In `src/library/library-scan.js`, `collectFileItems` (302–334) calls `attachAudio` (214–220) per item. Each call builds a regular expression and tests every file, even in a folder containing only PNGs. With 4,000 images and ten clips that is 16,040,000 filename tests plus scanner overhead. The same scanner serves desktop and browser libraries.

The scanner probe used Node v26.15.0. Synthetic flat root, memory-only listing, unique PNG names, 0 or 10 matching mixed-case numbered OGG clips. The probe compared source with an in-memory variant that collects audio candidates once per fresh listing and runs the original matching expression only on those candidates. Each pair of manifests passed deep equality before timing. Median milliseconds of five warm runs per case, rounded to 0.1 ms.

| PNGs | Current, no audio | Candidate, no audio | Current, 10 clips | Candidate, 10 clips |
|---:|---:|---:|---:|---:|
| 500 | 4.7 | 0.6 | 4.5 | 0.9 |
| 1,000 | 15.1 | 0.9 | 15.5 | 1.5 |
| 2,000 | 44.4 | 1.5 | 44.3 | 3.3 |
| 4,000 | 166.5 | 4.8 | 165.2 | 5.1 |

**Implementation.** Pass a filtered list from the folder traversal, scoped to that inspection. Leave audioBase and audioDir assignments intact even when no clips exist. Avoid caching across scans. In an initial probe, reusing a mutated file array across scans produced stale results with an identity cache. The table uses new arrays. Filtering still has quadratic worst case with thousands of matching audio files. If that workload matters, index candidates by exact stem and by stem without a final numeric suffix. Preserve source order, regex case semantics, escaped punctuation and ambiguous matches such as `hero_01.wav` matching both hero and hero_01. Include missing atlases, single-asset folders, rescans after adding audio, and both binary skeleton suffixes in tests. A related `found.some` check in `skeletonsIn` (142) can use a Set of successful case-sensitive stems. This latter improvement is unmeasured.

## 2. Skip unchanged animation uploads and invisible Cubism draws

**Measured calls.** The call-count probe invokes the actual StageRenderer._frame and SpineModel.gifTick with stub GL, texture and canvas painting callbacks. With 60 simulated display callbacks at 60 Hz, a loaded GIF starting at frame 0 with 100 ms delays painted 9 changes yet requested 60 texture updates. When paused it painted 0 changes and requested 60 updates. These counts exclude initial load. They measure JS calls, not actual GPU transfers.

**Implementation.** `src/runtime/spine-player.js` lines 1120–1154 and 2257–2294. Mark GIF pixels dirty whenever the canvas is painted, including initial load or restart. Clear the flag only after a successful upload. Keep hidden GIF progression and patch painting so reveal uploads the latest canvas even after looping. Test pause, resume, seek/restart, non-looping end, hidden/reveal, source replacement and frame skipping. For video sprites investigate decoded-frame notifications with fallback and teardown for seek, pause, source replacement and disposal. The backdrop already uses a media/time guard in `blend-compositor.js` 184–199. Video currentTime may advance between decoded frames.

**Source evidence.** The same frame loop calls Live2D.render before checking hidden. `live2d.js` 568–582 clears the offscreen color and depth buffers and draws the model. Keep Live2D.update in SpineModel.update (1089), move only render below the visibility check. Verify motion continuity, masks and first visible frame with an owner-provided Cubism runtime. No Cubism benchmark obtained.

## 3. Keep picker work proportional to changes

**Measured calls.** `src/editor/main.js` 155–171 refreshes the picker on each add/remove even while closed. `picker/picker-view.js` 225–232 scans every cell, toggling two classes. In the same count probe, 30 successive refreshes after incremental additions to 4,000 stub cards issued 240,000 classList.toggle calls. These are calls, not necessarily style mutations or layout passes. `applyPickerView` 144–161 walks the grid, disconnects and re-observes unrendered visible previews, then refreshes all membership markers again.

**Implementation.** Derive current marker IDs from the at-most-30 sprites and active character, then update only the union of previously marked and newly marked IDs via gridCells.get. Reset marker tracking on library replacement. Keep duplicate character instances correct when removing one. Test closed and reopened picker, mode changes, search, cross-folder results, library switch, active sprite change and last-copy removal. Measure browser traces of startup and typing for mixed 500/4,000/10,000 item libraries. Keep the existing viewport-based preview queue.

**Larger change requiring interaction review.** `main.js` 838 and `picker-cards.js` 14–65 eagerly create seven elements and a click listener per asset, or 28,000 elements for 4,000 cards. Mounting only matched or visible rows can reduce DOM memory further, with trade-offs for scroll, focus, keyboard navigation, search, responsive reflow, test selectors and preview observer lifecycle. Establish latency and heap profiles before changing rendering strategy. Preserve existing owner-directed behavior.

## 4. Avoid repeat scene snapshots

**Source evidence.** `src/runtime/scene.js` 517–523, 1554–1568, 1918–1936. Each successful add persists the growing stage, then restoreSprites persists the final state. With persistence enabled, 30 successful additions alone plus the final call traverse 495 sprite records for serialization. Named-scene loading suppresses the named auto-save but leaves the runtime's legacy storage writes active. During ordinary edit saves, `src/editor/scenes/named-scenes.js` 258 discards the state provided to onPersist and calls saveCurrentSceneState (92–105), which captures the same stage again before merging missing assets and writing the scene list. `stage/rotate-handle.js` 93 triggers this on each changed angle. Its edit-overlay refresh duplicates the one in `main.js` 217–223 when in edit mode.

**Implementation.** Reuse the provided snapshot for the named-scene merge, copying arrays before appending missing entries. Keep manual save callers working. Avoid duplicate rotation overlay refresh if event-order checks confirm equivalence. Consider coalescing persistence within synchronous bulk restore only after checking callback count and intermediate-state contracts. Changing durable save timing or event contracts needs owner review. Count captures, writes and bytes for empty/full restores and continuous rotation. Verify saved order, missing-library placeholders, reload, lock state and perspective.

## 5. Profile full-surface compositing before redesign

**Source-derived volume.** `src/runtime/blend-compositor.js` 158–179 copies the full destination for every composited sprite, including Normal with haze. A 3840×2160 RGBA8 surface represents 31.64 MiB. Five effect sprites at 60 Hz imply 9.27 GiB/s of logical copies alone, excluding clears and shader work. This is hypothetical resolution and cadence, not measured bus traffic. Normal scenes without effects already bypass it.

First inspect GPU timings at actual drawing-buffer sizes. For Normal plus haze, mode 4 algebra simplifies to premultiplied source-over after applying haze. Test a dedicated path using fixed-function source-over blending on the isolated layer, skipping the destination copy/sample while retaining whole-sprite isolation. Compare transparent edges, blend order, offsets, masks, crop, heterogeneous runtimes, shadows and alpha with pixel checks. Larger options include bounded copies with conservative animated geometry, or changing framebuffer ownership to avoid full copies. These involve clipping correctness or memory trade-offs. Changing renderer architecture, module contracts or rendering fidelity requires owner direction.

## Scope and limits

Followed MAP, runtime, library, editor, picker, layers, stage and scenes summaries into the cited symbols. Layers already distinguish structural redraws from state refreshes. The picker already limits preview work and Spine already parallelizes atlas texture loads. No changes proposed to their public interfaces. No generated or vendored source inspection. No real browser, disk, Electron, Cubism or GPU timings. No owner decisions needed for this audit.

## Animation browser check after implementation

In a separate headless Brave check, a temporary copy of the bundled skeleton contained 305 animations, 322 bones and 307 slots. On a 1280×720 viewport, six successive cycles changed the search field programmatically and forced layout by reading list height. Searching `299 atkl` found one result in 0.9–6.0 ms. The broader query `attack` returned 301 results in 4.8–8.1 ms. Clearing the query took 3.6–5.8 ms. These are local synchronous filter and layout times, excluding painting, input latency and thumbnail work. The extra entries repeated animation data, so this check says little about the cost of playing a production skeleton.

## Reproducing the probes

1. Use the public library scanner with a directory listing that returns a new array of graphic0.png through graphicN.png, no child directories, and an empty file head. Add Graphic0_01.ogg through Graphic9_01.ogg for the second case. Run each scanner once and compare complete manifests using Node strict deep equality. Time five invocations of each with performance.now and take the middle elapsed value. The prototype used a WeakMap keyed by the fresh array to reuse its filtered filenames within a scan. Use a folder-local variable in production to avoid stale data.
2. For GIF upload counts, drive the renderer frame callback with one GIF model, 20 frames of 100 ms each, starting at index zero. Pass timestamps 1000 + i × 1000 / 60 ms and delta 1 / 60 s for i from 0 through 59. Use the actual GIF tick method and count calls to the paint and texture update methods with test doubles. Repeat with pause enabled.
3. For picker counts, use 4,000 grid cells whose classList.toggle increments a counter. Add one sprite to the scene map before each of 30 refreshes. Count invocations without attaching a DOM. Measure actual browser style work separately before predicting a frame-rate gain.

All prototype changes were temporary. None of these findings require sacrificing the current module boundaries. The compositor alternatives in section 5 warrant a separate decision only after a real GPU trace.
