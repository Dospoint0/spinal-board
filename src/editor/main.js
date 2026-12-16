/**
 * main.js: the editor's composition root. Boots the library, creates the
 * SceneController and every editor sub-module, wires them together, routes
 * global shortcuts and boots the scenes. It holds no feature logic itself.
 *
 * INDEX (in file order, which is the boot order)
 *   library boot                       content root, manifest, browser library (./picker/library-boot.js)
 *   shared DOM nodes, scene            nodes used by more than one concern or the test hook; the SceneController
 *                                      (applyHidden: hidden sprites/parts are not drawn or hit)
 *   getActiveSprite, getActivePlayer   shared accessors handed to sub-modules
 *   bubbleSelection, onBubbleSelectionChanged  selected speech-bubble element (./bubble-selection/)
 *                                      and its fan-out to the panel, inspector, strip, layers, stage
 *   shared state                       scene records and flags several sub-modules read or set
 *   scene subscriptions                fan scene events out to the sub-modules (status objects
 *                                      become status-line text via ./status-text.js)
 *   factories                          sceneSettings, viewZoom, stageInteraction, configurerTarget + configurerHelp
 *                                      + configurerView, guideTools, layers, inspector,
 *                                      libraryPicker, syncEditorToLoadedScene + namedScenes, sprites,
 *                                      exportControls, panelModes, statusStrip, shortcutHelp, chrome
 *   wireEvents                         call every sub-module's wiring in listener order
 *   onKeyDown                          global shortcut router (guards and key order)
 *   boot sequence                      build, wire, site controls, guides, panels, perspective, scenes
 *   window.__spineViewer               test and automation hook (`elements`: flags, rotation and blend;
 *                                      `stage`: renderOnce/canvasPixels/pixelSignature/resize;
 *                                      `bubbles`: select/selected, B-056)
 *
 * NOTES
 *   Sub-modules never import this file; they get deps, getters, `shared`
 *   accessors and other sub-modules' factory results. Where two need each other
 *   the one created first gets late-bound wrappers (see each factory call).
 *   Wallpaper entries do not import the editor.
 */
import { SceneController } from "../runtime/scene.js";
import { loadLibrary } from "../library/manifest-loader.js";
import { createAssetConfigurer } from "../viewer/asset-configurer.js";
import {
  applyPersistedContentRoot,
  libraryCharacters,
  LIBRARY_SWITCHED_KEY,
  restoreBrowserLibrary,
} from "./picker/library-boot.js";
import { initSound, play as playSound } from "./sfx.js";
import { createScaleControl } from "./scale-control.js";
import { blobToDataUrl } from "./blob-data-url.js";
import { statusText } from "./status-text.js";
import { createSceneSettings } from "./scene-settings/scene-settings.js";
import { createViewZoom } from "./view-zoom/view-zoom.js";
import { createStageInteraction } from "./stage/stage.js";
import { createConfigurerView } from "./asset-configurer-view.js";
import { createConfigurerTarget } from "./asset-configurer-target.js";
import { createAssetSaving } from "./asset-saving/asset-saving.js";
import { createGuideTools } from "./guide-tools/guide-tools.js";
import { createLayers } from "./layers/layers.js";
import { createPanelModes } from "./panel-modes/panel-modes.js";
import { createStatusStrip } from "./status-strip/status-strip.js";
import { buildHelpPanel, createShortcutHelp } from "./shortcut-help/shortcut-help.js";
import { createInspector } from "./inspector/inspector.js";
import { createBubbleSelection } from "./bubble-selection/bubble-selection.js";
import { createPicker } from "./picker/picker.js";
import { createScenes } from "./scenes/scenes.js";
import { createSprites } from "./sprites/sprites.js";
import { createExportControls } from "./export-controls/export-controls.js";
import { createChrome } from "./chrome/chrome.js";
import { isTypingTarget } from "./typing-target.js";

// Dynamic manifest: prefers the local server's /api/manifest (scans the
// current library folder on every request), falls back to the bundled
// src/library/manifest.js when there is no server. The remembered content
// folder is applied first so the manifest describes it.
await applyPersistedContentRoot();
const serverLibrary = await loadLibrary();
const browserMode = !serverLibrary.live && !window.spinalBoard?.isDesktop;
let localLibrary = null;
// A remembered folder the browser needs permission for again (asked on a click).
let folderNeedsPermission = null;
// Why a remembered library could not be opened (e.g. the folder was moved).
let libraryRestoreError = null;
if (browserMode) ({ localLibrary, folderNeedsPermission, libraryRestoreError } = await restoreBrowserLibrary());
let LIBRARY = localLibrary || serverLibrary;
let CHARACTERS = libraryCharacters(LIBRARY, browserMode);

const $ = (id) => document.getElementById(id);

/* ------------------------------------------------------------------ *
 * Shared DOM nodes (used by more than one concern or by the test hook;
 * nodes of a single sub-module are looked up in its factory call), the
 * scale control and the scene controller.
 * ------------------------------------------------------------------ */

const scaleRange = $("scale-range");
const scaleControl = createScaleControl(scaleRange, $("scale-number"), $("scale-value"));
const audioVolumeRange = $("audio-volume");
const layerSelect = $("layer-select");
const layersPanel = $("layers-panel");
const scenesPanel = $("scenes-panel");
const guidesSelect = $("guides-select");
const guidesOverlay = $("guides-overlay");
const statusEl = $("status");
const stage = $("stage");
// Everything drawn in stage px (canvas, background, bubbles, overlays) lives in
// #stage-content, the box the view zoom scales; the stage's own UI stays in #stage.
const stageContent = $("stage-content");
const stageCanvas = $("stage-canvas");

// applyHidden: the editor does not draw or hit-test hidden sprites and parts
// (wallpapers keep the runtime default and still show them).
const scene = new SceneController(stageCanvas, stageContent, CHARACTERS, { applyHidden: true });

