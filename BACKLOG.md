# Backlog

Original notes are preserved below from `TODO.MD`; items marked done include their verification.

## Questions for the owner

Answered 2026-12-14 (round 2): `.spinal.json` uses inline steps per trigger (Option B; copy/paste and apply-to-all are editor actions); smooth resize originally used pica (superseded by B-040); D1/D2 layout details, rotation, blend modes, backdrop adjustments, per-sprite scene-fit effects and overall zoom are specified (see the local `DECISIONS.md`, 2026-12-14 entries). Work reaches `main` through a test→main PR at milestones.

For a new chat: start with `MAP.md`, this backlog, and each module's `SUMMARY.md`. Bring local `AGENTS.md`, `DECISIONS.md` and `LIBRARIES.md` separately if needed; never commit them.

### Open for confirmation (owner 2026-12-15: ask one at a time, with more detail)

#### Asked 2026-12-16 (B-093), no answer yet: Q5 where do the asset's Save buttons go in the Asset view?
Today: Save in place / Save to a separate folder, Undo save and the save status come with the viewer's bar, so they sit in the bottom strip after zoom, rotation and background. Options: leave them there; the top bar's right end, shown only in the Asset view; the top of the right panel under "Asset settings". Cheap to change later. Work continuing meanwhile: they stay in the strip.

#### Answered 2026-12-16 (B-092, B-093): Q1-Q4
Q1 in-place Asset view (Option A; options were A in-place view, B styled overlay). Q2 view controls in the bottom strip. Q3 Animations and Parts open, the rest collapsed, hitbox drawing settings only while drawing, open/closed kept for the session. Q4 drop the B-088 variants; the two app themes only. Built (B-092, B-093; DECISIONS 2026-12-16).

#### Answered 2026-12-16 (questions 1–5, 11–15; DECISIONS "Open questions round 3"): keep current behaviour everywhere
1. Converted old bubble steps wait for their bubble (uniform rule). 2. A stopped action leaves its voice and bubble running (stopping them: LONG_TERM_GOALS). 3. Old-step reading code stays (removal: LONG_TERM_GOALS). 4. Step editor line numbers from 1 (file stores 0). 5. Only a bubble's own lock blocks it. 11. "Position on stage"/"Auto position" only in the bubble panel. 12. Bubble panel reached as today (alternatives and a shortcut: LONG_TERM_GOALS). 13. No bone control for a drawn hitbox (redraw). 14. End idle stays a plain dropdown (hover preview: LONG_TERM_GOALS). 15. Playback idle changes only the stage sprite (preview follow: LONG_TERM_GOALS).
#### Answered 2026-12-16 (B-087 hold trigger, questions 16–18)
16. Hold threshold 450 ms. 17. A hold plays the sprite's voice/bubble like a click. 18. A looping hold action finishes its current loop after release, then returns to idle (stage and configurer Interact done).

