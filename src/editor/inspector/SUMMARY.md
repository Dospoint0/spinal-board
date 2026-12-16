# src/editor/inspector/
Responsible for: the sprite inspector (settings panel for the active sprite): variant, animation, click animation, play/pause, restart, loop and speed; scale display and appearance (opacity, tint, blend mode, rotation slider/number, brightness, RGB, mirror); the Scene look section (light/colour grade, depth haze, contact shadow, auto-match button); the Audio section (custom audio list, uploads, voice-line categories, mute); audio snippet trimming; on-stage speech-bubble positioning (the bubble's content is edited in the asset configurer's Speech bubble menu, B-056).
Not responsible for: applying scale edits (`setSpriteScale` in `../stage/`), layers (`populateLayerSelect`, layers panel in `../layers/`), stage edit overlays and edit mode (`../stage/`), preview and other editor chrome (`../chrome/`), the global volume slider's listener (`../scene-settings/`), the Reset buttons and the Character button (`../sprites/`), which right-panel part shows (asset settings, background mode, empty message: `../panel-modes/`).
How it works: `main.js` calls `createInspector(deps)` once, after the scene-settings, stage, guide-tools and layers factories, and keeps the result as `inspector`. `inspector.js` builds six parts (playback, appearance, audio panel, snippet, bubbles, Scene look) into one `parts` object, read only at call time, and owns `syncControlsToActive`. Nothing here imports `main.js`.

## Public interface (only `main.js` calls these)
- `createInspector(deps)` in `inspector.js` -> `{ syncControlsToActive, onActiveAnimationsChanged, rebuildAudioPanel, stopBubblePlacement, populateSpeedSelect, wireControls }`
- `deps`: `scene`, `charactersById`, `browserMode`, `scaleControl`, `getPerspective()` (`../guide-tools/`), `getActiveSprite()`, `getActivePlayer()`, `setSpriteScale(scale)` and `updateEditOverlays()` (`../stage/`), `populateLayerSelect()`, `setPreview(on)` (`../chrome/`, late-bound), `statusText(status)` (`../status-text.js`, shows `sprite.status`), `autoMatchSprite(id)` (optional, B-037; the button is disabled without it), `elements` (inspector nodes keyed by their former main.js names, plus `layerSelect`, `audioVolumeRange`, `statusEl`)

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
| `bubble-controls.js` | Speech-bubble placement: Position on stage / Auto position (section shown only for a sprite with a bubble) |

## Depends on
`src/runtime/` (`defaultClickAnimation`, `SPEEDS`, `saveAudioUpload`/`deleteAudioUpload`/`listAudioUploads`, `assetUrl`, `SceneController.playAudioUrl` for a custom audio line's play button), `../scale-control.js` (instance passed in), server endpoint `api/audio` (POST upload, DELETE file).

## Libraries used
- `wavesurfer.js` (+ Regions plugin): waveform and draggable trim region, in `audio-snippet-editor.js` only.

## Gotchas
- Rotation, blend and Scene look go through the runtime setters (`setSpriteRotation` refuses locked sprites; the inputs then show the real angle). Each setter emits `settingsApplied`, so main.js re-syncs the whole inspector on every slider step.
- `createInspector` must run before the scene emits events (boot loads sprites after every factory exists).
- `wireControls` is called where wireEvents used to add the first inspector listener; the bubble Escape listener on `window` still comes after `onKeyDown`.
- B-056: bubble content arrives from the configurer (`setSpriteBubble` gives a new settings object); while positioning, `syncBubbleControls` re-pins when that object changed. Placement drags only change `place` in place.
- The snippet waveform is created on first use (`snippetEditor`), not at factory time.

## Tests
`tests/e2e/bubbles.spec.js`, `editing.spec.js`, `playback.spec.js`, `basics.spec.js`, `browser.spec.js` (audio uploads and snippets in the last two), `editor-controls.spec.js` (Mirror keeps the box and the ground anchor, B-025), `phase3-controls.spec.js` (blend, rotation inputs and lock, Scene look).