const picker = $("picker");

const charactersById = scene.charactersById;

// Bubble selection (./bubble-selection/, B-056): which speech-bubble element is
// selected (always the active sprite's). Created before the factories, which get
// its functions; its change fan-out reaches them late-bound (called after boot).
const bubbleSelection = createBubbleSelection({ scene, onChange: onBubbleSelectionChanged });

/** In: none. Out: none; every part that shows the selection catches up.
 * Why: selecting or dropping a bubble often changes no active sprite (no activeChanged). */
function onBubbleSelectionChanged() {
  panelModes.sync();
  inspector.syncBubblePanel();
  statusStrip.update();
  layers.rebuildLayersPanel();
  if (stageInteraction.isEditMode()) stageInteraction.updateEditOverlays();
}

/** In: none. Out: the active sprite, or null.
 * Why: handed to sub-modules as a getter, so none of them holds a stale sprite. */
function getActiveSprite() {
  return scene.getActiveSprite();
}

/** In: none. Out: the active sprite's player (model), or null.
 * Why: the inspector and the test hook read the active model. */
function getActivePlayer() {
  return scene.getActivePlayer();
}

/* ------------------------------------------------------------------ *
 * Shared state: scene records and flags. Owned here because the scenes,
 * picker, sprites and scene-settings sub-modules read or set them; they
 * reach them through `shared` accessors or getters.
 * ------------------------------------------------------------------ */

let scenesData = null; // { current: sceneId, list: [{ id, name, state }] }
let currentSceneId = null;
let loadingScene = false;

/* ------------------------------------------------------------------ *
 * Scene event subscriptions: fan scene events out to the sub-modules.
 * Registered before the factories below; the scene only emits after boot.
 * ------------------------------------------------------------------ */

scene.on("spriteAdded", () => {
  playSound("add");
  sprites.updateSpriteCounter();
  statusStrip.update();
  libraryPicker.refreshPickerCells();
  layers.rebuildLayersPanel();
});

scene.on("spriteRemoved", (sprite) => {
  playSound("remove");
  bubbleSelection.sync();
  stageInteraction.removeOverlay(sprite);
  sprites.updateSpriteCounter();
  statusStrip.update();
  libraryPicker.refreshPickerCells();
  layers.rebuildLayersPanel();
});

scene.on("activeChanged", () => {
  configurerView.syncAvailability();
  bubbleSelection.sync(); // another sprite: its bubble is not selected
  inspector.syncControlsToActive();
  panelModes.sync();
  statusStrip.update();
  layers.rebuildLayersPanel();
  if (stageInteraction.isEditMode()) stageInteraction.updateEditOverlays();
});

// B-007: the layers list's eye and lock buttons show the flags.
scene.on("elementFlagsChanged", () => {
  layers.rebuildLayersPanel();
  // A hidden sprite also hides its bubble (B-056); the bubble's edit box follows.
  if (stageInteraction.isEditMode()) requestAnimationFrame(stageInteraction.updateEditOverlays);
});

// B-056: bubble content, look, eye/lock or a bubble added/removed.
scene.on("bubbleElementsChanged", () => {
  bubbleSelection.sync(); // a bubble without lines is no element any more
  if (bubbleSelection.selectedId() !== null) inspector.syncBubblePanel();
  layers.rebuildLayersPanel();
  // The bubble re-draws on the next frame; its edit box follows then.
  if (stageInteraction.isEditMode()) requestAnimationFrame(stageInteraction.updateEditOverlays);
});

// B-056: a bubble placed by a drag or Auto position; its edit box follows.
scene.on("bubbleMoved", () => {
  if (stageInteraction.isEditMode()) requestAnimationFrame(stageInteraction.updateEditOverlays);
});

scene.on("status", (sprite, status) => {
  if (sprite.id === scene.activeSpriteId) statusEl.textContent = statusText(status);
});

scene.on("animationsChanged", (sprite, names, selected) => {
  if (sprite.id === scene.activeSpriteId) {
    inspector.onActiveAnimationsChanged(sprite, names, selected, { forceDefault: true });
    // Fitting completes after this event.
    if (stageInteraction.isEditMode()) requestAnimationFrame(stageInteraction.updateEditOverlays);
  }
  configurerTarget.notifyPlaybackChanged(sprite); // a reload can change its playback (B-085)
});

scene.on("settingsApplied", (sprite) => {
  if (sprite.id === scene.activeSpriteId) inspector.syncControlsToActive();
  configurerTarget.notifyPlaybackChanged(sprite); // e.g. Reset edits (B-085)
  // Rotation from any control turns the edit box too (B-031b).
  if (stageInteraction.isEditMode()) stageInteraction.updateEditOverlays();
  layers.rebuildLayersPanel(); // a character change renames the element row
});

scene.on("audioReady", (sprite) => {
  if (sprite.id === scene.activeSpriteId) inspector.rebuildAudioPanel();
});

scene.on("editsReset", () => {
  stageInteraction.updateEditOverlays();
  if (scene.getActiveSprite()) inspector.syncControlsToActive();
});

scene.on("bgChanged", () => {
  sceneSettings.syncBackgroundControls();
  // Keep the current scene record in sync. (The background blob itself is
  // persisted by SceneController.applyBgImage / applyState into the bg DB
  // keyed by this scene's id, so no extra write is needed here.)
  if (!loadingScene) {
    guideTools.getPerspective()?.onBackgroundChanged();
    namedScenes.saveCurrentSceneState();
  }
});

scene.on("layersChanged", () => {
  layers.populateLayerSelect();
  layers.rebuildLayersPanel();
  if (scene.getActiveSprite()) inspector.syncControlsToActive();
  statusStrip.update();
});