#### Answered 2026-12-16 (B-087c): question 19
19. Option A: new public `scene.endSpineActionAfterPass(spriteId) -> boolean`; the configurer Interact calls it on release (DECISIONS 2026-12-16). Done.
<!-- question 19 options kept below for reference -->
Decision was: how does the configurer's Interact preview end a held looping hold after its current pass (Q18)?
Context: the stage does it inside the runtime (`releaseSprite` → the run's `endAfterPass()`). Interact plays the draft's hold action with `scene.playSpineAction` on its own timer, and no public runtime member can end a looping action after its pass (`stopSpineAction` cancels at once). A spec reproduces it (`viewer-hold-actions.spec.js`, `test.fixme`); a probe fix passed 15/15 but used a runtime-internal getter.
| | A: new scene method | B: publish the run handle | C: option on playSpineAction | D: route Interact through press/release |
|---|---|---|---|---|
| What it is | `scene.endSpineActionAfterPass(spriteId) -> boolean` | make `model.spineActionRun` and `run.endAfterPass()` public as they are | `playSpineAction(id, action, { held: true })` returns a handle with `release()` | install the draft with `setSpriteSpineEdits` and use `pressSprite`/`releaseSprite` |
| Effort | low | low | medium | medium |
| Ongoing cost | one more scene member | exposes the action-run object | changes a public call's return shape | none in runtime |
| Behaviour change | none | none | none | Interact also plays the sprite's default voice, bubble and hold-to-play animation; loses Playing/Played feedback |
| Reversibility | easy | costly once used widely | medium | easy |
Work done meanwhile: failing spec committed as fixme; probe diff at `.hermes/cache/scratch/cfg2-interact-loop-probe.diff`.
Design input (B-056, placeholders): bubble panel wording (section names "Speech bubble", "Bubble look"; Visible, Locked, Size, Colour, Theme colour, Opacity); the colour field shows white while the theme fill is used; bubble row name "Speech bubble", `message` icon, placed right after its sprite on All; pick priority (bubble before sprite where they overlap); Delete and arrow keys do nothing while a bubble is selected.
Design input (configurer wave 2026-12-16, placeholders): Spine Crop menu (name "Crop", place after Colour, number form in skeleton units, Apply / "Clear crop"; whether an on-canvas crop rectangle is wanted, for Spine and PNG); configurer shortcut help (dialog bottom-right, keyboard only, no "?" button inside the dialog).
Design answers 2026-12-16 (asked one at a time): B-067 top-bar overflow "More" menu: placeholder kept as the final design. B-087 Press select (Click/Hold beside Trigger): placeholder kept as the final design. Decide later (still placeholders): bubble panel and rows (B-056), per-step Voice/Bubble controls (B-069), Spine Crop menu and on-canvas rectangle (B-078), configurer help placement (B-076; a "?" button in the configurer tabled in LONG_TERM_GOALS). B-088 stays parked.

### Design input needed: speech-bubble elements (B-056)
Data available: per bubble `hidden`, `locked`, `visible` (sprite/group flags), `colour` (fill), `opacity`, `scale` (placeholder range 0.25–4), place; theme fill alpha (visual-novel 0.6–0.9); onomatopoeia shape has no body.
Actions it must support: eye toggle, colour, opacity, scale.
States to cover: hidden bubble in Edit mode (placeholder: not drawn at all); custom colour on a translucent theme (placeholder: keeps the theme alpha, opacity on top); colour on onomatopoeia (placeholder: no effect; alternative would tint the lettering); stacking (placeholder: bubbles above all sprites, on-screen order = order shown, hit-test order = sprite draw order).
Placeholder in place: yes (`src/runtime/speech-bubble.js`).

### Design input needed: per-step Voice and Bubble controls (B-069 d)
Data available: the step's animation, voice, bubble, parts; model animation and slot names; the scene's clip names (editor only); line index up to 999; text up to 200 characters.
Actions it must support: Voice none / line n / next / clip by name; Bubble none / line n / next / own text.
States to cover: change that would empty a step (refused); Clip offered only with clip names from the host or an existing clip; Text or Clip with no value saves nothing until filled; Repeat/Speed hidden without an animation.
Placeholder in place: yes (native selects and inputs in `src/viewer/action-step-speech.js`; wording "Voice", "Bubble", "Line", "Next", "Clip", "Text").

### Answered 2026-12-16: top bar overflow trigger and menu (B-067): the placeholder is the final design
Data available: the top-bar controls that don't fit, in the owner's order.
Actions it must support: open/close the menu; use every moved control.
States to cover: nothing overflowing (no trigger), some controls moved, most controls moved (≈700 px).
Placeholder in place: yes ("More" button in the existing style, column of moved controls in the Scenes popover style; `src/editor/chrome/top-bar-overflow.js`).

### Answered 2026-12-15 (evening; DECISIONS 2026-12-15 "Loop flag format, …")
B-009 loop flag: action-level `loop`, format v2, v1 dropped (B-065). Spine reset: pixel-styled "reset" button in the configurer menu (B-066). Top bar: overflow menu now, alternatives in LONG_TERM_GOALS (B-067). B-061 click priority and B-052 swap: keep current, alternatives tabled in LONG_TERM_GOALS. Local-server writer stays Electron-only (browser grant flow after all phases, LONG_TERM_GOALS). B-056 layout: configurer right side with collapsible menus; context-based right edit panel.

All D1–D5 design questions are answered (local `DECISIONS.md`, 2026-12-14). Deferred ideas live in `LONG_TERM_GOALS.md`.

### Asked and answered 2026-12-15 (triage of B-044–B-060)
Answers are in DECISIONS 2026-12-15. Decided later the same day: B-056 per sprite (A), icons Pixelarticons (A), B-052 'copy beside the source' dropped, looping sets never block clicks. Still open: B-009 where the loop flag lives (owner asked for a fuller explanation).

#### Answered 2026-12-15 (B-066: pixel-styled reset button in the configurer menu): reset a sprite's Spine edits (B-052)
Data available: the sprite's Spine edits (parts, hitboxes, actions) and the asset's file companion.
Actions it must support: drop the sprite's edits so it uses the file again (the PNG tools already have a reset).
States to cover: no edits, edits present, reset refused.
Placeholder in place: no (no control exists; the code path `onSpineEdits(null)` is ready).

#### Decided (B-057, 2026-12-15: Option A, Pixelarticons): source for the royalty-free type and category icons
Context: element type marks become icons, and category panels get dot/icon indicators. No icon set exists; the bundled fonts have only a few symbols (Press Start 2P has ♪ ♥ ★ but no image/film/figure shapes).
| | Option A: Pixelarticons (library) | Option B: bundled-font glyphs only | Option C: owner supplies icons |
|---|---|---|---|
| What it is | Copy only the needed SVGs from the MIT `pixelarticons` package (24×24 pixel grid, `currentColor`); no runtime dependency | Use whatever symbols the bundled OFL fonts have | Owner draws or picks files; agents wire them |
| Quality bar | MIT; ~125k weekly downloads; releases through 2026; handcrafted by Gerrit Halfmann; tiny (a few SVG files) | already shipped | n/a |
| Effort / tokens now | low | low, but icons won't say image/video/model | low once provided |
| Ongoing | add `LIBRARIES.md` + CREDITS entry | none | none |
| Main risk | style may differ from the fonts | glyphs don't fit the meanings | waits on the owner |

#### Decided 2026-12-15 (Option A, v1 dropped; B-065) (B-009): where the "loop the set" flag lives in `.spinal.json`
Context: the owner said loop applies to the whole set, not to single animations. The v1 format stores `loop` on each step; the player refuses any action with a looping step. Also: a click during a running action does nothing, so a looping set would block clicks on that sprite until something else stops it.
| | Option A: `loop` on the action, format v2 | Option B: keep v1, add an optional action `loop`; step `loop` becomes invalid | Option C: keep v1; a one-step action's step `loop` means "loop the set"; multi-step looping not offered |
|---|---|---|---|
| What it is | Version bump; v1 files are read and their step loops dropped with an issue code | Same file version; old step loops reported and dropped | No format change |
| Effort | medium | low–medium | low |
| Reversibility | costly (files in the wild) | costly | easy |
| Main risk | two versions to read | v1 files mean two things over time | multi-step sets can't loop |
Plus: can a click interrupt a looping set (otherwise it blocks clicks), or does a looping set only make sense as the ending idle?
Work continuing meanwhile: click routing for non-looping actions (looping ones keep the old click behaviour, PROVISIONAL). The B-052 and B-059 tables are decided (B: per sprite; A: separate group flag).
Clarifications: B-044 new scale limit; B-047 picking accuracy; B-049 meaning of "used" and always-on vs switchable; B-053 anything beyond the Firefox answer; B-057 filter semantics; B-058 collapse saved or view-only; B-060 meaning of "a scene" and saved vs editor-only; B-056 what a bubble element can do. Design input: B-045 icon; B-047/B-048/B-050/B-051 preview gestures (pick, box, pan, zoom anchor); B-055 help menu; B-058/B-059 layer-row controls; B-057 toggle. Decisions below, plus B-054 (revisit the repository decision now or later).

#### Decision needed (B-052): where do scene-level Spine asset edits live, and whom do they apply to?
Context: the owner wants configurer edits (colour, parts, hitboxes, actions) saved in the scene and shown in the wallpaper by default, with saving to the file as an option. Today only PNG edits go into the scene (per sprite); Spine drafts live in memory until a file save.
Constraints: must work on Firefox (no folder access); exports must carry the data; the `.spinal.json` v1 decoder already validates this exact data.

| | Option A: per asset+variant in the scene | Option B: per sprite in the scene | Option C: asset+variant default with per-sprite overrides |
|---|---|---|---|
| What it is | Scene file holds one companion-shaped draft per asset+variant; every sprite of that asset uses it | Each sprite stores its own draft, like PNG `imageEdits` today | Scene holds a per-asset draft; a sprite may override it |
| How common | Common for engine asset overrides (one override per asset) | Same model the project already uses for PNG edits | Common in engines with prefab/instance overrides |
| Effort to implement | medium | medium | high |
| Agent token cost, now | runtime scene format + export + configurer target | same as A, plus per-sprite routing (exists for PNG) | A + B plus merge rules |
| Agent token cost, ongoing | low | low | medium (merge rules to read) |
| Maintenance and readability | one copy per asset | duplicates when several sprites share an asset | most rules to keep straight |
| Reversibility | easy (scene format version) | easy | costly once scenes use overrides |
| Main risk | can't vary two sprites of one asset | edits made on one sprite don't reach its siblings | complexity; surprising which edit wins |

Also open with it: should PNG edits follow the same rule (they are per sprite today)?

#### Decision needed (B-056): where are speech-bubble settings stored once edited in the configurer?
Context: bubble settings are per sprite in the scene and edited in the inspector; companion actions can already show a bubble. The note moves editing into the configurer (module `src/viewer/`, which owns asset edits).

| | Option A: per sprite in the scene (as today) | Option B: in the asset (companion / B-052 asset draft) | Option C: asset default, per-sprite override |
|---|---|---|---|
| What it is | Configurer edits the opening sprite's bubble settings | Bubble settings belong to the asset; every sprite of it shares them | Asset default plus per-sprite changes |
| Effort to implement | low–medium | medium (companion format v2 field or B-052 storage) | high |
| Agent token cost, ongoing | low | low | medium |
| Reversibility | easy | costly once files carry it (file format) | costly |
| Main risk | configurer edits differ from other asset edits | format change; all sprites of an asset speak alike | most rules |

#### Decision needed (B-059): how does a whole-layer / whole-category eye or lock combine with element flags?

| | Option A: separate group flag (Photoshop, Figma, Blender collections) | Option B: group button sets every element's flag |
|---|---|---|
| What it is | Layer/category has its own flag; an element is hidden if it or its group is; element flags are kept | No stored group flag; pressing it writes every element's flag |
| Effort to implement | medium (scene format + runtime `applyHidden` check) | low (layers UI only) |
| Agent token cost, ongoing | low | low |
| Reversibility | easy | easy |
| Main risk | scene format addition | turning the group back on loses which elements were individually hidden |

## Ready

Phase 3 done 2026-12-15 (B-031–B-037, see Done). Phase 4: stage elements (B-007), shared configurer (B-008/B-010), PNG authoring/scene edits (B-021), Spine companion authoring/preview (B-009), and safe file saving (B-022) verified. B-009 wallpaper click routing waits on the owner's loop/retrigger answer.

Order agreed 2026-12-14: effort and safety first, foundations before what builds on them. Phase 1 done (B-028, B-029, B-030, B-038; PR #2 merged). Phase 2: B-042 first, then B-040 and B-041, then runtime B-031a → B-032a → B-033a → B-034a–B-036a; B-010 plumbing and B-039 layout in parallel. Phase 3: editor wiring (B-031b, B-032b, B-033b, B-034b–B-037). Phase 4: B-007 layers UI, B-008/B-010 asset configurer, B-021 PNG tools, B-009 authoring, B-022 saving. While the owner is away: park anything needing an answer and move on to the next smallest easily changed step.

Triage 2026-12-15 (19 new TODO notes → B-044–B-060); owner answered the same day (DECISIONS 2026-12-15). Done 2026-12-15: B-044–B-053, B-055, B-057–B-061, B-064, B-009 click routing. Evening 2026-12-15: B-062, B-065, B-066, B-067, B-068 done; backdrop drag rule and touch-only swipe applied. Next: B-063 PNG refresh (in progress), then B-056 (plan confirmed). Waiting on the owner: remaining confirmations, B-067 trigger/menu design.

Triage 2026-12-16 (15 TODO notes → B-075–B-088). Order: B-082 (small fix), then configurer layout B-079/B-080/B-081 and B-083/B-084 (src/viewer/, after B-074), then editor B-075/B-076 (after the B-056 editor step frees src/editor/). Owner answered B-077, B-078, B-085–B-087 the same day; next waves: B-078 + B-087b (runtime, then viewer), B-085/B-087a (viewer + editor), B-075–B-077 (editor). Design for later: B-088 (owner: "the two ui changes above can be saved for later").

Triage 2026-12-16 (evening, 3 TODO notes → B-092, B-093). Both wait on question Q1 (configurer as an in-place view or a styled overlay), asked 2026-12-16, no answer yet. Owner asked for questions one at a time; the queue is in B-093.

### B-092: Escape doesn't take you back to Edit; the configurer is a view, not a menu
From TODO: "Pressing escape in asset config mode doesnt take you back to edit, asset config section is an alternate view, not a menu."
Type: bug / improvement | Status: in-progress (built 2026-12-16; owner check pending) | Size: L (in-place view, with B-093)
Modules: `src/editor/asset-configurer-view.js` (was `asset-configurer-dialog.js`), `src/editor/main.js` (`onKeyDown`), `src/viewer/` Escape handlers (`part-selection.js`, `animation-combobox.js`, `action-steps-editor.js`)
Found 2026-12-16 (probes in headless Chromium and Electron under Xvfb, not kept): Escape already closes the configurer after opening by button, Shift+E or a row's Edit, and after clicking the canvas, the animation list, a tool, a menu heading, the zoom field or a checkbox; Edit mode stays as it was. Escape needs a second press after a search field with text (the browser clears the field first) and after the help, a selection box, the step picker or the step menu (each takes the first Escape: "one at a time", DECISIONS 2026-12-15). Not reproduced, so the failing case is unknown.
Done 2026-12-16 (Q1 = in-place view): the configurer is the editor's Asset view (`#app[data-view="asset"]`): preview in the stage area, menus in the right panel, view controls in the bottom strip; a Scene/Asset switch in the top bar (PLACEHOLDER: not designed); Shift+E and Escape (nothing nested open; the More menu closes first) go back to the Scene view with Edit mode as it was. Specs: asset-configurer, shortcut-help, collapsible-sections, desktop (Electron).
Done when: from every focus in the configurer, Escape returns to the editor in Edit mode after at most the nested-close presses the owner confirms; spec covering each focus case.
Needs: the owner's check; if Escape still fails for them, the exact case.

### B-093: Asset configurer UI rework (theme, layout, less information at once)
From TODO: "Improve the UI in the asset config menu. implement best practices and follow the theme that is used for the app. Use conventions of image editing apps and other creative workflow apps such as blender, etc.," / "Ask questions where there are conflicting options. The goal is to make the workflow easy, not overload the user with information, and to improve the looks."
Type: design (owner-directed: the agent follows best practice and the app theme, asking where options conflict) | Status: in-progress (built 2026-12-16; Q5 open, owner check pending) | Size: L
Modules: `src/viewer/` (`asset-configurer.js` `buildLayout`, `preview-tools.js`, new `menu-open-state.js`, `hitbox-controls.js`), `style.css` (Asset view and configurer theme rules), `src/editor/` host, `index.html`/`editor.html`
Supersedes: B-088 (parked colour/layout variants); the owner now asks for the app's own theme instead of variants (Q4 answered 2026-12-16: drop the variants).
Before (screenshots 1280×800 and 1920×1080, 2026-12-16): a full-screen dialog with no header; a raw control bar (Close, Zoom/Rotation fields, Background, status text running into the Transparent label: "Transparentloaded", save controls); a bulleted animation list; a free-floating tool strip; large h2 headings unlike the editor's small upper-case panel headings; a bulleted Parts list; the hitbox form always shows Bone, Shape, stroke width, Name, Draw/Cancel, Rename/Remove; menus have no panel background.
Done 2026-12-16: Q1-Q4 (DECISIONS 2026-12-16). Menus use the editor's small upper-case headings, panel colours and dashed section rules; no list bullets; selection in the theme's selection colour; form fields one per row; status as its own read-out. Only Animations and Parts start open, the choice is kept for the session; hitbox Shape/width/Cancel show only while drawing. The bar sits in the bottom strip (scene facts, Guides and zoom hidden there). Right panel titled "Asset settings" (PLACEHOLDER: wording). Full suite 355 passed, 4 skipped; Electron desktop spec passed.
Questions: Q1-Q4 answered. Q5 where Save/Undo save go (bottom strip as now / top bar right / top of the right panel): asked twice, no answer yet; they stay in the strip meanwhile.
Done when: the owner accepts the result at 1280×800 and 1920×1080 in both themes; existing viewer, configurer and layout specs pass (updated where the layout moves).
Needs: Q5; the owner's look at the result.

### B-075: Shortcut help popover is too small for its text
From TODO: "The text displayed in the help menu is huge, make the pop-up box taller and wider, currently too small."
Type: improvement | Status: done 2026-12-16 | Size: S
Modules: `src/editor/shortcut-help/`, `style.css` (`#shortcut-help-panel`)
What: owner direction: the popover gets taller and wider so the list fits without cramped scrolling. Text size unchanged.
Done when: at 1280×800 and 1600×900 the help shows each group without horizontal scrolling, and is taller and wider than now; shortcut-help spec checks the size against the viewport.
Checked 2026-12-16: taller and wider popover kept inside the window (placeholder sizes); shortcut-help spec; integrated full suite 336/336 (4 skipped).

### B-076: Shortcut help shows only the shortcuts of the current view
From TODO: "Dont show unrelated shortcuts in the menu (asset configurer shortcuts in editor view)"
Type: improvement | Status: done 2026-12-16 | Size: S
Modules: `src/editor/shortcut-help/` (`SHORTCUT_GROUPS` gains a context; `createShortcutHelp` filters)
What: in the editor the "Asset configurer" group is hidden; while the configurer is open, "?" shows the configurer group (and the shortcuts that still work there).
Done when: editor view lists no configurer shortcuts; with the configurer open the configurer group is listed; shortcut-help spec.
Done 2026-12-16: groups name their view; the editor help no longer lists the configurer group (shortcut-help spec). Remaining: "?" never reaches the help while the configurer dialog is open, so the configurer-view list can't show yet.
Checked 2026-12-16 (configurer view): with the configurer open, "?" (not while typing) shows a help inside the dialog listing only the configurer group (PLACEHOLDER: not designed: bottom-right of the dialog, keyboard only, no "?" button there); Escape closes the help first, the next Escape the configurer. The configurer group now matches the viewer's real key handlers (added "?", Escape for the step animation picker/menu, Up/Down/Home/End in the Animations list, Up/Down on a step's drag handle; "Copy / paste the action's steps"). shortcut-help spec.

### B-077: Keyboard shortcut to open the asset configurer
From TODO: "add a shortcut to switch to asset configuration mode asw"
Type: feature | Status: done 2026-12-16 | Size: S
Modules: `src/editor/main.js` (`onKeyDown`), `src/editor/shortcut-help/shortcuts.js`
What: Shift+E (owner 2026-12-16) opens the configurer on the selected sprite (same as the configurer button; nothing selected → nothing happens) and closes it again. Plain E stays Edit mode: `onKeyDown` today accepts "e" and "E" for Edit mode, so Shift+E must no longer toggle it.
Done when: Shift+E opens/closes the configurer, E alone still toggles Edit mode, both guarded while typing, listed in the help; spec.
Checked 2026-12-16: Shift+E opens/closes (not while typing, in preview, with the button disabled or nothing selected); plain and Caps Lock E toggle Edit mode; listed in the help. asset-configurer spec.

### B-078: Crop for Spine assets
From TODO: "where is the crop tool for spines?"
Type: feature | Status: done 2026-12-16 | Size: M–L
Modules: `src/runtime/` (companion format: optional crop rect; Spine drawing clips to it; hit tests and bounds respect it), `src/viewer/` (crop tool for Spine, like the PNG crop), `.spinal.json` v2 (additive optional field)
What: the configurer's crop tool also works on Spine models: the crop rectangle is stored in the `.spinal.json` companion (and in per-sprite Spine edits until saved, like other companion edits, B-052), so every sprite of the model draws only inside it. Rectangle space: the model's own (skeleton/setup) coordinates so it follows the sprite's position, scale and rotation.
Done when: cropping in the configurer clips the preview and, after save, every sprite of the model on the stage and in exports; clicks outside the crop don't hit the model; reset removes it; specs (companion format, runtime pixels, viewer tool, export).
Needs: nothing | Depends on: runtime wave (wip/b069) and configurer wave (wip/cfg) finishing
Done 2026-12-16 (runtime): optional companion/spineEdits field `crop { x, y, width, height }` in skeleton units (`invalidCrop`; null = absent; encoded only when set); every sprite of the model draws inside it (depth mask, also rotated/mirrored and through the blend compositor); hit tests ignore points outside it; bounds/modelRect limited to it; draft preview `scene.setSpineDraftCrop` / `clearSpineDraftCrop` (`src/runtime/model-crop.js`). companion-format + spine-crop specs. Next: configurer crop tool (src/viewer/).
Checked 2026-12-16 (configurer): Crop menu for Spine models after Colour (PLACEHOLDER: not designed: name "Crop", native number form X/Y/Width/Height in skeleton units, Apply and "Clear crop", no on-canvas rectangle, same as the PNG crop form); fields start from the crop in effect, else the setup bounds; Apply writes the draft companion crop, goes to `onSpineEdits` (per-sprite spineEdits) and saves; the preview clips via `setSpineDraftCrop`; Clear crop and Reset (B-066) remove it; a bad or refused rectangle reverts. viewer-crop spec (incl. ZIP save) + runtime spine-crop spec (stage, hit tests, export). Viewer restructure first: Actions coordination moved to `spine-action-authoring.js` (no behaviour change).

### B-079: Parts list uses several columns when there is room
From TODO: "often the parts list takes up the whole right side, subdivide it into multiple columns if widht permits"
Type: improvement | Status: done 2026-12-16 | Size: S
Modules: `src/viewer/spine-part-controls.js`, `style.css`
What: owner direction: the parts list flows into as many columns as the configurer's right side fits (CSS columns/grid, minimum column width from the longest typical slot name).
Done when: at 1600 px wide the list shows ≥2 columns, at narrow widths 1; filter, box and animation filters still work; viewer spec.
Checked 2026-12-16: fills as many 12em columns as fit (2 at 1280 wide, 1 at 640), rows left to right; search, box and animation filters still work. viewer-layout spec; integrated full suite 329/329 (4 skipped).

### B-080: Parts box scrolls on its own; hitboxes and actions stay visible
From TODO: "bound the box that contains the parts, you can scroll inside the box, but the hitboxes, actions, etc should all be visible asw"
Type: improvement | Status: done 2026-12-16 | Size: S
Modules: `src/viewer/` (configurer right side), `style.css`
What: owner direction: the parts list gets a bounded height with its own scroll; the Hitboxes and Actions menus below stay on screen without scrolling the whole side.
Done when: with spineboy (many slots) open at 1280×800, the hitbox and action menus are visible while the parts list scrolls inside its box; viewer spec.
Checked 2026-12-16: the Parts list scrolls in its own box (min 14em; Electron 33 cap 40vh). At 1280×800 Hitboxes is fully visible but only the Actions heading and its top fit (showing all of Actions would leave the parts almost no room; see B-088). viewer-layout spec.

### B-081: Animation list on the configurer's left side
From TODO: "in asset config, left side should ave animation list (scrollable element, can be cycled through w arrow keys when menu is focused); selected animation there plays onloop."
Type: feature | Status: done 2026-12-16 | Size: M
Modules: `src/viewer/` (`animation-select.js`, configurer layout), `style.css`
What: owner direction: a scrollable animation list on the configurer's left; Up/Down move the selection while the list has focus; the selected animation loops in the preview. Replaces the animation select only where the configurer shows it (standalone viewer too unless a reason not to appears).
Done when: list shows every animation; arrow keys cycle when focused (not when typing elsewhere); the selection loops in the preview; viewer spec.
Checked 2026-12-16: listbox on the far left (editor dialog and /viewer.html), inside the collapsible Animations menu; Up/Down wrap, Home/End; keys only while focused; selection loops. `animation-list.js` replaces `animation-select.js`. viewer-layout + viewer specs.

### B-082: Perspective toggle says "Enable" while enabled
From TODO: "in perspective menu, enable perspective should say disable, while enable"
Type: bug | Status: done 2026-12-16 | Size: S
Modules: `src/editor/guide-tools/perspective/guide-panel.js` (`enableButton`)
What: the button text was always "Enable perspective"; it now reads "Disable perspective" while perspective is on.
Done when: text follows the state after each toggle; perspective spec.
Checked 2026-12-16: perspective spec failed on "Disable perspective" before the fix, passes after; perspective + editor-layout specs 18/18.

### B-083: Hitbox bone defaults to the bone under the drawing
From TODO: "root bone of hitbox should automatically be set to the one underneath it."
Type: improvement | Status: done 2026-12-16 | Size: S
Modules: `src/viewer/hitbox-controls.js`, `hitbox-drawing.js`, `part-finder.js` (parts at a point)
What: when drawing a hitbox, the Bone select is set to the bone of the topmost visible part under the shape (start point, else centre); the user can still change it. No part under it → keep the current choice.
Done when: drawing on the head picks the head bone; drawing off the artwork keeps the previous bone; viewer spec.
Checked 2026-12-16: a finished hitbox goes on the bone of the topmost visible part under its start point (else centre); off-artwork keeps the current bone; drawing on the head picks `head`. viewer spec. Open: no control to change a drawn hitbox's bone (question 13).

### B-084: Hovering an animation in the actions dropdown previews it
From TODO: "hovering over an animation in the dropdown in actions should play that animation."
Type: feature | Status: done 2026-12-16 | Size: M
Modules: `src/viewer/action-field-controls.js` (animation control), preview playback
What: browsers don't report hover over native `<select>` options, so the step's animation control becomes a minimal list-box (PLACEHOLDER: not designed) whose hovered/keyboard-highlighted entry plays in the preview; leaving or choosing returns to the chosen one.
Done when: hovering an entry plays it in the preview; choosing sets the step; Escape/leave restores; viewer-action-steps spec.
Checked 2026-12-16: picker with a popup list (`animation-combobox.js`, `animation-audition.js`); hover/arrow plays the entry; leave, Escape, Tab, outside click or choosing restores; None kept. Limits: a preview replaces a running looping Play (not restored); no previews during a finite Play. viewer-action-steps spec. Open: End idle picker (question 14).

### B-085: The sprite's animation controls also in the configurer
From TODO: "base animations should also be able to be edited in the asset configuration menu"
Owner 2026-12-16: "move the animation controls that are currently in the main wallpaper editing view into asset config as well, so picking the bas idle animation, default animation, etc. The simple stuff, as for editing the animation itself, that needs to be implemented as well, but table that for now" (animation editing → LONG_TERM_GOALS).
Type: feature | Status: done 2026-12-16 | Size: M
Modules: `src/viewer/` (a playback menu in the configurer, only when opened on a sprite from the editor), `src/editor/asset-configurer-target.js` (host hooks reading/writing the sprite's playback settings), `src/editor/inspector/playback-controls.js` (stays; both edit the same per-sprite values)
What: the configurer, opened on a sprite, shows the inspector's playback settings (base/idle animation, default/click animation, hold-to-play, and the other simple playback options there), stored per sprite in the scene (B-086). Changes in either place show in the other. Absent in the standalone viewer (no sprite).
Done when: changing the idle/click animation in the configurer updates the sprite on the stage and the inspector, survives save/reload; standalone viewer has no such menu; specs.
Needs: nothing | Depends on: configurer wave (wip/cfg) and the B-056 editor step (src/editor/)
Done 2026-12-16 (viewer): host-only collapsible Playback menu (Animation, Click, Loop, Speed; inspector wording) through the optional `playback: { get, set, onChange }` showCharacter hook; absent standalone; a refused change reverts; missing names listed as "(missing)". Left out: Variant (would switch the configurer's asset), Play/Pause/Restart (stage controls, not settings). viewer-playback spec; integrated full suite 332/332 (4 skipped).
Next: editor wiring in `asset-configurer-target.js` (`playback` get/set/onChange applying like `playback-controls.js`, `persistStage`, `onSpriteChanged`) plus an inspector → configurer notification (`onPlaybackChanged`), since inspector playback changes emit no scene event.
Checked 2026-12-16 (editor): `src/editor/asset-configurer-playback.js` applies Playback menu changes to the opening sprite like the inspector, saves the stage and refreshes the inspector; inspector changes, a sprite reload and Reset reach the open menu (`onPlaybackChanged` → `notifyPlaybackChanged`); stops writing if the sprite now shows another asset/variant; only for Spine/Live2D sprites; sibling sprites untouched; kept after save/reload; standalone has no menu. Question 15 answered: idle choice changes the stage sprite only. configurer-playback + viewer-playback specs (Live2D not covered by a spec; the modal dialog makes the inspector inert, so the inspector→menu direction is driven by script in the spec).

### B-086: Set the base/idle animation in the configurer
From TODO: "the ability to set the bas/idle animation shoulf also be in asset config"
Type: feature | Status: done 2026-12-16 (folded into B-085) | Size: —
What: owner 2026-12-16: per sprite in the scene (Option A); done as part of B-085.

### B-087: Hold triggers in the configurer
From TODO: "hold triggers in asset config"
Owner 2026-12-16: "Both, if too complicated, table the complex option for now".
Type: feature | Status: done 2026-12-16 | Size: M
Modules: (a) as B-085; (b) `src/runtime/` (companion triggers: a hold trigger per hitbox/default; press-and-hold detection in scene presses), `src/viewer/` (trigger editing), `.spinal.json` v2 (additive)
What: (a) today's per-sprite hold-to-play animation setting in the configurer: part of B-085. (b) a new "hold" trigger for actions: pressing and holding a hitbox (or the sprite, default) runs its hold action, built like click actions (combined steps); a short press still runs the click action. Not tabled for now: it reuses the trigger/step model; if the hold-vs-click timing turns out to need owner design, park (b) in LONG_TERM_GOALS.
Done when: (a) with B-085; (b) a hold on a hitbox with a hold action plays it, a click plays the click action, the hold threshold is documented, survives save/export; specs.
Needs: nothing (hold threshold 450 ms, owner Q16) | Depends on: (b) runtime wave (wip/b069)
Done 2026-12-16 (b, runtime): companion fields hitbox `holdAction` and root `defaultHoldAction` (click-action shape; encoded only when set). A press with a hold action waits: release before `HOLD_THRESHOLD_MS` (450 ms, PLACEHOLDER: not designed) plays the click, holding past it plays the hold action; without one, presses are unchanged. Press handling moved word for word to `src/runtime/scene-press.js` first. hold-actions spec. Next: (b) authoring in the configurer (src/viewer/); (a) with B-085; runtime: a looping hold set ends after its current loop on release (owner Q18), threshold 450 ms and voice/bubble rule confirmed (Q16, Q17).
Checked 2026-12-16 (a, with B-085): the Playback menu's Click (hold-to-play animation) edits the sprite from the configurer.
Checked 2026-12-16 (b, configurer): a Press select (PLACEHOLDER: not designed: native select "Press" with Click/Hold next to Trigger) switches the action editor between click and hold actions for the default and each hitbox (`action`/`holdAction`, `defaultAction`/`defaultHoldAction`); Play plays the shown kind; Interact waits `HOLD_THRESHOLD_MS` like the stage; apply-to-all stays within a kind, copy/paste works across kinds; old one-type hold steps convert like click ones; drafts, spineEdits and saves round-trip. viewer-hold-actions spec; stage playback in the runtime hold-actions spec.
B-087c (done 2026-12-16): public `scene.endSpineActionAfterPass(spriteId) -> boolean` (Q19 Option A; true only when a running looping set switches to its last pass); the configurer Interact ends a held looping hold after its current pass on release, cancel, blur or the next press (Q18); the Play button is unchanged. hold-actions spec (new method) + viewer-hold-actions spec (no longer fixme), 21/21 repeated; full suite 355 passed, 4 skipped.
Checked 2026-12-16 (runtime Q16–Q18): 450 ms threshold and the hold voice/bubble rule marked as owner-decided; a looping hold set loops while pressed and, once its press ends (release, cancel, blur or the next press), finishes its current pass through all steps, then returns to idle (endIdle, else the replaced track); a release after another action replaced it changes nothing; looping click sets unchanged. hold-actions spec (editor + offline export), 6/6 repeated.

### B-088: Configurer look: colour variants and layout options to choose from
From TODO: "the ui for the asset config menu is quite bad," / "the asset config section is fully grey, use another colour for the panels; dark grey, crimson, etc. add a few (three) variants of each mode and add a toggle, Ill decide on which layour I like best" / "similarly, use best practices to improve UI layout for the section, besides the details Ive already given; and let me preview and select." / "the two ui changes above can be saved for later."
Type: design | Status: dropped (owner 2026-12-16, Q4: "yes, drop the variants"; the configurer follows the two app themes, B-093) | Size: L
Modules: `style.css` (configurer panels), `src/viewer/` (layout), a temporary variant toggle
What: owner asked for agent-made options: three panel-colour variants per theme mode (e.g. dark grey, crimson) with a toggle, plus layout variants following common practice, to preview and pick from. The chosen one becomes the design; the others and the toggle are removed after the owner picks.
Done when: owner picks; then only the chosen variant remains.
Needs: owner go-ahead to start (saved for later)
Placeholders to cover (configurer wave 2026-12-16): left-side width and look of the animation list (selected entry only underlined); the step animation picker's popup look and direction; Parts list 14em minimum, 12em columns, gap, row order; whether all of Actions must fit at 1280×800.

### B-069: Voice line, speech bubble and hold stay part of clicks; steps mix animation, voice and bubble
From: owner 2026-12-15 ("the voiceline, speech bubble and hold should all be part of the new workflow as well, I never gave instructions to remove those functionalities."; "for each action trigger, including default (but not idle), the actions can include voices, bubbles, AND animations; and the three types can coexist at one step").
Type: feature | Status: in-progress | Size: L
Modules: `src/runtime/` (companion-format, companion-encode, scene clicks/playback), `src/viewer/` (action editor), `scripts/` (export of companion audio)
Done 2026-12-15: (a) sprite voice + bubble play on every accepted click, also with companion actions (an action bubble step wins); hold only without an action; (b) an empty hitbox falls through to the default action. click-actions spec; full suite 290/290.
Done 2026-12-16: (c) runtime: combined steps play together; advance on animation end, else on voice/bubble end; voice `{ line: n|"next" }` or `{ clip: name }` (scene audio library, own sprite first), bubble `{ line }` or `{ text }`; action voice/bubble replace the matching sprite default; ignored clicks silent; loop kept. action-steps + click-actions specs; integrated full suite 307/307 (4 skipped). Old one-type steps are still read (`_decodeLegacyStep`) until the viewer writes combined steps.
Next: (d) viewer action editor writes combined steps, offering voice line/next/clip and bubble line/next/text; then remove the legacy step decoding and its tests.
Done 2026-12-16: (d) the viewer writes combined steps only (Animation with None, Voice, Bubble, parts per step; a change that would empty a step is refused); old steps are converted on load and in host drafts; copy/paste and apply-to-all carry the new shape; optional `voiceClips` viewer option (Clip offered only when given). viewer-action-steps spec.
Done 2026-12-16: (e) `scene.voiceClipNames()` (runtime) and `voiceClips` wiring in `asset-configurer-target.js`; the step's Clip option lists the scene's clips (asset-configurer spec). Still open: configurer Play can't find a clip from another sprite's library (preview scene has one sprite). Legacy step code removal waits on question 3.
Confirmed 2026-12-16: a click ignored during a finite action plays no voice/bubble either (current behaviour).
Needs: nothing (questions 1–4 answered 2026-12-16: keep current behaviour; stop-on-stop and legacy removal tabled in LONG_TERM_GOALS).

### B-089: Overlays category eye, lock and "only" don't apply to bubbles
From: found by agent (B-056 editor step).
Type: bug | Status: done 2026-12-16 | Size: S
Modules: `src/runtime/` (bubble visibility/pick vs group flags, `scene-bubbles.js`, `group-flags.js`)
What: bubble rows sit in the Overlays category, but a bubble's visibility follows its sprite's category; Overlays' eye/lock/"only" don't reach bubbles, and opening the Overlays panel ("only" view) hides every sprite and with them every bubble.
Done when: Overlays eye hides all bubbles (sprites stay), Overlays lock blocks bubble pick/move, Overlays "only" shows the bubbles and hides sprites; a hidden sprite still hides its bubble; specs.
Needs: nothing
Checked 2026-12-16: Overlays eye hides every bubble, lock blocks `bubbleAtPoint`/`setBubblePlace`/Position-on-stage drags, "only" shows bubbles with their sprites hidden; a sprite hidden by its own eye, layer or category still hides its bubble; exports ignore the flags. bubble-elements spec.

### B-090: Flaky viewer test "Select parts: a click marks…"
From: found by agent (B-074).
Type: bug (tests) | Status: done 2026-12-16 | Size: S
Modules: `tests/e2e/viewer.spec.js` (line ~572, `toContainEqual(["mouth","head"])`)
What: failed once under heavy load; likely the same cause as B-074 (the click reads parts at an animated moment).
Done when: root cause confirmed and the test checks invariants; 20 loaded isolated runs pass.
Checked 2026-12-16: reproduced 8/20 under load (same clicks picked goggles/rear-thigh instead of mouth/rear-shin as the idle moved); the test now checks one marked row per click, different picks, bones in the list, and searches the head area for a face part on bone `head`. 20/20 loaded isolated runs, twice.

### B-091: Flaky blend test "video backdrop keeps the CSS cover framing…"
From: found by agent (PR full suite with Electron, 2026-12-16).
Type: bug (tests) | Status: done 2026-12-16 | Size: S
Modules: `tests/e2e/blend.spec.js` (~line 163, video cover pixel compare, tolerance 8)
What: failed once in the full suite with Electron under Xvfb (difference 91 at 0.12,0.78); passes 10/10 isolated. Likely the CSS and WebGL samples come from different video frames under load.
Done when: root cause confirmed under load and the test compares the same frame (or pauses the video); 20 loaded isolated runs pass.
Needs: nothing
Checked 2026-12-16: reproduced 2/15 under CPU load; dumps showed the video paused on the right frame and WebGL correct, but the first CSS stage screenshot after `seeked` still showed an older frame (test race, no product bug). The test now freezes the video on a presented frame (`freezeVideoFrame`, requestVideoFrameCallback) and samples until two screenshots 250 ms apart agree (`settledScreenshotPixels`). 60/60 loaded repeats.
Reopened 2026-12-16: failed again on the GitHub Pages deploy (run 49838521531, same 91 at 0.12,0.78), blocking the deploy. Reproduced locally with `--disable-gpu` (software compositing like the runner): 1/5 and 1/50; the stale frame stayed in screenshots for ~0.5–0.75 s, so "two samples agree" settled on it. WebGL was correct every time. The test now reads WebGL first, returns to CSS and polls the screenshot until it matches the WebGL readback (`cssDifference`); `settledScreenshotPixels` removed. 100/100 (50 image + 50 video) repeats with `--disable-gpu`.


### B-056: Speech bubbles move into the asset configurer and become stage elements
From TODO: "move speech bubble section into asset configuration. The speech bubbles get treated as elements in wallpaper edit mode."
Type: feature | Status: in-progress (plan confirmed 2026-12-15, DECISIONS) | Size: L
Modules: `src/editor/inspector/bubble-controls.js` → `src/viewer/`, `src/runtime/` (bubble settings, sprites), `src/editor/layers/`, `src/editor/stage/`
What: bubble settings are per sprite in the scene today and edited in the inspector; companion actions can already show a bubble. Moving the section changes which module owns it and where the settings are stored; bubbles as elements means layer rows and stage selection for them.
Done 2026-12-16: context-based right panel (none/sprite/background; the bubble entry stays unreachable until bubble elements exist), collapsible right-panel sections and configurer menus, configurer Bubble menu (shape, theme, lines, order, size, duration, anchor bone, preview) for the opening sprite, absent in the standalone viewer; the inspector keeps placement only.
Done 2026-12-16 (editor): bubble panel in the context-based right panel (Visible, Locked, Position on stage / Auto position; Size, Colour + Theme colour, Opacity; collapsible); bubble rows (Overlays and All, in the sprite's layer, eye/lock/select/Edit); Edit mode pins bubbles, a click picks a bubble before a sprite, drag moves, corner handle resizes; `src/editor/bubble-selection/`. "Position on stage"/"Auto position" moved from the sprite panel to the bubble panel (to confirm). bubble-panel spec; integrated full suite 322/322 (4 skipped). Export applies the look (runtime step). Runtime follow-up: B-089.
Remaining: design input below (questions 5, 11, 12 answered 2026-12-16: keep current behaviour).
Done 2026-12-16 (runtime): `setSpriteBubbleLook` (colour fill / opacity / scale 0.25–4), `setBubbleHidden` / `setBubbleLocked`, `bubbleElements()` + `bubbleElementsChanged`, `pinBubbleElements(on)`, `bubbleAtPoint`, public `bubbleBox`, `setBubblePlace`; optional scene fields on `sprite.bubble`, no version bump (same as rotation/spineEdits); exports apply the look and ignore eye/lock. bubble-elements spec. Later the same day: a locked bubble no longer moves via "Position on stage" (`_bubbleMovable`, test kept); the bubble methods moved word for word to `src/runtime/scene-bubbles.js` and are installed on `SceneController` (same interface; scene.js ~1,980 lines).
Needs: nothing (DECISIONS 2026-12-15: bubble settings stay per sprite, edited from the configurer opened on that sprite; bubble elements get the element options plus resize, colour, opacity). Depends on: B-057 (overlays panel).

## In progress


### B-009: Author animation sequences and part toggles
From TODO: "and configuring animations, along with animation sequences with the ability to set a series of animations with a click, ending at an idle state different to the previous idle state, being able to reverse it, being able to toggle individual elements like bd2 l2d allows, and even being able to customize animations by cutting them, reversing them, etc,. in order to save as a new animation."
Type: feature | Status: click routing done 2026-12-15, looping sets done with B-065 (format v2) | Size: L
Modules: `src/runtime/`, `src/viewer/`, `src/drawing/`, then the B-022 asset writer.
What: Spine slot defaults, bone-local hitbox shapes and independent default/per-hitbox inline actions. A draft starts from the loaded companion and stays with the exact asset variant until the mount ends. The Play control previews finite steps without editing the owning scene. Author polygons and thick strokes (Alt smoothing); Play, drag-to-reorder, copy/paste and apply-to-all follow D5. Live2D authoring, reversing and trimming are deferred.
Done when: authored sequences and toggles play on their intended trigger and round-trip with the asset companion; no skeleton rewrite. | Depends on: playback confirmation for loop/retrigger; B-022 is done.
Checked 2026-12-15: standalone spineboy drawing/renaming, parts default, action edit/play/direct region click, copy/paste, apply-to-all, reorder and independent copies; embedded variant draft retention/isolation without scene writes; delayed companion settlement before editing. Full suite 237/237 including Electron and Pages.
Checked 2026-12-15 (routing): new click-actions spec (hitbox action, default action, second click ignored, endIdle after, no-companion and looping fall back, Edit mode never presses, offline export); full suite 264/264. `pressSprite(sprite, x, y)` now takes the click point from both callers.
Placeholders: native forms, hitbox outlines, trigger picker and status wording. (PROVISIONAL loop fallback removed in B-065.)

## Parked

### B-054: Viewer in its own repository?
From TODO: "the viewer is only standalone in the sense that it can be accessed and used separately. perhaps even having it's own repo."
Type: refactor | Status: parked | Size: L
What: DECISIONS 2026-12-14 chose "extra entry in this repo" over separate packages or a separate repository. The note reopens the repository question.
Needs: nothing; owner 2026-12-15: keep in this repo for now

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

### B-006: Define guide and quick-edit sections
From TODO: "perhaps following a restructuring and redesign of the app, we can focus on creating separate sections, akin to photo editing apps like gimp and photoshop. THere needs to be a section gor guides, perspective guides, etc. A section for quick edits to selected elements."
Type: design | Status: specified (now B-039) | Size: M
Modules: `src/editor/` (inspector and guide tools), editor HTML/CSS
What: wire existing guide and selection behavior to owner-specified sections.
Done when: both sections expose the approved controls and states.
Needs: nothing (D1, D2 answered 2026-12-14; carried out as B-039) | Depends on: B-001.3

## Done

### B-074: Flaky viewer test "Select parts: a box narrows…"
From: found by agent (B-069 d).
Type: bug (tests) | Status: done 2026-12-16 | Size: S
Modules: `tests/e2e/viewer.spec.js`
What: the test compared two box selections taken at different animation moments (spineboy's idle moves the parts); under load they differed. Product correct.
Done when: root cause found (test race vs product bug) and the test passes 20 repeats with `--workers 1`.
Checked 2026-12-16: the second box now checks it narrows the list (>0, < all). Loaded isolated runs 8/20 failed before, 0/20 after; quiet 20/20; `--repeat-each 20 --workers 1` 20/20; tests/SUMMARY Gotchas line. Also fixed: editor-controls `activeHeight` flake after reload.

### B-073: Configurer preview after save + undo builds on the saved file
From: found by agent (B-070).
Type: bug | Status: done 2026-12-16 | Size: S
Modules: `src/viewer/asset-configurer.js`
What: after an in-place PNG save and its undo, the configurer preview kept the saved file with an empty edit list, while the stage returned to the old file plus its edits; later preview edits built on the saved bytes.
Done when: after save + undo the preview shows the restored file with the restored edits; test in asset-saving spec.
Checked 2026-12-16: `markSaved` keeps the pre-save edits; on undo `restorePreviewPng` reloads the file and re-applies them. asset-saving spec: a second edit after undo gives 2 edits (was 1) in desktop and static-folder tests. Limit: closing and reopening the asset between save and undo restores the file without its edits.

### B-070: Configurer preview shows the old PNG after an in-place save
From: found by agent (B-063).
Type: bug | Status: done 2026-12-16 | Size: S
Modules: `src/viewer/asset-configurer.js` (`markSaved`: call the preview scene's `reloadFileImage`)
Done when: after an in-place PNG save the configurer preview shows the saved pixels; test in asset-saving spec.
Checked 2026-12-16: `markSaved` also reloads the preview scene's file image; the asset-saving spec fails at the B-070 check without the fix and passes with it; integrated full suite 307/307 (4 skipped).

### B-071: A new `.spinal.json` saved into a browser folder is not in the library list
From: found by agent (B-063).
Type: bug | Status: done 2026-12-16 | Size: S
Modules: `src/editor/asset-saving/` (rescan keeps the old character list), `src/library/` (association)
What: sprites use it now (`replaceFileCompanion`), but a later reload of that sprite in the session doesn't find it.
Done when: after an in-place Spine save that creates the companion, removing and re-adding the sprite uses it.
Checked 2026-12-16: the rescan after an in-place save/undo copies each kept Spine variant's `companion` URL from the fresh scan (`refreshCompanions`); asset-saving spec (created companion used after remove/re-add, dropped after undo); full suite 293/293 (4 skipped).

### B-072: Check videos after a browser-folder rescan
From: found by agent (B-063).
Type: bug (unverified) | Status: done 2026-12-16 (no bug) | Size: S
Modules: `src/editor/asset-saving/`, `src/runtime/asset-source.js`
What: resetting the asset source revokes every blob URL, including those of playing videos.
Done when: a looping video from a browser folder keeps playing (and survives a reload) after an in-place save of another asset; test added.
Checked 2026-12-16: not a bug. Chromium keeps playing and looping a media element whose blob URL is revoked after it started loading; later loads get a new URL. Guard test in asset-saving spec (looping folder video across save + undo rescans, sprite re-add and editor reload).

### B-063: Stage keeps showing the old file after an in-place save
From: found by agent (B-052 wiring).
Type: bug | Status: done 2026-12-15 | Size: S
Modules: `src/runtime/` (`replaceFileCompanion`; PNG: reload the sprite image), `src/editor/asset-configurer-target.js`
What: an in-place save clears the sprite's edits because the file now has them, but loaded sprites kept acting on what they loaded before the save. Spine: fixed with `SceneController.replaceFileCompanion` (all loaded sprites of that variant switch to the saved companion). PNG: the sprite replays from the pre-save decoded original, so its edits vanish from the stage until reload; needs a runtime reload of the image from the saved file (cache-busted).
Done when: after an in-place PNG save the stage shows the saved pixels without a page reload; Spine part already checked in asset-saving spec.
Needs: nothing.
Checked 2026-12-15: `SceneController.reloadFileImage(characterId)` (cache-busted reload, each sprite re-applies its own edits); browser folders rescan after in-place save/undo (owner Option C; Option A tabled). asset-saving spec: desktop-writer and browser-folder PNG save + undo with a sibling keeping its own crop (both failed before); full suite 290/290 (4 skipped).

### B-065: `.spinal.json` v2 — loop on the action (set), step loop removed
From: owner decision 2026-12-15 (B-009 loop flag, Option A; "No need to continue supporting old version").
Type: feature | Status: done 2026-12-15 | Size: M
Modules: `src/runtime/` (`companion-format.js` decoder/encoder, `scene.js` `_clickAction` and set playback), `src/viewer/` (action editor loop control), `scripts/` if it reads companions, bundled/fixture companions, tests.
What: format version 2: Action = `{ loop, steps, endIdle }`; Step has no `loop`. v1 files are rejected with an issue code. A looping set repeats all steps and never reaches `endIdle`; clicks on a sprite whose running action is a looping set are not ignored (DECISIONS 2026-12-15). Removes the PROVISIONAL loop fallback in `_clickAction`.
Done when: companion-format and click-actions specs cover v2 decode/encode, v1 rejection, looping set repeat and click-through; authored loop round-trips through save; full suite passes.
Needs: nothing.
Checked 2026-12-15: companion-format (v2 decode/encode, v1 + step loop rejected, round trip), click-actions (loop repeats; click during a loop starts the hitbox action), viewer (Loop checkbox), asset-saving (saved file has action loop); full suite 284/284 (4 skipped). Note: scenes with v1-shaped Spine edits load without them (v1 dropped).

### B-066: Reset a sprite's Spine edits from the configurer
From: owner design input 2026-12-15 ("just a thematic (pixelized) "reset" button in the asset config (spine viewer) menu").
Type: feature | Status: done 2026-12-15 | Size: S
Modules: `src/viewer/` (Spine configurer controls; path `onSpineEdits(null)`).
Done when: the button drops the sprite's Spine edits so it uses the file again; covers no edits (disabled), edits present, reset refused; test added.
Needs: nothing.
Checked 2026-12-15: asset-configurer spec (disabled, refused, accepted). Button uses the global pixel button style.

### B-067: Top bar overflow menu at narrow widths
From: owner design input 2026-12-15 ("overflow menu for now").
Type: feature | Status: done 2026-12-15 | Size: S
Modules: `src/editor/chrome/`, `index.html`/`editor.html`, `style.css`.
What: when the top bar doesn't fit on one row, buttons that don't fit move into an overflow menu instead of wrapping.
Done when: at 1280 px the top bar is one row and every control stays reachable; editor-layout spec updated.
Needs: nothing (exact overflow order/trigger look use existing pixel styles; details reported to the owner).
Checked 2026-12-15: editor-layout spec (no trigger at 1920; one row at 1280 with Theme, ♪, Credits in the menu and working; Escape/outside/trigger close); disclaimer spec moved to 1920 px. Placeholders: trigger and menu layout (design input above).

### B-062: Test hook for the live wallpaper page
From: found by agent (B-009).
Type: improvement | Status: done 2026-12-15 | Size: S
Modules: `src/wallpaper/wallpaper.js` (`exposeReadyProbe` is only called by the export entry)
Done when: a test clicks a companion hitbox on `wallpaper.html` and sees the action.
Needs: nothing.

Checked 2026-12-15: live entry calls `exposeReadyProbe`; new click-actions test clicks a hitbox on `wallpaper.html`; full suite 282/282 (4 skipped).

### B-068: Tests opened file-manager windows (Thunar)
From: owner, 2026-12-15 ("what is opening all these thunar instances?", "a lot of thunar no such file or dir error pop-ups").
Type: bug | Status: done 2026-12-15 | Size: S
Modules: `scripts/serve.mjs`, `playwright.config.mjs`
What: every server export calls `/api/export/open` → `xdg-open`; test runs (three in parallel) opened Thunar windows, some for folders the tests had already deleted.
Done when: test runs never open the file manager. Checked: `LWPG_NO_FILE_MANAGER=1` set by the Playwright config (inherited by Electron specs) skips the open; later full runs launched no `xdg-open`.

### B-064: Undo of an in-place save restores the sprite
From: found by agent (B-063).
Type: bug | Status: done 2026-12-15 | Size: S
Modules: `src/viewer/asset-configurer.js` (`onFileUndone` host option), `src/editor/asset-configurer-target.js` (`restoreFileEdits`, per-sprite save history)
Done: after an undone in-place save the sprite gets its pre-save PNG/Spine edits back and loaded sprites of that variant act on the previous file companion again.
Checked 2026-12-15: asset-saving spec (Spine: edits back, file companion absent again); 38/38 focused specs.

### B-052: Asset edits are saved in the scene and show in the wallpaper by default
From TODO: "asset edits should save to the scene in the website mode. Currently only the download as zip option exists." / "The asset config being standalone is more about it being able to be used as a standlone app; it should still be deeply integrated with the wallpaper designer." / "any changes to the asset made in the viewer must, by default, reflect in the wallpaper."
Type: feature | Status: done 2026-12-15 | Size: L
Modules: `src/runtime/` (scene format, applying companion data), `src/editor/asset-configurer-target.js`, `src/viewer/`, `src/export/` + `scripts/export-package.mjs`
What: today PNG edits already go into the scene per sprite; Spine drafts (colour, parts, hitboxes, actions) stay in memory until saved to a file (folder access, desktop or ZIP), so they do not show in the wallpaper. The owner wants them in the scene by default, with saving to the file as the option. Storing them in the scene is a data-model change and touches the 2026-12-14 decision "animation authoring saves into model assets".
Done when: an edit made in the embedded configurer shows on the stage after closing it, survives reload, and is in the exported wallpaper, with no file write.
Needs: nothing (answered 2026-12-15 (DECISIONS): per sprite, Option B; plus options: edit the source file, download a ZIP (the 'copy beside the source' option was dropped 2026-12-15). Asset duplicates are a long-term goal). In progress 2026-12-15: runtime `spineEdits` sprite setting + viewer `spineEdits`/`onSpineEdits`/`colour`/`onColour`; editor wiring next.
Done: runtime sprite setting `spineEdits` (companion v1, per sprite and character) replaces the file companion for that sprite's slot defaults, hitboxes and click actions, in the editor and in wallpapers (scene state carries it; exporters unchanged). The embedded configurer seeds from the sprite (`spineEdits`, `colour`) and commits every accepted change (`onSpineEdits`, `onColour` → sprite tint); refusals revert the preview. In-place file saves clear the sprite's Spine edits (tint stays); ZIP and separate-folder saves leave them.
Checked 2026-12-15: spine-edits (one sprite only, reload, invalid refused, offline export), asset-configurer (edits on the originating sprite only; sibling untouched; stage shows them at once; reload; offline export), asset-saving (in-place save clears, tint kept), viewer contract tests; full suite.
Open: no Spine reset control (design input above).

### B-057: Category toggle in the layers list
From TODO: "add a mode toggle in the layers menu, cycles between stuff like (pics/pngs/jpgs/webps/webms/gifs/vids)+(spines/later implementtion live2d)+(speech bubbles/drawings)"
Type: feature | Status: done 2026-12-15 | Size: M
Modules: `src/editor/layers/` (`element-rows.js` already knows each sprite's kind)
What: three categories: media (images, GIFs, videos), models (Spine, later Live2D), overlays (speech bubbles, drawings). Stage drawings do not exist yet; bubbles are not elements yet (B-056).
Needs: nothing (answered 2026-12-15 (DECISIONS): swipeable panels with dots/small icons: All, images/videos, bubbles/drawings, Spine/Live2D; layers span categories; a category shows only its elements by default, can be hidden or shown normally; category lock; type text → royalty-free icons). Icons: Pixelarticons SVGs copied to `assets/icons/` 2026-12-15 (see its README for the meaning of each).
Done: panels All / Media / Overlays / Models with Pixelarticons indicators (click or horizontal swipe); every panel lists all layers with only its elements; entering a category sets the editor-only "only" view; category eye cycles only → hidden (saved) → normal; category lock (saved); element type text replaced by icons with accessible names.
Checked 2026-12-15: new layers-panels spec, layers/layers-elements/group-flags specs; full suite.
Placeholders: indicator look, panel/icon names, eye/lock glyphs and labels, panel strip position, no swipe animation, the style.css block.

### B-058: Collapsible layers
From TODO: "make layers collapsable, ability to lock/hide whole layers at standaloneability to lock/hide whole categories (as discussed 2 lines above)"
Type: feature | Status: done 2026-12-15 | Size: S
Modules: `src/editor/layers/layers-list.js`
What: a layer row can hide/show its element rows; whether collapse state is saved in the scene.
Needs: nothing (answered 2026-12-15 (DECISIONS): view-only; collapse arrow on the left; saving is a long-term goal)
Done: ▾ arrow on the left of each layer row collapses its element rows; view-only (saving it is a long-term goal).
Checked 2026-12-15: layers-panels spec.

### B-059: Lock/hide whole layers and categories
From TODO: same note as B-058.
Type: feature | Status: done 2026-12-15 | Size: M
Modules: `src/runtime/scene.js` (flags), `src/editor/layers/`
What: one eye/lock for a whole layer and for a whole category (B-057).
Needs: nothing (answered 2026-12-15 (DECISIONS): Option A separate group flags; eye and lock follow element-row conventions)
Done: runtime layer `hidden`/`locked` and `categoryFlags` (saved, separate from element flags, which come back when the group is turned on); `isSpriteHidden`/`isSpriteLocked` used for drawing, hit-testing, rotation refusal and every editor drag/resize/rotate/key/scale/auto-size check; layer rows get eye and lock.
Checked 2026-12-15: group-flags spec, editing spec (sprite on a locked layer can't be dragged, nudged or scaled; unlocking restores), layers-panels; full suite.

### B-060: "Only this" view state
From TODO: "ability to view ONLY from a particular layer, category, or even a scene (a third toggle option after visible/hidden)"
Type: feature | Status: done 2026-12-15 | Size: M
Modules: `src/editor/layers/`, `src/runtime/` (`applyHidden` drawing)
What: a third eye state that shows only that layer/category and hides everything else in the editor.
Needs: nothing (answered 2026-12-15 (DECISIONS): editor-only; for categories this is their default view; the 'scene' part is dropped unless the owner raises it again)
Done: `setViewOnly({ layerId } | { category })`, editor-only, never saved, cleared on scene load and when its layer is removed; layer eye cycles visible → hidden → only → visible.
Checked 2026-12-15: group-flags and layers-panels specs.

### B-061: Hitboxes outside the artwork never catch clicks
From: found by agent (B-009 click routing).
Type: bug | Status: done 2026-12-15 | Size: S
Modules: `src/runtime/scene.js` (`spriteAtPoint`, `pressSprite`), callers in `src/editor/stage/` and `src/wallpaper/`
What: wallpaper/preview clicks first find a sprite through the artwork hit test, so an authored hitbox that sticks out past the visible art never fires (DECISIONS 2026-12-14: hitboxes trigger actions). Editor selection must keep using artwork.
Done when: a click inside a hitbox but off the artwork plays its action in Preview and in an exported wallpaper; Edit-mode selection is unchanged.
Needs: nothing.
Done: `SceneController.spriteForPress(x, y)` (effective-companion hitbox first, else artwork); Preview and wallpaper presses use it; Edit-mode selection keeps `spriteAtPoint`.
Checked 2026-12-15: spine-edits spec reproduces the miss with `spriteAtPoint` and the hit with `spriteForPress`; full suite.

### B-044: Element scale above 5×
From TODO: "scale should go beyond 5 under element settings"
Type: improvement | Status: done 2026-12-15 | Size: S
Modules: `src/editor/scale-control.js` (`render` max 5), both editor HTML pages (`#scale-range`/`#scale-number` max 5), `src/editor/stage/pointer-editing.js` (resize ratio 0.1–5 per drag), `stage/sprite-layout.js` (frame clamp 5/scale)
What: raise the manual-scale limit. Perspective auto-sizing keeps its own 2× character cap (`CHAR_SCALE_MAX`).
Done when: the slider, number field, resize handle and +/- keys all reach the new limit; scenes saved at the new scale reload unchanged.
Needs: nothing (answered 2026-12-15 (DECISIONS): slider to 10×, number field unlimited)
Done: slider max 10×, number field unbounded (typed values no longer clamped by the slider); +/- keys and the resize handle lost their 5× caps (keys used to shrink sprites above 5× canvas size). Runtime never clamped on load.
Checked 2026-12-15: editor-controls (typed 25 and 7 survive reload, handle/keys past 5×); full suite 264/264 (4 skipped).

### B-045: Sound toggle as a music icon
From TODO: "change sound:on in the top bar to just the music icon"
Type: design | Status: done 2026-12-15 | Size: S
Modules: both editor HTML pages (`#sfx-toggle`), `src/editor/chrome/site-chrome.js` (sets "Sound: on/off"), `style.css`
What: the top-bar button toggles the editor's UI sound effects (not music; there is no music player). It currently shows text. No icon set exists in the project; all buttons are text.
Needs: nothing (answered 2026-12-15 (DECISIONS): royalty-free pixel-art music symbol, ideally a font glyph, more compact)
Done: `#sfx-toggle` shows ♪ (U+266A) in Press Start 2P (the body font VT323 lacks it); on/off via existing `aria-pressed` styling; aria-label "Sound effects".
Checked 2026-12-15: editor-layout spec; full suite.

### B-047: Click the preview to find a part
From TODO: "in asset config, clicking on the areas of the sprite jumps in the parts list to the part that was clicked on (how hard would this be)" and "The above three apply to the bone selector drop down as well."
Type: feature | Status: done 2026-12-15 | Size: S–M
Modules: `src/runtime/spine-player.js` (new named method next to `hitTest`), `src/viewer/` (parts list, bone select)
What: return the topmost visible slot under a point, using the same attachment outlines as `_pointInSkeleton` (region = its rectangle including transparent margins; meshes are tight); the list scrolls to and highlights that slot, the bone select picks the slot's bone. How hard: small; the outline test already exists. Pixel-exact picking (ignore transparent texture pixels) is extra work: a texture readback per click.
Done when: clicking spineboy's head scrolls to and marks the head slot; bone select shows its bone.
Needs: nothing (answered 2026-12-15 (DECISIONS): outline accuracy; pixel-exact is a long-term goal; part-selection tool picks on click). Runtime `slotsAtPoint` done 2026-12-15.
Done (with B-048–B-051): tools field left of the preview: Draw hitboxes, Select parts, Pan, Interact (default on open/switch). Select parts: click picks the topmost slot (`slotsAtPoint`), scrolls/marks its Parts row, selects its bone (`slotBone`).
Checked 2026-12-15: viewer.spec (8 new tests incl. mouth slot → head bone), asset-configurer embedded test; full suite.

### B-048: Selection box filters the parts list and bone selector
From TODO: "w-up from above: selection box implementation, parts list only shows parts under the selection box (even if only partially under)" and "The above three apply to the bone selector drop down as well."
Type: feature | Status: done 2026-12-15 | Size: M
Modules: `src/runtime/spine-player.js` (slots whose outline overlaps a rectangle), `src/viewer/`
What: drag a box on the preview; the parts list (and bone select) shows only slots whose outline overlaps the box, partly or fully; clearing the box shows all.
Done when: a box over spineboy's arm lists only arm-area slots; clearing restores the full list.
Needs: nothing (answered 2026-12-15 (DECISIONS): part-selection tool drags the box; click elsewhere or Escape clears). Runtime `slotsInRect` done 2026-12-15.
Done: drag (>4 px) in Select parts draws a box; both lists show only overlapping slots (`slotsInRect`) and their bones; Escape or a click outside clears it (that click also picks).
Checked 2026-12-15: viewer.spec; full suite.

### B-049: Show only the parts the selected animation uses
From TODO: "in asset config, show only the parts being used for the selected animation." and "The above three apply to the bone selector drop down as well."
Type: feature | Status: done 2026-12-15 | Size: S
Modules: `src/runtime/` (animation → slots/bones from timelines), `src/viewer/` (`animation-select.js`, parts list, bone select)
What: filter both lists to the slots/bones the selected animation touches.
Done when: choosing spineboy "walk" lists only the parts it uses; choosing another animation updates the lists.
Needs: nothing (answered 2026-12-15 (DECISIONS): keyed or moved by an animated parent bone; switchable). Runtime `animationParts` done 2026-12-15.
Done: "only parts used by the selected animation" checkbox (off by default) filters both lists to `slots.moved`/`bones.moved`; follows animation changes; combines with text filter and box.
Checked 2026-12-15: viewer.spec; full suite.

### B-050: Scroll to zoom the configurer preview
From TODO: "zoom of asset viewer in the asset config controlled by scrolling."
Type: feature | Status: done 2026-12-15 | Size: S
Modules: `src/viewer/preview-transform.js` (zoom input, 1–10,000 %)
What: the mouse wheel over the preview changes the zoom input (the editor stage uses Ctrl + wheel; the preview would use the plain wheel).
Done when: wheel up/down over the preview zooms in/out and the Zoom field follows.
Needs: nothing (answered 2026-12-15 (DECISIONS): no anchor given; zoom toward the pointer like the editor's Ctrl+wheel stage zoom, B-038).
Done: plain wheel over the preview zooms toward the pointer in any tool, with the editor's wheel rate; Zoom field follows.
Checked 2026-12-15: viewer.spec (point under pointer stays fixed); full suite.

### B-051: Drag to pan the zoomed configurer preview
From TODO: "click and drag to pan after zooming"
Type: feature | Status: done 2026-12-15 | Size: S
Modules: `src/viewer/preview-transform.js`, `src/viewer/asset-configurer.js` (pointer routing with `hitbox-gesture.js`)
What: drag pans the preview; pan is view-only, reset with zoom on asset switch.
Done when: after zooming, a drag moves the view; nothing is saved.
Needs: nothing (answered 2026-12-15 (DECISIONS): a Pan tool in the new tools field).
Done: Pan tool drags the view; never saved; resets on asset switch/unload.
Checked 2026-12-15: viewer.spec; full suite.

### B-055: Keyboard shortcut help ("?")
From TODO: "add a help menu at the top with all the keyboard shortcuts, can be accessed via \"?\""
Type: feature | Status: done 2026-12-15 | Size: M
Modules: `src/editor/` (`main.js` `onKeyDown`, `chrome/`), both editor HTML pages
What: a top-bar help entry plus the "?" key open a list of every shortcut. Current shortcuts: Escape, F (preview), E (edit), A, G, H, P (perspective), Delete/Backspace, arrows, +/-, Ctrl + wheel / Ctrl +/-/0 (zoom), Alt (smoothing while drawing), Ctrl+C/V (action steps), Shift (rotate snap).
Needs: nothing (answered 2026-12-15 (DECISIONS): popover; button in the bottom bar on the right). Button label/glyph and grouping are PLACEHOLDER.
Done: new `src/editor/shortcut-help/` (shortcut list as data + popover); "?" button at the right end of the bottom strip; "?" key toggles (ignored while typing, in preview, with the picker open); Escape/outside click close.
Checked 2026-12-15: shortcut-help spec, editor-layout (strip height unchanged); full suite.
Placeholders: "?" label, list markup, grouping and wording.

### B-046: Search the configurer's parts list and bone selector
From TODO: "In the asset config, add ability to search throught he individual parts;" and "The above three apply to the bone selector drop down as well."
Type: feature | Status: done 2026-12-15 | Size: S
Modules: `src/viewer/` (`spine-part-controls.js`, `hitbox-controls.js`)
What: a text filter above the Parts list and one for the Hitboxes bone select; case-insensitive substring match on the slot/bone name. Filtering never changes visibility drafts, and the selected bone stays selected even if the filter hides it.
Done when: typing in each filter narrows its list; clearing restores it; drafts and the chosen bone are unchanged (viewer.spec).
Done: `src/viewer/name-filter.js` (shared placeholder search field + matcher); Parts rows hide while filtered (drafts untouched, filter survives refresh); bone options rebuild from matches but always keep the chosen bone selected.
Checked 2026-12-15: new viewer.spec test (drafts kept, refresh, chosen bone kept and used for a draw, clear restores); viewer.spec 14/14; configurer/companion/saving specs 14/14.
Placeholders: native search field labelled "Filter" and its position (above the slot list; before the draw form).

### B-053: Overwrite files from the website on Firefox
From TODO: "ability to override save on file on the website? does firefox not allow it?"
Type: improvement | Status: done 2026-12-15 (answered; covered by B-052) | Size: S
Modules: `src/library/browser-save`, `src/viewer/standalone-save.js`, `src/editor/asset-saving/`
What: correct, Firefox does not allow it. Firefox (position "negative") and Safari (position "oppose") don't implement `showDirectoryPicker`/`showSaveFilePicker`, so a website can't write back to a user's file there; Chromium (Chrome, Edge) can, and the in-place save already uses it there. On Firefox the options are the ZIP download, the desktop app, or B-052 (keep edits in the scene).
Needs: nothing (owner: keep updated assets in the wallpaper/editor by default = B-052)

### B-022: Save edited assets (companion file, folders, backups)
From: owner answers 2026-12-14.
Type: feature | Status: done 2026-12-15 | Size: L
Modules: `scripts/asset-save.mjs` + `scripts/serve.mjs`, `electron/`, `src/library/` (`spine-save-paths`, `atlas-page-names`, `content-hash`, `browser-save`), `src/runtime/companion-encode.js`, `src/editor/asset-saving/`, `src/viewer/` save controls.
Done:
- Companion v1 files are encoded through the validated decoder, written as `<stem>.spinal.json`, load back through the existing reader, and never become picker cards or variants. In-place Spine saves write only the companion and leave the skeleton, atlas and textures untouched.
- Desktop writes need Electron's per-launch write token plus same-host Origin; separate folders need a native-picked grant remembered per user profile and changeable at any time. Exact Spine dependencies come from parsed atlas page headers and canonical containment checks; symlink components/targets are rejected.
- SHA-256 baselines detect external changes (409, no partial write); conditional updates allow repeated saves only over this session's own bytes. Writes are atomic temp+rename with rollback; private backups in a 0700 mkdtemp directory (0600 files) support ordered per-save undo and are removed on undo/close/shutdown. The old B-022 stash was not restored or touched.
- Browser static editor and standalone viewer use File System Access folder writes when available, with browser-private IndexedDB backups swept at start and best-effort on pagehide, or download a ZIP of the exact edited files when folder access is unavailable. In-place PNG file saves clear the baked scene edit list; separate-folder saves leave the source/list untouched.
Checked: browser folder in-place/separate save+undo, copied-library and standalone ZIP fallback, token/Origin rejection, exact dependency copies, conflict detection, undo chains, symlink containment, backup modes/cleanup, and real Electron grant/in-place/undo UI tests; full suite 245/245 including Electron and the built Pages artifact.
Placeholders: native save controls, destination labels, warning/status wording, and desktop dialog labels. Open question: whether a regular browser on the local server should also get a separate explicit writer grant (currently Electron-only).

### B-021: PNG image-editing toolset (scene edits)
From: owner answer 2026-12-14.
Type: feature | Status: scene editing done 2026-12-15 | Size: L
Done: Crop → Resize (native smooth by default) → Rotate/Flip → Colour adjust → Colour key → Fill plus PNG reset in both configurer hosts. Embedded authoring appends to the originating sprite's replay list and saves it in the scene, without changing the source files, transforms, tint or sibling sprites. Standalone edits preview only; saving edited PNGs to files uses the B-022 save controls and warning (placeholder wording). Over-budget operations leave the previous pixels and list intact. A live Character swap remembers distinct edits per source; only the current source's list is serialized.
Checked: focused suite 39/39 (including Character swaps, over-budget rejection, same-source sibling isolation and reset); full suite 235/235 including Electron and the built Pages artifact.
Placeholders: native forms, numeric crop/fill coordinates, save warning/feedback. Brush/eraser are deferred as agreed; save to file is available through B-022.

### B-008/B-010: Shared asset configurer foundation
From TODO (B-008): "The main viewport serves multiple purposes, akin to blender. Primarily, it allows users to view the spine models, zooming rotating without affecting the model in the scene. But being able to colour it, crop, etc assigning hit markers for specific actions (chat bubbles/animations)"
From TODO (B-010): "the spine viewer mode will be a big undertaking, and needs to work as a standalone project as well."
Type: feature | Status: configurer foundation done 2026-12-15 | Size: L
Done: the selected sprite's button near the transform controls and the layer-row Edit button open the same configurer as `viewer.html`, with the actual source variant and independent zoom, rotation and background. Returning to the editor doesn't change selection or serialized scene transforms. Unsaved Spine tint drafts stay in memory by asset and variant. Standalone retains file/folder buttons and drop. Both hosts use the D4 tool order.
Checked: focused configurer, standalone Pages, layers and perspective tests (26/26); full suite 233/233, including Electron under Xvfb and the built Pages artifact.
Placeholders: native controls, dialog and wording. Tool sections for PNG editing and Spine Parts/Hitboxes/Actions are scaffolding for B-021 and B-009, not active tools. File writes remain B-022.

### B-007: Manage layers and elements (scene layers UI)
From TODO: "A section for managing layers and elements, locking, toggling visibility, eetc.,"
Type: feature | Status: stage rows done 2026-12-15 | Size: L
Done: the docked list shows stage elements under their layer with type and name on the left and eye, lock and Edit on the right. Clicking a name selects the element. Visibility and lock persist; export retains hidden elements. B-008/B-010 replaced the original Edit stub; model-part tools remain in the configurer, not in the layers list.
Checked: six real-control regression tests; 230/230 overall including Electron and the Pages artifact. Type marks, buttons and row styling are placeholders. A depth-order or bring-to-front change refreshes the row order on the next list update.

### B-031–B-037 (Phase 3): rotation, blend modes, backdrop adjustments, Scene look, auto-match
From: owner D2 answers 2026-12-14. Runtime parts (a) done in Phase 2 (details in git history and module summaries).
Type: feature | Status: done 2026-12-15 | Size: L
Done:
- B-031b: Quick edit rotation slider + number (lock refuses; inputs show the real angle); on stage in edit mode, drag just outside a corner of the selection box (cursor changes; Shift snaps to 15°; works zoomed; locked sprites never rotate); the edit box turns with the sprite.
- B-032b: Quick edit blend select (Normal, Multiply, Screen, Additive).
- B-033b: background mode shows "Backdrop image" adjustments for image backdrops (tint, brightness, RGB, scale, X, Y, rotation); in edit mode a stage drag in background mode moves the backdrop (PROVISIONAL rule, see below).
- B-034b/B-035b/B-036b: "Scene look" section last in the asset panel: light colour + strength, haze colour + strength, shadow on/off with size, softness, darkness, offset, direction.
- B-037: "Auto-match colour" button: samples the backdrop around the sprite (box grown 25 % per side; colour, image, adjusted image or video frame) and sets tint + light once. Constants PROVISIONAL (tint mix 0.25, light strength 0.35; near-black/grey gives no light colour).
Checked 2026-12-15: new specs `phase3-controls` (5), `rotate-handle` (5), `auto-match` (6); full suite incl. Electron and the Pages artifact 224/224. Screenshots (both themes, 1600×900 and 1280×800, with and without selection): `.scratch/phase3-shots/` (local).
Placeholders: every new control and label, the rotate cursor (`alias`), the auto-match "nothing to match" status text.
Open for confirmation: backdrop drag rule (edit mode only; with an asset selected and Background on, any drag moves the backdrop; with nothing selected, drags that start off every sprite); auto-match ignores the sprite lock like tint does; the rotate zone sizes (6–24 stage px outside a corner) scale with view zoom.

### B-039: Editor layout per D1/D2
From: owner layout direction and D1/D2 answers 2026-12-14.
Type: design (owner-specified) | Status: done 2026-12-15 | Size: L
Modules: `src/editor/` (new `panel-modes/`, `status-strip/`; chrome, inspector, guide-tools, layers), both editor HTML pages, `style.css`
Done: top bar Scenes, Add, Edit, Reset edits, Clear | Preview, Export, Open folder, Theme, Sound, Credits (scenes popover opens downward); bottom strip Guides button (aspect field moved into the guides panel under its header), zoom, read-outs (selected, layer, aspect + screen resolution, n/30, key hints), status; one row on desktop so messages never resize the stage. Right panel: Asset/Background switch (only with a selection), background mode (Background, Vol), "Select an item to begin editing", Quick edit first, layers list docked below (Layers button collapses it). Placeholders: switch labels, read-out wording, strip CSS.
Checked 2026-12-15: specs updated for the new visibility (`selectBackground` helper, docked layers, Clear); new `editor-layout.spec.js` 6/6; full suite incl. Electron and the Pages artifact 208/208.
Open (design): at 1280 px wide the top bar wraps into two rows.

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