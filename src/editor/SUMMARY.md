# src/editor/
Responsible for: the scene editor UI: library picker, named scenes, sprites on the stage, sprite inspector, layers, stage interaction, the asset configurer host, view zoom, guide tools, scene settings (background, volume), export buttons and editor chrome.
Not responsible for: asset configurer tools or preview (`src/viewer/`), playback (`src/runtime/`), library scanning (`src/library/`), guide maths (`src/guides/`), packaging (`src/export/`).
How it works: `main.js` is the composition root: it boots the library, creates the `SceneController`, creates each sub-module (`createX(deps)` factories, in dependency order), subscribes to scene events and fans them out, calls each sub-module's `wireControls` in listener order (`wireEvents`), routes global shortcuts (`onKeyDown`), boots the scenes and exposes `window.__spineViewer`. It holds no feature logic. Each sub-module folder has its own `SUMMARY.md`.

## Public interface (other modules may call only these)
- Bundle entry `main.js` (dist/editor/editor.js, loaded by `index.html` and `editor.html`)
- Browser test hook `window.__spineViewer` (`scene`: the editor's `SceneController`, for runtime-only methods in tests; `elements`: `setLocked`, `setHidden`, `setPartLocked`, `setPartHidden`, `parts(id)`, `flags(id)` for B-007a lock/visibility `setRotation(id, degrees)` for B-031a and `setBlendMode(id, mode)` for B-032a, `setGrade`/`setHaze`/`setShadow(id, settings)` for B-034a–B-036a, `backdropColourAround(id)` / `autoMatch(id)` for B-037; `background.setAdjust(adjust)` / `background.state` for B-033a; their panel controls exist since Phase 3; `stage`: `renderOnce`, `canvasPixels`, `pixelSignature`, `resize` only; `bubbles`: `select(spriteId)`, `selected` for B-056 setup)

## Files
| File | Holds |
|---|---|
| `main.js` | Composition root: boot order, factories, scene-event fan-out, `wireEvents`, `onKeyDown`, test hook |
| `asset-configurer-dialog.js` | The shared viewer's editor host: modal lifecycle, both entry points, Shift+E open/close (B-077), focus restore and preview unload |
| `asset-configurer-target.js` | Resolve the source/variant, key file drafts, and keep PNG edits, Spine edits, tint and speech-bubble content on the originating sprite only (B-052, B-056); hand the scene's voice-clip names to the configurer (`voiceClips`, B-069 e); returns `{ resolveConfigurerTarget, notifyPlaybackChanged }` |
| `asset-configurer-playback.js` | The configurer Playback menu's `playback` hooks for the opening Spine/Live2D sprite (B-085): read/apply animation, click animation, loop, speed like the inspector; `notifyPlaybackChanged` for inspector changes |
| `asset-saving/` | Save destination adapter: trusted desktop server writer or browser folder/ZIP fallback |
| `picker/` | Library picker, card previews, library bar, library switching, library boot steps |
| `scenes/` | Named scenes, scene files, examples, scene list |
| `sprites/` | Characters on the stage (add, remove, change, select), counter, empty-stage card, add/reset buttons |
| `inspector/` | Sprite inspector: playback, appearance, audio, snippet trimming; the bubble panel (placement, look, eye/lock; B-056) |
| `layers/` | Layer select, docked layers list (add, rename, reorder, delete; Layers button collapses it) with category panels (All/Media/Overlays/Models: indicators, swipe, category eye/lock; B-057), layer collapse/eye/lock (B-058–B-060) and element rows under each layer (type icon, select, eye, lock, edit; B-007), plus bubble element rows on Overlays/All (B-056) |
| `panel-modes/` | Context-based right panel: selection context (none / sprite / background / bubble) -> panel shown, the Asset/Background switch, the empty message (B-039, B-056) |
| `bubble-selection/` | Which speech-bubble element is selected (always the active sprite's; view state, B-056) |
| `status-strip/` | Bottom-strip read-outs: selected element, layer, aspect + screen resolution, key hints (B-039) |
| `shortcut-help/` | Keyboard-shortcut list (data) and its "?" popover at the bottom strip's right end (B-055) |
| `view-zoom/` | View-only stage zoom (field, Fit, Ctrl + wheel, Ctrl + "+"/"-"/"0"), stage box sizing in the scroll view, `clientToStage` (pointer -> stage px) |
| `stage/` | Stage interaction: edit mode, edit overlays, pointer select/drag/resize/rotate (corner zones, B-031b), active-sprite keys, scale edits; bubble elements in edit mode (pin, pick, drag, corner resize; B-056) |
| `guide-tools/` | Aspect-ratio frame and the Perspective tool (`guide-tools/perspective/`: guide panel, overlay, calibration, auto-size, depth-order wiring, empty-backdrop presets) |
| `scene-settings/` | Background mode: background menu (colours, file, bundled backdrops), backdrop image adjustments and stage drag (B-033b), master volume |
| `export-controls/` | Export and Open folder buttons (server export or browser download) |
| `chrome/` | Layouts and panel tabs, preview, popover closing (scenes, shortcut help, top-bar overflow), top-bar overflow menu (B-067), resize refit, status toast, theme/sound/credits/disclaimer |
| `scale-control.js` | Shared slider and numeric entry for manual/perspective scale (manual: slider 0.1–10×, field ≥ 0.1 with no upper limit, B-044; perspective: 0.1–2×) |
| `name-entry.js` | `requestName`: prompt-free in-page form to enter a new name (scene and layer rename) |
| `blob-data-url.js` | `blobToDataUrl`: Blob to data: URL (scene files, export) |
| `status-text.js` | `statusText`: runtime load statuses to status-line text, including wording for runtime error codes |
| `sfx.js` | Editor UI sounds (played on sprite add/remove and by the perspective tool) |
| `typing-target.js` | `isTypingTarget(target)`: the "typing in a field" guard shared by `onKeyDown` and the configurer host |

## Depends on
`src/viewer/` (`createAssetConfigurer` and its `showCharacter` method for the embedded preview).
`src/runtime/`, `src/library/`, `src/guides/`, `src/export/` (lazy import). From `src/runtime/` the editor also uses the B-007a flags: the `applyHidden: true` SceneController option, `setSpriteLocked/Hidden`, `setPartLocked/Hidden`, `isSpriteLocked` (group locks), `get/setSpriteSpineEdits` (B-052), `replaceFileCompanion` / `reloadFileImage` (B-063), the B-056 bubble members (`bubbleElements`, `setSpriteBubbleLook`, `setBubbleHidden/Locked`, `pinBubbleElements`, `bubbleAtPoint`, `bubbleBox`, `setBubblePlace`; events `bubbleElementsChanged`, `bubbleMoved`), the optional `voiceClipNames()` (B-069 e; PROVISIONAL: called only when the runtime has it), `spriteParts` and the sprite fields `locked`, `hidden`, `hiddenParts`, `lockedParts`; and the B-016 public members `relayout`, `bringSpriteToFront`, `spriteDrawOrder`, `setSpriteDrawOrder`, `playAudioUrl`, `renderOnce`/`canvasPixels`/`pixelSignature`/`bubbleKeys`/`bubbleBox` (test hook) and `SpinePlayer.renderFrame`/`unload`; and the status objects (the `status` event and `sprite.status`), worded by `status-text.js` (B-018, B-023; native error messages pass through unchanged).

## Libraries used
- `wavesurfer.js`: audio trimming (`inspector/audio-snippet-editor.js`).

## Gotchas
- Editor HTML is duplicated in `index.html` and `editor.html`; keep them byte-identical (edit one, copy to the other).
- The configurer targets the catalogue source, not the old sprite kind: a Character swap can leave the generic `normal` variant on URL-only media, which has no selectable variant.
- Layout (B-039, owner D1/D2): top bar = brand, Scenes, Add, Edit, Reset edits, Clear | Preview, Export, Open folder, Theme, Sound (♪ in Press Start 2P, B-045), Credits; bottom strip = Guides button (`#guides-slot`), zoom, read-outs, status, then the "?" shortcut help at the right end (B-055); right panel = appearance switch, background mode (`#background-panel`: Background, Vol), empty message, asset settings (`#panel-content`, Quick edit first), bubble panel (`#bubble-panel`, B-056: shown only while a bubble element is selected), docked layers (`#layers-dock`). With an asset selected, background controls are hidden until the Background switch is pressed. B-056: each top-level section of `#background-panel`, `#panel-content` and `#bubble-panel` (including the perspective "Size & height" section) is a `<details class="panel-section" open>` with its `<h3>` inside `<summary>` (PLACEHOLDER: not designed; collapse state view-only). Find a section with `.closest(".panel-section")`, not `closest("section")`.
- B-067 (owner 2026-12-15, "overflow menu for now"): the desktop top bar never wraps; controls that do not fit move, from the end inward, into a "More" popover at its end (`chrome/top-bar-overflow.js`; at 1280 px: Theme, ♪, Credits). Tests that click those controls set a wide viewport or open More first.
- Stage markup: `#stage` (the view area; the stage's own UI: panel tabs, empty-stage card, perspective panel) > `#stage-scroll` > `#stage-content` (everything in stage px: canvas, aspect frame, and at run time the background, bg video, speech bubbles, edit overlays, perspective overlay). `main.js` hands `#stage-content` to the `SceneController` as its stage element. `#stage-content` is isolated (its own paint layer under the stage UI) and is what `view-zoom/` scales; convert pointer positions with `clientToStage`, never with raw client deltas.
- Speech bubbles live in `#stage-content` too. The runtime converts text measurements and placement drags back to stage px; see `src/runtime/SUMMARY.md` (B-042).
- The editor exposes test hooks that bypass the DOM. Use real controls when verifying an interaction bug.
- Electron does not support `window.prompt`; use HTML forms (`name-entry.js` for names).
- Sub-modules export a `createX(deps)` factory and never import `main.js` or each other; they get getters or `shared` get/set accessors for state `main.js` owns, and other sub-modules' factory results. When two need each other, the one created first gets late-bound wrappers (`() => other.fn()`). Library boot steps run before any factory and are plain exported functions.
- Keep `wireEvents` and the boot sequence in their order: it is the listener order on `window`/`document`.
- B-008/B-010: row Edit and Quick edit's Configure asset share one viewer in a `PLACEHOLDER: not designed` dialog. The scene stays mounted and inert; close unloads only the preview. The preview uses the current catalogue entry (including browser-library paths), never the scene sprite's transforms, flags or selection.
- B-077 (owner 2026-12-16): Shift+E opens the configurer on the selected sprite (like Configure asset; no-op with nothing selected or the button disabled) and closes it. Keys typed in the open dialog never reach `window` (the dialog stops them), so the close is handled in `asset-configurer-dialog.js` `handleToggleKey`, which `onKeyDown` also calls. Edit mode is plain E only: check `ev.shiftKey`, not the letter's case (Caps Lock "E" without Shift still toggles edit mode).
- B-052 (owner 2026-12-15): configurer edits (PNG edits, Spine `spineEdits`, tint, speech-bubble content) go to the originating sprite only, through `setSpriteImageEdits` / `setSpriteSpineEdits` / the inspector's tint path / `setSpriteBubble` (keeping the sprite's own `place`, B-056); siblings of the same asset are untouched. The draft key stays per asset + variant (shared save baseline); each open seeds the sprite's own values. An in-place file save clears that sprite's PNG/Spine edits, never its tint; then every loaded sprite of that file uses the saved file (`replaceFileCompanion` / `reloadFileImage`, B-063), and undo switches them back.
- B-085 (B-086 Option A, per sprite): the configurer's Playback menu edits the opening sprite through `asset-configurer-playback.js` (same model calls as `inspector/playback-controls.js`, then `persistStage` and `onSpriteChanged`, which re-syncs the inspector). Inspector playback changes emit no scene event, so the inspector calls `onPlaybackChanged` -> `notifyPlaybackChanged`; `main.js` also notifies on `animationsChanged` / `settingsApplied`. The hooks refuse writes once the sprite shows another asset or variant. The configurer's own preview is not changed (open owner question 15). The modal dialog makes the inspector inert, so in practice only scripted inspector changes happen while it is open.
- The editor's scene uses `applyHidden: true` (hidden sprites/parts are not drawn or hit); wallpapers keep the runtime default and still draw them. Locked sprites: see `stage/SUMMARY.md`. Lock checks outside `layers/` use `scene.isSpriteLocked(sprite)` (own, layer or category lock), never `sprite.locked`.

## Tests
`tests/e2e/` (configurer-playback, bubble-panel, editing, editor-controls, editor-layout, shortcut-help, scenes, layers, layers-elements, layers-panels, picker, perspective, layout, disclaimer, export, elements, zoom specs); the guide maths it calls: `guides-math`, `perspective-math`; status wording: `status-text` (Node)