/* ------------------------------------------------------------------ *
 * Sub-module factories, in dependency order. All are created before the
 * scene emits events (sprites load at boot).
 * ------------------------------------------------------------------ */

// Scene settings (./scene-settings/): background menu and master volume.
// First, so the backdrop presets can be handed to guide tools and scenes.
const sceneSettings = createSceneSettings({
  scene,
  getCurrentSceneId: () => currentSceneId,
  // Late-bound: these sub-modules are created further down (backdrop drag, B-033b).
  clientToStage: (x, y) => viewZoom.clientToStage(x, y),
  isEditMode: () => stageInteraction.isEditMode(),
  isBackgroundShown: () => panelModes.isBackgroundShown(),
  getActiveSprite: () => getActiveSprite(),
  elements: {
    backgroundSelect: $("background-select"),
    backgroundColorInput: $("background-color"),
    backgroundFile: $("background-file"),
    audioVolumeRange,
    statusEl,
    backdropAdjustSection: $("backdrop-adjust-section"),
    bgTintColor: $("bg-tint-color"),
    bgBrightnessRange: $("bg-brightness-range"),
    bgBrightnessValue: $("bg-brightness-value"),
    bgColorRRange: $("bg-color-r-range"),
    bgColorRValue: $("bg-color-r-value"),
    bgColorGRange: $("bg-color-g-range"),
    bgColorGValue: $("bg-color-g-value"),
    bgColorBRange: $("bg-color-b-range"),
    bgColorBValue: $("bg-color-b-value"),
    bgScaleRange: $("bg-scale-range"),
    bgScaleValue: $("bg-scale-value"),
    bgXRange: $("bg-x-range"),
    bgXValue: $("bg-x-value"),
    bgYRange: $("bg-y-range"),
    bgYValue: $("bg-y-value"),
    bgRotationRange: $("bg-rotation-range"),
    bgRotationValue: $("bg-rotation-value"),
    stageContent,
    stageCanvas,
  },
});

// View zoom (./view-zoom/): the view-only stage zoom (field, Fit, Ctrl + wheel,
// Ctrl + "+" / "-" / "0") and clientToStage, the one pointer -> stage px
// conversion, handed to the stage and the guide tools.
const viewZoom = createViewZoom({
  isPickerOpen: () => !picker.classList.contains("hidden"),
  elements: {
    stage,
    stageScroll: $("stage-scroll"),
    stageContent,
    stageCanvas,
    zoomInput: $("zoom-input"),
    zoomFitBtn: $("zoom-fit"),
  },
});

// Stage interaction (./stage/): edit mode, edit overlays, pointer
// selection/drag/resize, active-sprite keys and scale edits. Created before
// guide tools and the inspector, which receive its functions directly; it
// reaches them (created below) through late-bound wrappers, called only once
// the editor is wired.
const stageInteraction = createStageInteraction({
  scene,
  scaleControl,
  getActiveSprite,
  getPerspective: () => guideTools.getPerspective(),
  syncControlsToActive: () => inspector.syncControlsToActive(),
  clientToStage: viewZoom.clientToStage,
  bubbleSelection,
  elements: { stageContent, stageCanvas, editToggleBtn: $("edit-btn") },
});

const assetSaving = createAssetSaving({
  browserMode,
  desktopBridge: window.spinalBoard,
  getLocalLibrary: () => localLibrary,
  // The browser folder library after an in-place write (B-063); LIBRARY is that same object.
  setLocalLibrary: (library) => { localLibrary = LIBRARY = library; },
});

// A configurer tint, bubble or playback change (B-052, B-085) has no scene event; refresh the
// inspector if it shows that sprite. notifyPlaybackChanged goes the other way (inspector -> menu).
const configurerTarget = createConfigurerTarget(scene, {
  onSpriteChanged: (sprite) => { if (sprite.id === scene.activeSpriteId) inspector.syncControlsToActive(); },
});
// B-076: the configurer view's shortcut help sits beside the strip's (same "?" wrapper; the
// "?" button and key show the help of the view in use). PLACEHOLDER: not designed.
const configurerHelpElements = buildHelpPanel($("shortcut-help-wrap"), "asset-configurer-shortcut-help");
const configurerHelp = createShortcutHelp({
  context: "configurer",
  elements: { ...configurerHelpElements, button: $("shortcut-help-btn") },
  isActive: () => configurerView.isOpen(),
});
// B-092/B-093 (DECISIONS 2026-12-16, Q1-Q2): the configurer is the editor's Asset view.
const configurerView = createConfigurerView({
  createAssetConfigurer,
  resolveTarget: configurerTarget.resolveConfigurerTarget,
  help: configurerHelp,
  getActiveSprite,
  saveAdapter: assetSaving.adapter,
  elements: {
    app: $("app"),
    previewHost: $("asset-view-stage"),
    panelHost: $("asset-panel"),
    stripHost: $("asset-view-strip"),
    sceneBtn: $("view-scene"),
    assetBtn: $("view-asset"),
    openBtn: $("asset-configurer-btn"),
    panelTitle: document.querySelector("#settings-panel .panel-title"),
    // Scene-changing top-bar controls; inert while the Asset view shows.
    sceneControls: ["scenes-wrap", "add-char-btn", "edit-btn", "reset-edits-btn", "reset-btn",
      "preview-btn", "export-btn", "open-folder-btn"].map($),
  },
});

// Guide tools (./guide-tools/): the aspect-ratio frame and the perspective
// tool instance (./guide-tools/perspective/perspective-tool.js, created at boot).
const guideTools = createGuideTools({
  scene,
  charactersById,
  scaleControl,
  getActiveSprite,
  pinSprite: stageInteraction.pinSprite,
  updateEditOverlays: stageInteraction.updateEditOverlays,
  playSound,
  backdropPresets: sceneSettings.backdrops.presetNames,
  clientToStage: viewZoom.clientToStage,
  isSceneModalOpen: configurerView.isOpen,
  elements: { stage, stageContent, stageCanvas, statusEl, guidesSelect, guidesOverlay, scaleRange, guidesSlot: $("guides-slot") },
});

