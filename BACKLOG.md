# Backlog

Original notes are preserved below from `TODO.MD`; items marked done include their verification.

## Questions for the owner

### Decision needed: Where should the editor and viewer responsibilities live? (B-001, B-010)
Context: `main.js` coordinates scene storage, the inspector, the library picker and stage controls. Scene playback is already shared with wallpaper exports, but the standalone viewer has no agreed boundary yet.
Constraints: preserve browser, desktop and wallpaper entry points and existing scene compatibility during restructuring.

| Current owner | Proposed target for review |
|---|---|
| `src/main.js` | Editor composition point plus editor-only scene, guide, inspector and layer sections |
| `src/scene.js`, `spine-player.js`, adapters | Shared playback runtime with explicit entry points, separate from editor and viewer controls |
| `perspective-ui.js`, `perspective.js` | Guide tools in the editor; guide solving independent of DOM |
| No viewer entry point | Standalone viewer shell consuming the agreed runtime boundary |
| `scripts/`, `electron/` | Unchanged until a viewer distribution target is chosen |

| | A: Incremental extraction | B: Replace editor internals behind existing entries | C: Keep module boundaries |
|---|---|---|---|
| What it is | Move one tested responsibility at a time | Build the target editor internals alongside the current ones, then switch | Keep changes inside `src/`; no new product boundary yet |
| How common | Common in maintained applications | Used when internal coupling warrants parallel implementation | Common for smaller refactors |
| Effort to implement | Medium to high | High | Low |
| Agent token cost, now | Roughly 30–50k across gated steps | Roughly 45–70k for parity and cutover | Roughly 5–15k for contained splits |
| Agent token cost, ongoing | Scoped feature code plus contracts | Scoped feature code plus contracts after cutover | Less initial navigation work, but cross-feature reads remain |
| Maintenance and readability | Ownership becomes clearer per step | Boundaries can be introduced together; parity must be maintained until cutover | No new inter-module contracts; composition stays coupled |
| Reversibility | Easy per step | Costlier after cutover | Easy per split |
| Main risk | Transitional coupling between migrated and unmigrated code | Regression at cutover | Standalone viewer architecture remains unresolved |

For B-010, confirm whether standalone means an independently deployable entry in this repo or a separately maintained project that consumes a shared runtime. Also specify target platforms (browser, desktop, or both).

### Design input needed: editor sections and standalone viewer (B-006–B-009)
Data available: selected element, guides, layers, model animation and variant lists.
Actions to cover: guide placement/editing, quick edits, layer/element management including locking and visibility, non-destructive inspection, coloring/cropping, hit markers and animation authoring.
States to cover: no selection, locked/hidden elements, unsupported model capabilities, and unsaved edits. For authoring, specify the first release scope and whether "save as a new animation" means an editor-only sequence or an asset other applications can play.

### Design input needed: empty-background perspectives (B-011)
Data available: no image calibration; the guide solver supports stage-relative coordinates. Supply the preset guide geometry, intended camera views, and whether presets apply automatically or only when chosen. Clarify whether both transparent and solid-color backgrounds count as empty.

## Ready

## In progress

## Parked

### B-001: Restructure without changing behavior
From: owner request to start restructuring before taking on the TODO work.
Type: refactor | Status: needs-decision | Size: L
Modules: `src/`, with entry-point impact subject to owner approval
What: document the current responsibilities, protect existing behavior and extract concerns within current boundaries before cross-module moves.
Done when: numbered migration steps are verified, remaining boundaries are approved, and the verified structure is recorded in `DECISIONS.md`.
Needs: decision above for cross-module work | Depends on: none

### B-001.3: Separate editor concerns behind the agreed runtime boundary
Type: refactor | Status: needs-decision | Size: L
Modules: `src/` (editor boot, scene storage, inspector, guides and renderer)
What: migrate scene state/persistence (M), inspector and layers (M), then guide/tool wiring (L), validating each step.
Done when: tests cover each moved responsibility; editor and wallpaper entry points retain behavior.
Needs: B-001 architecture approval | Depends on: B-001.2

### B-006: Define guide and quick-edit sections
From TODO: "perhaps following a restructuring and redesign of the app, we can focus on creating separate sections, akin to photo editing apps like gimp and photoshop. THere needs to be a section gor guides, perspective guides, etc. A section for quick edits to selected elements."
Type: design | Status: needs-design | Size: M
Modules: `src/` (inspector and perspective UI), editor HTML/CSS
What: wire existing guide and selection behavior to owner-specified sections.
Done when: both sections expose the approved controls and states.
Needs: section design | Depends on: B-001.3

### B-007: Manage layers and elements
From TODO: "A section for managing layers and elements, locking, toggling visibility, eetc.,"
Type: feature | Status: needs-design | Size: L
Modules: `src/` (scene and layer panel)
What: expose layer and element management including locking and visibility.
Done when: approved lock/visibility behavior works in the editor and persistence/export follows the approved semantics.
Needs: design and behavior for locking, visibility and persistence | Depends on: B-001.3

### B-008: Add non-destructive viewer controls and model editing
From TODO: "The main viewport serves multiple purposes, akin to blender. Primarily, it allows users to view the spine models, zooming rotating without affecting the model in the scene. But being able to colour it, crop, etc assigning hit markers for specific actions (chat bubbles/animations)"
Type: feature | Status: needs-design | Size: L
Modules: `src/` (renderer, editor interaction, bubble/animation actions)
What: inspect without changing scene transforms and edit model appearance/action regions via explicit controls.
Done when: viewer camera changes leave scene transforms untouched; authored changes follow approved hit and export semantics.
Needs: design and viewer boundary | Depends on: B-010

### B-009: Author animation sequences and edits
From TODO: "and configuring animations, along with animation sequences with the ability to set a series of animations with a click, ending at an idle state different to the previous idle state, being able to reverse it, being able to toggle individual elements like bd2 l2d allows, and even being able to customize animations by cutting them, reversing them, etc,. in order to save as a new animation."
Type: feature | Status: needs-decision | Size: L
Modules: `src/` (model playback and scene serialization)
What: define first-release sequencing and asset-editing support across model runtimes.
Done when: approved editing and sequencing behaviors round-trip in the selected save format.
Needs: output format, first-release scope and design | Depends on: B-010

### B-010: Support a standalone Spine viewer
From TODO: "the spine viewer mode will be a big undertaking, and needs to work as a standalone project as well."
Type: feature | Status: needs-decision | Size: L
Modules: proposed viewer entry and existing model runtime (`src/spine-player.js`)
What: define a shared playback boundary and the standalone distribution target.
Done when: the approved standalone build opens supported models without starting the scene editor.
Needs: viewer deployment and ownership decision | Depends on: B-001 architecture approval

### B-011: Bundle perspective presets for empty backdrops
From TODO: "Default perspectives bundled in for empty bg scenes."
Type: feature | Status: needs-design | Size: M
Modules: `src/` (`effective`, `newScenePerspective`, guide solving)
What: add approved stage-frame guide presets without replacing hand-authored guides.
Done when: presets apply under the approved empty-background rules and scene files retain the chosen guides.
Needs: specific presets and application rules | Depends on: none

### B-014: Layer rename uses the same unsupported prompt
From: found by agent.
Type: bug | Status: parked | Size: S
Modules: `src/` (`rebuildLayersPanel`)
What: layer renaming has the same Electron limitation as scene renaming.
Done when: a real desktop interaction renames a layer without `window.prompt`.
Needs: none once layer-management scope is approved | Depends on: B-007

## Done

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
