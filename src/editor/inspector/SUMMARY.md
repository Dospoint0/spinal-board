# src/editor/inspector/
Responsible for: the sprite inspector (settings panel for the active sprite): variant, animation, click animation, play/pause, restart, loop and speed; scale display and appearance (opacity, tint, blend mode, rotation slider/number, brightness, RGB, mirror); the Scene look section (light/colour grade, depth haze, contact shadow, auto-match button); the Audio section (custom audio list, uploads, voice-line categories, mute); audio snippet trimming; the bubble panel for the selected speech-bubble element (B-056: Position on stage / Auto position, Visible, Locked, size, fill colour with Theme colour, opacity; the bubble's content is edited in the asset configurer's Speech bubble menu).
Not responsible for: applying scale edits (`setSpriteScale` in `../stage/`), layers (`populateLayerSelect`, layers panel in `../layers/`), stage edit overlays and edit mode (`../stage/`), preview and other editor chrome (`../chrome/`), the global volume slider's listener (`../scene-settings/`), the Reset buttons and the Character button (`../sprites/`), which right-panel part shows (asset settings, background mode, empty message: `../panel-modes/`).
How it works: `main.js` calls `createInspector(deps)` once, after the scene-settings, stage, guide-tools and layers factories, and keeps the result as `inspector`. `inspector.js` builds seven parts (playback, appearance, audio panel, snippet, bubble placement, bubble panel controls, Scene look) into one `parts` object, read only at call time, and owns `syncControlsToActive` and `syncBubblePanel`. Nothing here imports `main.js`.

## Public interface (only `main.js` calls these)
- `createInspector(deps)` in `inspector.js` -> `{ syncControlsToActive, syncBubblePanel, onActiveAnimationsChanged, rebuildAudioPanel, stopBubblePlacement, populateSpeedSelect, wireControls }`
- `deps`: `scene`, `charactersById`, `browserMode`, `scaleControl`, `getPerspective()` (`../guide-tools/`), `getActiveSprite()`, `getActivePlayer()`, `getSelectedBubble()` (`../bubble-selection/`), `setSpriteScale(scale)` and `updateEditOverlays()` (`../stage/`), `populateLayerSelect()`, `setPreview(on)` (`../chrome/`, late-bound), `statusText(status)` (`../status-text.js`, shows `sprite.status`), `autoMatchSprite(id)` (optional, B-037; the button is disabled without it), `onPlaybackChanged(sprite)` (optional, B-085: called after an animation, click, loop or speed change so the configurer's Playback menu follows), `elements` (inspector nodes keyed by their former main.js names, plus `layerSelect`, `audioVolumeRange`, `statusEl`)

## Files
| File | Holds |
|---|---|
| `inspector.js` | `createInspector` factory, `syncControlsToActive`, `wireControls` |
| `playback-controls.js` | Variant, animation, click-animation, play/pause, restart, loop, speed |
| `appearance-controls.js` | Scale display, opacity, tint, blend mode, rotation, brightness, RGB, mirror |
| `look-controls.js` | Scene look: grade, haze, shadow inputs and the auto-match button (PLACEHOLDER controls) |
| `audio-panel.js` | Audio section: custom audio list, uploads/removal, categories, mute |
| `snippet-controls.js` | Snippet section: file choice, start/end inputs, preview, clear |
| `audio-snippet-editor.js` | `SnippetWaveform`: waveform trim UI (wavesurfer.js) |
| `bubble-controls.js` | Bubble panel placement: Position on stage / Auto position for the selected bubble (disabled while it is locked) |
| `bubble-panel-controls.js` | Bubble panel: Visible, Locked, size (slider + number, `BUBBLE_SCALE_RANGE`), fill colour + Theme colour, opacity (PLACEHOLDER labels) |

## Depends on
`src/runtime/` (`defaultClickAnimation`, `SPEEDS`, `saveAudioUpload`/`deleteAudioUpload`/`listAudioUploads`, `assetUrl`, `SceneController.playAudioUrl` for a custom audio line's play button), `../scale-control.js` (instance passed in), server endpoint `api/audio` (POST upload, DELETE file).

## Libraries used
- `wavesurfer.js` (+ Regions plugin): waveform and draggable trim region, in `audio-snippet-editor.js` only.

## Gotchas
- Rotation, blend and Scene look go through the runtime setters (`setSpriteRotation` refuses locked sprites; the inputs then show the real angle). Each setter emits `settingsApplied`, so main.js re-syncs the whole inspector on every slider step.
- `createInspector` must run before the scene emits events (boot loads sprites after every factory exists).
- `wireControls` is called where wireEvents used to add the first inspector listener; the bubble Escape listener on `window` still comes after `onKeyDown`.
- B-056: bubble content arrives from the configurer (`setSpriteBubble` gives a new settings object); while positioning, `syncBubbleControls` re-pins when that object changed. Placement drags only change `place` in place. Positioning stops when the bubble is deselected, loses its lines or is locked.
- B-056 bubble panel: it lives in `#bubble-panel`, shown by `../panel-modes/` only while a bubble is selected (`#bubble-section` is no longer in the asset settings). Its edits go through `setSpriteBubbleLook` / `setBubbleHidden` / `setBubbleLocked` / `setBubblePlace(id, null)`; main.js re-syncs it on `bubbleElementsChanged`. With the theme fill the colour input shows `#ffffff` (the theme fill is not exposed) and Theme colour is disabled.
- The snippet waveform is created on first use (`snippetEditor`), not at factory time.

## Tests
`tests/e2e/bubbles.spec.js`, `bubble-panel.spec.js` (bubble panel, B-056), `editing.spec.js`, `playback.spec.js`, `basics.spec.js`, `browser.spec.js` (audio uploads and snippets in the last two), `editor-controls.spec.js` (Mirror keeps the box and the ground anchor, B-025), `phase3-controls.spec.js` (blend, rotation inputs and lock, Scene look).