// Layers (./layers/): the per-sprite layer select and the layers panel.
// Before the inspector, which fills the select through it.
const layers = createLayers({
  scene,
  getActiveSprite,
  charactersById,
  openConfigurer: configurerView.openConfigurer,
  bubbleSelection,
  elements: {
    layerSelect,
    layersPanel,
    layersBtn: $("layers-btn"),
    layersList: $("layers-list"),
    layersNewName: $("layers-new-name"),
    layersAddBtn: $("layers-add"),
  },
});

// Sprite inspector (./inspector/): playback, appearance, audio, snippet and
// speech-bubble controls for the active sprite. Reaches preview (chrome,
// created last) through a late-bound wrapper.
const inspector = createInspector({
  scene,
  charactersById,
  browserMode,
  scaleControl,
  getPerspective: guideTools.getPerspective,
  getActiveSprite,
  getActivePlayer,
  getSelectedBubble: bubbleSelection.selectedId,
  setSpriteScale: stageInteraction.setSpriteScale,
  updateEditOverlays: stageInteraction.updateEditOverlays,
  populateLayerSelect: layers.populateLayerSelect,
  setPreview: (on) => chrome.setPreview(on),
  statusText,
  // B-037: samples the backdrop around the sprite, sets tint + light (one shot).
  autoMatchSprite: (id) => scene.autoMatchSprite(id),
  // B-085: the configurer's Playback menu follows inspector playback changes.
  onPlaybackChanged: configurerTarget.notifyPlaybackChanged,
  elements: {
    characterLabel: $("character-label"),
    variantSelect: $("variant-select"),
    animationSelect: $("animation-select"),
    clickSelect: $("click-select"),
    playPauseBtn: $("play-pause-btn"),
    restartBtn: $("restart-btn"),
    loopCheck: $("loop-check"),
    speedSelect: $("speed-select"),
    opacityRange: $("opacity-range"),
    opacityValue: $("opacity-value"),
    tintColor: $("tint-color"),
    mirrorCheck: $("mirror-check"),
    brightnessRange: $("brightness-range"),
    brightnessValue: $("brightness-value"),
    colorRRange: $("color-r-range"),
    colorRValue: $("color-r-value"),
    colorGRange: $("color-g-range"),
    colorGValue: $("color-g-value"),
    colorBRange: $("color-b-range"),
    colorBValue: $("color-b-value"),
    blendSelect: $("blend-select"),
    rotationRange: $("rotation-range"),
    rotationNumber: $("rotation-number"),
    lookAutoMatch: $("look-auto-match"),
    lookGradeColor: $("look-grade-color"),
    lookGradeRange: $("look-grade-range"),
    lookGradeValue: $("look-grade-value"),
    lookHazeColor: $("look-haze-color"),
    lookHazeRange: $("look-haze-range"),
    lookHazeValue: $("look-haze-value"),
    lookShadowCheck: $("look-shadow-check"),
    lookShadowOptions: $("look-shadow-options"),
    lookShadowSizeRange: $("look-shadow-size-range"),
    lookShadowSizeValue: $("look-shadow-size-value"),
    lookShadowSoftnessRange: $("look-shadow-softness-range"),
    lookShadowSoftnessValue: $("look-shadow-softness-value"),
    lookShadowDarknessRange: $("look-shadow-darkness-range"),
    lookShadowDarknessValue: $("look-shadow-darkness-value"),
    lookShadowOffsetRange: $("look-shadow-offset-range"),
    lookShadowOffsetValue: $("look-shadow-offset-value"),
    lookShadowDirectionRange: $("look-shadow-direction-range"),
    lookShadowDirectionValue: $("look-shadow-direction-value"),
    layerSelect,
    audioVolumeRange,
    audioTitle: $("audio-title"),
    audioAddBtn: $("audio-add-btn"),
    audioUploadInput: $("audio-upload"),
    audioCustom: $("audio-custom"),
    audioCatWrap: $("audio-cat-wrap"),
    audioOptions: $("audio-options"),
    audioMute: $("audio-mute"),
    audioSnippetEl: $("audio-snippet"),
    snippetFileSel: $("snippet-file"),
    snippetWaveEl: $("snippet-wave"),
    snippetStartInput: $("snippet-start"),
    snippetEndInput: $("snippet-end"),
    snippetPreviewBtn: $("snippet-preview"),
    snippetClearBtn: $("snippet-clear"),
    snippetHint: $("snippet-hint"),
    bubblePlaceBtn: $("bubble-place"),
    bubblePlaceReset: $("bubble-place-reset"),
    bubblePlaceHint: $("bubble-place-hint"),
    bubbleVisible: $("bubble-visible"),
    bubbleLocked: $("bubble-locked"),
    bubbleScaleRange: $("bubble-scale-range"),
    bubbleScaleNumber: $("bubble-scale-number"),
    bubbleColour: $("bubble-colour"),
    bubbleColourReset: $("bubble-colour-reset"),
    bubbleOpacityRange: $("bubble-opacity-range"),
    bubbleOpacityValue: $("bubble-opacity-value"),
    statusEl,
  },
});

// Library picker and library switching (./picker/). The library variables at
// the top of this file are owned here because the empty-stage card, scenes
// and export read them too. Reaches scenes and sprites (created below)
// through late-bound wrappers.
const libraryPicker = createPicker({
  scene,
  charactersById,
  browserMode,
  shared: {
    get LIBRARY() { return LIBRARY; },
    set LIBRARY(value) { LIBRARY = value; },
    get CHARACTERS() { return CHARACTERS; },
    set CHARACTERS(value) { CHARACTERS = value; },
    get localLibrary() { return localLibrary; },
    set localLibrary(value) { localLibrary = value; },
    get folderNeedsPermission() { return folderNeedsPermission; },
    set folderNeedsPermission(value) { folderNeedsPermission = value; },
    get libraryRestoreError() { return libraryRestoreError; },
    set libraryRestoreError(value) { libraryRestoreError = value; },
    get loadingScene() { return loadingScene; },
    set loadingScene(value) { loadingScene = value; },
  },
  scenes: {
    saveCurrentSceneState: () => namedScenes.saveCurrentSceneState(),
    getCurrentSceneRec: () => namedScenes.getCurrentSceneRec(),
  },
  changeActiveSpriteCharacter: (id) => sprites.changeActiveSpriteCharacter(id),
  toggleSprite: (id) => sprites.toggleSprite(id),
  rebuildStageEmpty: () => sprites.rebuildStageEmpty(),
  elements: {
    picker,
    pickerSearch: $("picker-search"),
    pickerZoom: $("picker-zoom"),
    pickerTabs: $("picker-tabs"),
    pickerBreadcrumbs: $("picker-breadcrumbs"),
    pickerSubtabs: $("picker-subtabs"),
    pickerGrids: $("picker-grids"),
    pickerGrid: $("picker-grid"),
    pickerEmpty: $("picker-empty"),
    pickerStatus: $("picker-status"),
    pickerClose: $("picker-close"),
    pickerFolderBtn: $("picker-folder-btn"),
    pickerPathBtn: $("picker-path-btn"),
    pickerFolderRow: $("picker-folder-row"),
    pickerFolderInput: $("picker-folder-input"),
    pickerFolderApply: $("picker-folder-apply"),
    pickerFolderReset: $("picker-folder-reset"),
    pickerFolderStatus: $("picker-folder-status"),
    pickerLibraryPath: $("picker-library-path"),
    pickerLibraryWarn: $("picker-library-warn"),
    pickerWarnings: $("picker-warnings"),
    dropOverlay: $("drop-overlay"),
    status: statusEl,
  },
});

/** In: none (reads the controller after a scene was applied).
 * Out: no return value; refreshes the volume, layer and inspector controls and
 *   resets the view zoom to Fit (zoom is per scene view, never saved).
 * Why: the scenes sub-module calls this after loading a scene, so it does not
 *   need to know about the inspector, layers panel, volume slider or view zoom. */
function syncEditorToLoadedScene() {
  bubbleSelection.sync();
  viewZoom.fit();
  sceneSettings.syncVolumeControl();
  layers.populateLayerSelect();
  layers.rebuildLayersPanel();
  inspector.syncControlsToActive();
}

// Scenes (./scenes/): named scenes, scene files, examples.
const namedScenes = createScenes({
  scene,
  charactersById,
  shared: {
    get scenesData() { return scenesData; },
    set scenesData(value) { scenesData = value; },
    get currentSceneId() { return currentSceneId; },
    set currentSceneId(value) { currentSceneId = value; },
    get loadingScene() { return loadingScene; },
    set loadingScene(value) { loadingScene = value; },
  },
  getLibrary: () => LIBRARY,
  getPerspective: guideTools.getPerspective,
  backdrops: sceneSettings.backdrops,
  blobToDataUrl,
  onSceneLoaded: syncEditorToLoadedScene,
  elements: {
    status: statusEl,
    list: $("scenes-list"),
    panel: scenesPanel,
    toggleBtn: $("scenes-btn"),
    newBtn: $("scenes-new"),
    exportBtn: $("scenes-export"),
    importBtn: $("scenes-import"),
    importInput: $("scenes-import-file"),
  },
});

// Sprites (./sprites/): which characters are on the stage, the sprite
// counter, the empty-stage card, and the add/character/reset buttons.
const sprites = createSprites({
  scene,
  charactersById,
  browserMode,
  getLibrary: () => LIBRARY,
  getCharacters: () => CHARACTERS,
  getFolderNeedsPermission: () => folderNeedsPermission,
  getLibraryRestoreError: () => libraryRestoreError,
  getLoadingScene: () => loadingScene,
  picker: libraryPicker,
  scenes: namedScenes,
  elements: {
    characterCount: $("character-count"),
    stageEmpty: $("stage-empty"),
    statusEl,
    addCharBtn: $("add-char-btn"),
    characterBtn: $("character-btn"),
    resetBtn: $("reset-btn"),
    resetEditsBtn: $("reset-edits-btn"),
  },
});

// Export controls (./export-controls/): the Export and Open folder buttons
// (packaging itself is src/export/ or the dev server).
const exportControls = createExportControls({
  scene,
  charactersById,
  browserMode,
  getCharacters: () => CHARACTERS,
  getLocalLibrary: () => localLibrary,
  getCurrentSceneRec: () => namedScenes.getCurrentSceneRec(),
  elements: { exportBtn: $("export-btn"), openFolderBtn: $("open-folder-btn"), statusEl },
});

// Right panel parts (./panel-modes/): appearance panel in asset or background
// mode, the empty message (B-039).
const panelModes = createPanelModes({
  getActiveSprite,
  getSelectedBubble: bubbleSelection.selectedId,
  elements: {
    modeSwitch: $("appearance-mode"),
    modeAssetBtn: $("mode-asset"),
    modeBackgroundBtn: $("mode-background"),
    backgroundPanel: $("background-panel"),
    panelEmpty: $("panel-empty"),
    panelContent: $("panel-content"),
    bubblePanel: $("bubble-panel"),
  },
});

// Bottom-strip read-outs (./status-strip/, B-039).
const statusStrip = createStatusStrip({
  scene,
  charactersById,
  getActiveSprite,
  isEditMode: () => stageInteraction.isEditMode(),
  guidesSelect,
  elements: { selected: $("strip-selected"), layer: $("strip-layer"), aspect: $("strip-aspect"), hints: $("strip-hints") },
});

// Keyboard-shortcut help (./shortcut-help/, B-055): the "?" popover in the bottom strip.
const shortcutHelpPanel = $("shortcut-help-panel");
const shortcutHelp = createShortcutHelp({
  elements: { button: $("shortcut-help-btn"), panel: shortcutHelpPanel, list: $("shortcut-help-list") },
  isActive: () => !configurerView.isOpen(), // the Asset view's "?" shows configurerHelp (B-076)
});

// Editor chrome (./chrome/): layouts and panel tabs, preview, popover
// closing, the stage refit on resize, status toast and site controls.
// Last, because it calls into most of the others.
const chrome = createChrome({
  scene,
  stageInteraction,
  guideTools,
  inspector,
  picker: libraryPicker,
  sprites,
  viewZoom,
  elements: {
    stage,
    statusEl,
    previewBtn: $("preview-btn"),
    previewHint: $("preview-hint"),
    panelToggle: $("panel-toggle"),
    panelOpen: $("panel-open"),
    popovers: [scenesPanel, shortcutHelpPanel, configurerHelpElements.panel, $("top-bar-more-panel")],
    topBarOverflow: {
      bar: $("top-bar"),
      wrap: $("top-bar-more-wrap"),
      button: $("top-bar-more-btn"),
      panel: $("top-bar-more-panel"),
      list: $("top-bar-more-list"),
    },
  },
});

/* ------------------------------------------------------------------ *
 * Events and shortcuts
 * ------------------------------------------------------------------ */

/** In: none (uses the sub-modules above).
 * Out: no return value; installs every editor listener.
 * Why: the call order is the listener order on window and document (keydown
 *   router before the stage's pointer listeners and the inspector's Escape key;
 *   the popover-closing document click after layers; the view zoom's stage resize
 *   observer before the chrome's, so the stage box is sized before sprites refit;
 *   window resize last). */
function wireEvents() {
  // Add character / Character open the picker; Reset / Reset edits.
  sprites.wireControls();
  libraryPicker.wireControls();
  assetSaving.initialize();
  configurerView.wireControls();
  // Listen on window (not document) so synthetic keydown dispatches on
  // window also reach the handler (real input bubbles to both).
  window.addEventListener("keydown", onKeyDown);
  // Stage: Edit button, sprite selection/press and edit-mode drag/resize.
  stageInteraction.wireControls();
  // Sprite inspector: playback, appearance, audio, bubble and snippet controls.
  inspector.wireControls();
  namedScenes.wireControls();
  layers.wireControls();
  shortcutHelp.wireControls();
  configurerHelp.wireControls();
  // Settings panel buttons, outside click closes popovers, preview button.
  chrome.wireControls();
  sceneSettings.wireVolumeControl();
  guideTools.wireControls();
  exportControls.wireControls();
  sceneSettings.wireBackgroundControls();
  // View zoom: zoom field, Fit, Ctrl + wheel, and sizing the stage box on resize.
  viewZoom.wireControls();
  panelModes.wireControls();
  statusStrip.wireControls();
  // Responsive: refit every sprite + guides on window/stage resize.
  chrome.wireStageResize();
}

/** Keyboard shortcuts.
 *  (The list shown to users is ./shortcut-help/shortcuts.js; keep both in step.)
 *  - Esc: exit preview, else close the shortcut help or the top bar's overflow menu
 *         if open, else close the picker.
 *  - F:   toggle preview (entering preview always leaves edit mode).
 *  - E:   toggle edit mode (plain E only; Caps Lock "E" without Shift counts).
 *  - Shift+E: switch to the Asset view (asset configurer) on the selected sprite, or back
 *         (B-077; ./asset-configurer-view.js handleToggleKey).
 *  - A:   open the picker in add/remove mode.
 *  - G:   cycle aspect-ratio guides.
 *  - H:   hide all panels (top bar, bottom bar, settings), or show them again.
 *  - ?:   show or hide the keyboard-shortcut help (B-055).
 *  - Ctrl/Cmd + "+" / "-" / "0": view zoom in / out / Fit (= 100%), handled by
 *         ./view-zoom/ before the typing guard so the browser never page-zooms;
 *         ignored (but still blocked) in preview and while the picker is open.
 *  Stage keys (delete / arrows / plain +/- resize) act on the active sprite; they are
 *  handled last, by the stage sub-module (stageInteraction.handleSpriteKey).
 *  Guards: the Asset view owns keys while open (Shift+E and, with nothing nested open, Esc
 *  go back to the Scene view; Esc first closes the top bar's More menu). The modal
 *  picker and preview allow only Esc/F; keys are ignored while typing in a field.
 *  In: ev (keydown on window). Out: no return value.
 *  Why: one listener keeps the guard and shortcut order in one place. */
function onKeyDown(ev) {
  if (configurerView.isOpen()) {
    ev.stopImmediatePropagation();
    if (ev.key === "Escape" && chrome.closeTopBarOverflow()) return;
    if (!configurerView.handleToggleKey(ev)) configurerView.handleEscapeKey(ev);
    return;
  }
  if (ev.key === "Escape") {
    if (document.body.classList.contains("preview")) {
      chrome.setPreview(false);
      return;
    }
    if (shortcutHelp.close()) return;
    if (chrome.closeTopBarOverflow()) return;
    libraryPicker.closePicker();
    return;
  }
  if (viewZoom.handleZoomKey(ev)) return;
  if (isTypingTarget(ev.target)) return;

  const inPreview = document.body.classList.contains("preview");
  const pickerOpen = !picker.classList.contains("hidden");

  // Preview is a viewing mode: only F (toggle it off) is meaningful there.
  if (inPreview) {
    if (ev.key === "f" || ev.key === "F") {
      ev.preventDefault();
      chrome.setPreview(false);
    }
    return;
  }

  if (ev.key === "f" || ev.key === "F") {
    // setPreview(true) turns edit mode off and hides the picker.
    ev.preventDefault();
    chrome.setPreview(true);
    return;
  }
  // The picker is a fullscreen modal — it owns the keyboard while open.
  if (pickerOpen) return;

  if (configurerView.handleToggleKey(ev)) return;
  if ((ev.key === "e" || ev.key === "E") && !ev.shiftKey) {
    // preventDefault so the letter is never typed into a field that the
    // action itself focuses (A opens the picker and focuses its search box).
    ev.preventDefault();
    stageInteraction.setEditMode(!stageInteraction.isEditMode());
    return;
  }
  if (ev.key === "a" || ev.key === "A") {
    ev.preventDefault();
    libraryPicker.openPicker("add");
    return;
  }
  if (ev.key === "g" || ev.key === "G") {
    ev.preventDefault();
    guideTools.cycleGuides();
    return;
  }
  if ((ev.key === "h" || ev.key === "H") && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
    ev.preventDefault();
    chrome.toggleAllUiParts();
    return;
  }
  if (ev.key === "?" && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
    ev.preventDefault();
    shortcutHelp.toggle();
    return;
  }
  // Stage keys (delete / arrows / plain +/- resize) for the active sprite come last.
  stageInteraction.handleSpriteKey(ev);
}

/* ------------------------------------------------------------------ *
 * Boot sequence
 * ------------------------------------------------------------------ */

libraryPicker.buildPicker();
inspector.populateSpeedSelect();
wireEvents();
initSound();
chrome.initSiteControls();
guideTools.restoreGuides();
chrome.restorePanelState();
guideTools.initPerspectiveTool();
panelModes.sync();
statusStrip.update();
namedScenes.initScenes().then(async () => {
  await namedScenes.loadExamples();
  requestAnimationFrame(() => {
    scene.relayout();
    stageInteraction.updateEditOverlays();
  });
  sprites.updateStageEmpty();
  // Confirm a library switch once the reloaded editor is up.
  let switched = null;
  try {
    switched = sessionStorage.getItem(LIBRARY_SWITCHED_KEY);
    sessionStorage.removeItem(LIBRARY_SWITCHED_KEY);
  } catch {}
  if (switched) statusEl.textContent = `Library loaded: ${switched}`;
});

// Debug / automation handle (used by the e2e test; harmless in production).
window.__spineViewer = {
  // Unique per page load — lets tests wait until a reloaded document is live.
  bootId: Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8),
  get CHARACTERS() {
    return CHARACTERS;
  },
  thumbnailer: libraryPicker.thumbnailer,
  picker,
  get player() {
    return getActivePlayer();
  },
  // Tests reach runtime-only SceneController methods (B-052, B-059–B-061) here.
  get scene() {
    return scene;
  },
  get players() {
    return [...scene.sprites.values()].map((s) => s.model);
  },
  get activeCanvas() {
    return stageCanvas;
  },
  get activeId() {
    return scene.activeSpriteId;
  },
  /** In: none (each member takes no arguments).
   * Out: renderOnce/resize return nothing; canvasPixels/pixelSignature return the
   *   SceneController diagnostics unchanged.
   * Why: tests/e2e use only these four stage members; B-016 routes them through
   *   public SceneController methods instead of handing out the scene's renderer. */
  stage: {
    renderOnce: () => scene.renderOnce(),
    canvasPixels: () => scene.canvasPixels(),
    pixelSignature: () => scene.pixelSignature(),
    resize: () => scene.relayout(),
  },
  /** In: select(spriteId) / none. Out: select -> true if that bubble element is now
   *   selected; selected -> the selected bubble's sprite id or null.
   * Why: B-056 test setup and diagnostics for bubble selection (real controls: the
   *   bubble's layer row and the stage in Edit mode). */
  bubbles: {
    select: (spriteId) => bubbleSelection.select(spriteId),
    get selected() {
      return bubbleSelection.selectedId();
    },
  },
  /** Centre of the active sprite's on-screen rect, in canvas-relative CSS px. */
  get activeCenter() {
    const model = getActivePlayer();
    const cw = stageCanvas.clientWidth || 1;
    const ch = stageCanvas.clientHeight || 1;
    const m = model ? model.modelRect(cw, ch) : null;
    return m ? { x: (m.left + m.right) / 2, y: (m.top + m.bottom) / 2 } : { x: cw / 2, y: ch / 2 };
  },
  sprites() {
    return [...scene.sprites.values()].map((s) => ({
      id: s.id,
      characterId: s.characterId,
      kind: s.kind,
      variant: s.variant,
      layer: s.layer,
      muted: s.muted,
      hasAudio: !!s.audioEntry,
      audioSnippet: s.audioSnippet ? { ...s.audioSnippet } : null,
      categories: s.audioEntry ? [...s.audioEntry.categories.keys()] : [],
      audioCategories: [...s.audioCategories],
      bubble: s.bubble ? { ...s.bubble, lines: [...s.bubble.lines] } : null,
    }));
  },
  /** In: none (getter).
   * Out: sprite ids that currently show a speech bubble ([] before any bubble).
   * Why: B-016: read through the public `scene.bubbleKeys()`, not the bubble layer. */
  get bubbleKeys() {
    return scene.bubbleKeys();
  },
  /** In: spriteId.
   * Out: layout of that sprite's bubble on the stage (centre, half size, tail tip), or null.
   * Why: B-016: read through the public `scene.bubbleBox(id)`, not the bubble layer. */
  bubbleBox(spriteId) {
    return scene.bubbleBox(spriteId);
  },
  get audioVolume() {
    return scene.audioVolume;
  },
  get audioCatalog() {
    return scene.audioCatalog;
  },
  addSprite: (id, opts) => scene.addSprite(id, opts),
  removeSprite: (id) => scene.removeSprite(id),
  selectCharacter: sprites.selectCharacter,
  /** Set (object) or clear (null) the active/any sprite's audio snippet. */
  setAudioSnippet: (id, snip) => scene.setAudioSnippet(id, snip),
  background: {
    applyBgImage: (file) => scene.applyBgImage(file),
    get bgMode() {
      return scene.bgMode;
    },
    /** In: image adjustments or null. Out: true if changed.
     * Why: B-033a runtime tests before the Phase 3 background-mode controls exist. */
    setAdjust: (adjust) => scene.setBackdropAdjust(adjust),
    get state() {
      return scene.backgroundState();
    },
  },
  scenes: {
    list: () => (scenesData ? scenesData.list.map((r) => ({ id: r.id, name: r.name })) : []),
    current: () => currentSceneId,
    create: (name) => namedScenes.createNewScene(name),
    switch: (id) => namedScenes.switchScene(id),
    rename: (id, name) => namedScenes.renameScene(id, name),
    remove: (id) => namedScenes.deleteScene(id),
    fileObject: () => namedScenes.sceneFileObject(),
    addFromFile: (obj, opts) => namedScenes.addSceneFromFile(obj, opts),
  },
  get perspective() {
    return guideTools.getPerspective()?.debug;
  },
  layers: {
    list: () => scene.layers.map((l) => ({ ...l })),
    add: (name) => scene.addLayer(name),
    remove: (id) => scene.removeLayer(id),
    rename: (id, name) => scene.renameLayer(id, name),
    reorder: (id, index) => scene.reorderLayer(id, index),
    setSprite: (spriteId, layerId) => scene.setSpriteLayer(spriteId, layerId),
  },
  // Element flags and transforms still awaiting editor controls.
  elements: {
    /** In: sprite id and clockwise degrees. Out: true if changed.
     * Why: test the scene's lock-aware rotation entry point before wiring UI. */
    setRotation: (id, degrees) => scene.setSpriteRotation(id, degrees),
    /** In: sprite id and blend mode. Out: true if changed.
     * Why: test live compositor switches without a Phase 3 control. */
    setBlendMode: (id, mode) => scene.setSpriteBlendMode(id, mode),
    /** In: sprite id and scene-look settings. Out: true if changed.
     * Why: B-034a–B-036a runtime tests before the Phase 3 Scene look section exists. */
    setGrade: (id, grade) => scene.setSpriteGrade(id, grade),
    setHaze: (id, haze) => scene.setSpriteHaze(id, haze),
    setShadow: (id, shadow) => scene.setSpriteShadow(id, shadow),
    /** In: sprite id. Out: Promise of the sampled { r, g, b } / null, or of true if auto-match changed the look.
     * Why: B-037 runtime tests before the auto-match button exists. */
    backdropColourAround: (id) => scene.backdropColourAround(id),
    autoMatch: (id) => scene.autoMatchSprite(id),
    /** In: sprite id, on (boolean). Out: no return value.
     * Why: tests lock a sprite without a UI control (the runtime persists it). */
    setLocked: (id, on) => scene.setSpriteLocked(id, on),
    /** In: sprite id, on (boolean). Out: no return value.
     * Why: tests hide a sprite without a UI control (the runtime persists it). */
    setHidden: (id, on) => scene.setSpriteHidden(id, on),
    /** In: sprite id, part name, on (boolean). Out: no return value.
     * Why: tests lock one part (Spine slot) without a UI control. */
    setPartLocked: (id, part, on) => scene.setPartLocked(id, part, on),
    /** In: sprite id, part name, on (boolean). Out: no return value.
     * Why: tests hide one part (Spine slot) without a UI control. */
    setPartHidden: (id, part, on) => scene.setPartHidden(id, part, on),
    /** In: sprite id. Out: array of part names ([] for media or an unknown id).
     * Why: tests pick a real part to hide or lock. */
    parts: (id) => {
      const sprite = scene.sprites.get(id);
      return sprite ? [...scene.spriteParts(sprite)] : [];
    },
    /** In: sprite id. Out: { locked, hidden, hiddenParts, lockedParts } (plain arrays), or null.
     * Why: the runtime may keep part names in Sets; tests need serialisable values. */
    flags: (id) => {
      const sprite = scene.sprites.get(id);
      if (!sprite) return null;
      return {
        locked: !!sprite.locked,
        hidden: !!sprite.hidden,
        hiddenParts: [...(sprite.hiddenParts ?? [])],
        lockedParts: [...(sprite.lockedParts ?? [])],
      };
    },
  },
  content: {
    /** Current + default content dirs ({ dir, defaultDir }) or null. */
    get: () =>
      fetch("api/content", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)),
    /** Switch the server content root; resolves to the result dir on success
     *  or an error string. Does NOT reload — callers decide. */
    set: async (dir) => {
      try {
        const r = await fetch("api/content", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ dir }),
        });
        const d = await r.json().catch(() => null);
        return r.ok && d && d.ok ? d : (d && d.error) || `HTTP ${r.status}`;
      } catch (err) {
        return String(err && err.message ? err.message : err);
      }
    },
  },
  guides: {
    set: (v) => {
      guidesSelect.value = v;
      guideTools.applyGuides();
    },
    get value() {
      return guidesSelect.value;
    },
    overlayShown: () => !guidesOverlay.classList.contains("hidden"),
  },
  preview: {
    toggle: () => chrome.setPreview(!document.body.classList.contains("preview")),
    set: (on) => chrome.setPreview(on),
    get on() {
      return document.body.classList.contains("preview");
    },
  },
};
