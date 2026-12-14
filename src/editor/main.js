/**
 * main.js: coordinate scene editing and connect the editor to scene playback.
 *
 * INDEX (by concern)
 *   LIBRARY, CHARACTERS                          library loaded at boot (./picker/library-boot.js)
 *   libraryPicker                                wire the picker sub-module (./picker/)
 *   changeActiveSpriteCharacter, toggleSprite     what a picker card click does to the stage
 *   updateStageEmpty                             empty-stage guide
 *   stageInteraction                             wire the stage sub-module: edit mode, overlays, drag, sprite keys (./stage/)
 *   guideTools                                   wire the guide-tools sub-module: aspect frame, perspective tool (./guide-tools/)
 *   layers                                       wire the layers sub-module (./layers/)
 *   inspector                                    wire the sprite inspector sub-module (./inspector/)
 *   backdropPresetNames                          list bundled backdrop file names
 *   syncEditorToLoadedScene, namedScenes          wire the scenes sub-module (./scenes/)
 *   exportCurrentScene, setPreview                package or preview wallpapers
 *   applyUiTabs, setPanelCollapsed                show or hide editor chrome
 *   wireEvents, onKeyDown                         connect input and route global shortcuts
 *
 * NOTES
 *   The editor also owns persistence and boot order; wallpaper entries do not import it.
 */
import { SceneController, MAX_SPRITES, defaultVariant } from "../runtime/scene.js";
import { createScenes } from "./scenes/scenes.js";
import { createScaleControl } from "./scale-control.js";
import { createPicker } from "./picker/picker.js";
import { createInspector } from "./inspector/inspector.js";
import { createLayers } from "./layers/layers.js";
import { createStageInteraction } from "./stage/stage.js";
import { createGuideTools } from "./guide-tools/guide-tools.js";
import {
  applyPersistedContentRoot,
  libraryCharacters,
  LIBRARY_SWITCHED_KEY,
  restoreBrowserLibrary,
} from "./picker/library-boot.js";
import { loadLibrary } from "../library/manifest-loader.js";
import { initSound, play as playSound, isSfxOn, setSfxOn } from "./sfx.js";
import { initDisclaimer, initTheme } from "./site-chrome.js";
import { BUNDLED_CHARACTERS } from "../library/bundled-library.js";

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

const characterBtn = $("character-btn");
const addCharBtn = $("add-char-btn");
const characterCount = $("character-count");
const resetBtn = $("reset-btn");
const resetEditsBtn = $("reset-edits-btn");
const panelToggle = $("panel-toggle");
const panelOpen = $("panel-open");
const scaleRange = $("scale-range");
const scaleControl = createScaleControl(scaleRange, $("scale-number"), $("scale-value"));
const audioVolumeRange = $("audio-volume");
const layerSelect = $("layer-select");
const layersPanel = $("layers-panel");
const backgroundSelect = $("background-select");
const backgroundColorInput = $("background-color");
const backgroundFile = $("background-file");
const scenesBtn = $("scenes-btn");
const scenesPanel = $("scenes-panel");
const scenesNewBtn = $("scenes-new");
const scenesList = $("scenes-list");
const guidesSelect = $("guides-select");
const guidesOverlay = $("guides-overlay");
const previewBtn = $("preview-btn");
const previewHint = $("preview-hint");
const exportBtn = $("export-btn");
const openFolderBtn = $("open-folder-btn");
const statusEl = $("status");
const stage = $("stage");
const stageCanvas = $("stage-canvas");

const scene = new SceneController(stageCanvas, stage, CHARACTERS);

const picker = $("picker");
const stageEmpty = $("stage-empty");

const charactersById = scene.charactersById;

/* ------------------------------------------------------------------ *
 * Scene event subscriptions (keep the UI in sync with the scene)
 * ------------------------------------------------------------------ */

scene.on("spriteAdded", () => {
  playSound("add");
  updateSpriteCounter();
  libraryPicker.refreshPickerCells();
});

scene.on("spriteRemoved", (sprite) => {
  playSound("remove");
  stageInteraction.removeOverlay(sprite);
  updateSpriteCounter();
  libraryPicker.refreshPickerCells();
});

scene.on("activeChanged", () => {
  inspector.syncControlsToActive();
  if (stageInteraction.isEditMode()) stageInteraction.updateEditOverlays();
});

scene.on("status", (sprite, msg) => {
  if (sprite.id === scene.activeSpriteId) statusEl.textContent = msg;
});

scene.on("animationsChanged", (sprite, names, selected) => {
  if (sprite.id === scene.activeSpriteId) {
    inspector.onActiveAnimationsChanged(sprite, names, selected, { forceDefault: true });
    if (sprite.bubble) inspector.populateBubbleBones(sprite); // bones are known once loaded
    // Fitting completes after this event.
    if (stageInteraction.isEditMode()) requestAnimationFrame(stageInteraction.updateEditOverlays);
  }
});

scene.on("settingsApplied", (sprite) => {
  if (sprite.id === scene.activeSpriteId) inspector.syncControlsToActive();
});

scene.on("audioReady", (sprite) => {
  if (sprite.id === scene.activeSpriteId) inspector.rebuildAudioPanel();
});

scene.on("editsReset", () => {
  stageInteraction.updateEditOverlays();
  if (scene.getActiveSprite()) inspector.syncControlsToActive();
});

/** Background menu value for the current background: a bundled backdrop is
 *  shown by name rather than as a generic "Image / Video…". */
function backgroundSelectValue() {
  if (scene.bgMode === "image") {
    const name = scene.bgImageBlob?.name;
    const preset = name && [...backgroundSelect.options].find((o) => o.value === `anime:${name}`);
    if (preset) return preset.value;
  }
  return scene.bgMode;
}

scene.on("bgChanged", () => {
  backgroundSelect.value = backgroundSelectValue();
  backgroundColorInput.value = scene.bgColor;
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
});

/* ------------------------------------------------------------------ *
 * Stage UI helpers
 * ------------------------------------------------------------------ */

function getActiveSprite() {
  return scene.getActiveSprite();
}

function getActivePlayer() {
  return scene.getActivePlayer();
}

function updateSpriteCounter() {
  characterCount.textContent = `Sprites ${scene.sprites.size}/${MAX_SPRITES}`;
  updateStageEmpty();
}

/* ------------------------------------------------------------------ *
 * Stage interaction (src/editor/stage/): edit mode, edit overlays, pointer
 * selection/drag/resize, active-sprite keys and scale edits. Created first,
 * so guide tools and the inspector receive its functions directly. It
 * reaches the guide tools and the inspector (created below) through
 * late-bound wrappers, called only once the editor is wired.
 * ------------------------------------------------------------------ */

const stageInteraction = createStageInteraction({
  scene,
  scaleControl,
  getActiveSprite,
  getPerspective: () => guideTools.getPerspective(),
  syncControlsToActive: () => inspector.syncControlsToActive(),
  elements: { stage, stageCanvas, editToggleBtn: $("edit-btn") },
});

/* ------------------------------------------------------------------ *
 * Guide tools (src/editor/guide-tools/): the aspect-ratio frame and the
 * perspective tool instance (src/editor/perspective-ui.js, created at boot).
 * ------------------------------------------------------------------ */

const guideTools = createGuideTools({
  scene,
  charactersById,
  scaleControl,
  getActiveSprite,
  pinSprite: stageInteraction.pinSprite,
  updateEditOverlays: stageInteraction.updateEditOverlays,
  playSound,
  backdropPresets: backdropPresetNames,
  elements: { stage, stageCanvas, statusEl, guidesSelect, guidesOverlay, scaleRange },
});

/* ------------------------------------------------------------------ *
 * Layers (src/editor/layers/): the per-sprite layer select and the layer
 * management panel. Created before the inspector, which fills the select
 * through it, and before the scene can emit events.
 * ------------------------------------------------------------------ */

const layers = createLayers({
  scene,
  getActiveSprite,
  elements: {
    layerSelect,
    layersPanel,
    layersBtn: $("layers-btn"),
    layersList: $("layers-list"),
    layersNewName: $("layers-new-name"),
    layersAddBtn: $("layers-add"),
  },
});

/* ------------------------------------------------------------------ *
 * Sprite inspector (src/editor/inspector/): playback, appearance, audio,
 * snippet and speech-bubble controls for the active sprite. Created before
 * the scene can emit events (sprites load at boot), so the subscriptions
 * above can call it.
 * ------------------------------------------------------------------ */

const inspector = createInspector({
  scene,
  charactersById,
  browserMode,
  scaleControl,
  getPerspective: guideTools.getPerspective,
  getActiveSprite,
  getActivePlayer,
  setSpriteScale: stageInteraction.setSpriteScale,
  updateEditOverlays: stageInteraction.updateEditOverlays,
  populateLayerSelect: layers.populateLayerSelect,
  setPreview,
  elements: {
    panelEmpty: $("panel-empty"),
    panelContent: $("panel-content"),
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
    bubbleShape: $("bubble-shape"),
    bubbleOptions: $("bubble-options"),
    bubbleTheme: $("bubble-theme"),
    bubbleLines: $("bubble-lines"),
    bubbleOrder: $("bubble-order"),
    bubbleSize: $("bubble-size"),
    bubbleSeconds: $("bubble-seconds"),
    bubblePreview: $("bubble-preview"),
    bubblePlaceBtn: $("bubble-place"),
    bubblePlaceReset: $("bubble-place-reset"),
    bubbleBoneField: $("bubble-bone-field"),
    bubbleBone: $("bubble-bone"),
    bubblePlaceHint: $("bubble-place-hint"),
    statusEl,
  },
});

/* ------------------------------------------------------------------ *
 * Library picker and library switching (src/editor/picker/).
 * The library variables at the top of this file are owned here because the
 * stage-empty guide, scenes and export read them too; the sub-module reaches
 * them through the `shared` accessors.
 * ------------------------------------------------------------------ */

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
  changeActiveSpriteCharacter,
  toggleSprite,
  rebuildStageEmpty: () => {
    delete stageEmpty.dataset.libraryHasItems;
    updateStageEmpty();
  },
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

/** Empty-stage guide: what to do next, depending on the library. */
function updateStageEmpty() {
  const empty = scene.sprites.size === 0 && !document.body.classList.contains("preview");
  stageEmpty.classList.toggle("hidden", !empty);
  // The card only depends on whether the library has items: build it once per kind.
  if (!empty || stageEmpty.dataset.libraryHasItems === String(CHARACTERS.length > 0)) return;
  stageEmpty.dataset.libraryHasItems = String(CHARACTERS.length > 0);
  const card = document.createElement("div");
  card.className = "stage-empty-card";
  const actions = document.createElement("div");
  actions.className = "stage-empty-actions";
  const button = (label, primary, onClick) => {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    if (primary) b.className = "primary";
    b.addEventListener("click", onClick);
    actions.appendChild(b);
  };
  if (folderNeedsPermission) {
    card.innerHTML = `<h2>Welcome back</h2><p>Your browser needs your OK to read <strong></strong> again.</p>`;
    card.querySelector("strong").textContent = folderNeedsPermission.name;
    libraryPicker.reconnectActions(actions);
  } else if (libraryRestoreError) {
    card.innerHTML = `<h2>Library not found</h2><p></p>`;
    card.querySelector("p").textContent = `${libraryRestoreError} Choose it again to continue.`;
    button("Choose library folder…", true, libraryPicker.chooseLibraryFolder);
  } else if (LIBRARY.characters.length) {
    card.innerHTML = `<h2>Your stage is empty</h2><p>Add characters, images or videos from your library to start building a wallpaper.</p>`;
    button("＋ Add character", true, () => libraryPicker.openPicker("add"));
  } else {
    card.innerHTML = `<h2>Welcome to Spinal Board</h2><p>Start by choosing the folder that holds your Spine characters or media.</p>`;
    button("Choose library folder…", true, libraryPicker.chooseLibraryFolder);
    if (browserMode && BUNDLED_CHARACTERS.length) {
      button("Open demo scene", false, namedScenes.openDemoScene);
      button("Browse demo assets", false, () => libraryPicker.openPicker("add"));
    }
    if (LIBRARY.root) {
      const where = document.createElement("p");
      where.className = "library-empty-path";
      where.style.marginTop = "12px";
      where.textContent = `Current library: ${LIBRARY.root}`;
      card.append(actions, where);
      stageEmpty.replaceChildren(card);
      return;
    }
  }
  card.appendChild(actions);
  stageEmpty.replaceChildren(card);
}

/** Change the ACTIVE sprite's character to the picked one. The sprite's
 *  layout and visuals (position, size, colour/opacity, mirror, layer) are
 *  kept; variant/animation/click/audio reset to the new character's
 *  defaults. Changing to a character already on stage is blocked (one
 *  instance per character). */
function changeActiveSpriteCharacter(newId) {
  const sprite = scene.getActiveSprite();
  if (!sprite) return;
  if (newId === sprite.characterId) {
    libraryPicker.closePicker();
    return;
  }
  const character = charactersById.get(newId);
  if (!character) return;
  if (isUnsupportedLive2d(character)) {
    statusEl.textContent = `${character.name}: Live2D Cubism 2 format is not supported (Cubism 3/4/5 .model3.json models only).`;
    return; // stay in change mode so another pick is possible
  }
  if ([...scene.sprites.values()].some((s) => s.id !== sprite.id && s.characterId === newId)) {
    statusEl.textContent = `${character.name} is already on the stage.`;
    return; // stay in change mode so another pick is possible
  }
  // Revoke object URLs of the old character's custom audio, if any.
  for (const line of sprite.audioEntry?.custom || []) {
    if (line.idb && line.url) {
      try {
        URL.revokeObjectURL(line.url);
      } catch {}
    }
  }
  sprite.characterId = newId;
  sprite.variant = defaultVariant(character);
  sprite.clickAnimation = null;
  sprite.audioCategories = new Set();
  sprite.savedAudioCategories = null;
  sprite.audio = null;
  // Non-empty settings re-apply the kept colour/opacity once the new
  // skeleton has loaded (a fresh skeleton resets its colour to white).
  sprite.settings = {};
  scene.loadSprite(sprite);
  scene.loadSpriteAudio(sprite);
  scene.persistStage();
  libraryPicker.refreshPickerCells();
  libraryPicker.closePicker();
  statusEl.textContent = `Element changed to ${character.name}`;
}

/** Add/remove a character (or custom asset) from the stage (max 30). */
function toggleSprite(id) {
  const character = charactersById.get(id);
  if (isUnsupportedLive2d(character)) {
    statusEl.textContent = `${character.name}: Live2D Cubism 2 format is not supported (Cubism 3/4/5 .model3.json models only).`;
    return;
  }
  const existing = [...scene.sprites.values()].find((s) => s.characterId === id);
  if (existing) {
    scene.removeSprite(existing.id);
    return;
  }
  if (scene.sprites.size >= MAX_SPRITES) {
    statusEl.textContent = `Maximum ${MAX_SPRITES} sprites`;
    return;
  }
  scene.addSprite(id);
}

/** Legacy (Cubism 2) Live2D entries: listed for visibility but never added —
 *  the licensed runtime can only render Cubism 3/4/5 (.model3.json). */
function isUnsupportedLive2d(character) {
  return !!character && character.kind === "live2d" && character.live2dVersion === 2;
}

/** Ensure a character is on the stage and make it active (legacy/debug API). */
function selectCharacter(id) {
  const character = charactersById.get(id);
  if (!character) return null;
  if (isUnsupportedLive2d(character)) {
    statusEl.textContent = `${character.name}: Live2D Cubism 2 format is not supported (Cubism 3/4/5 .model3.json models only).`;
    return null;
  }
  let sprite = [...scene.sprites.values()].find((s) => s.characterId === id);
  if (!sprite) {
    if (scene.sprites.size >= MAX_SPRITES) {
      statusEl.textContent = `Maximum ${MAX_SPRITES} sprites`;
      return null;
    }
    sprite = scene.addSprite(id);
  }
  if (sprite) scene.activateSprite(sprite.id);
  libraryPicker.closePicker();
  return sprite ? sprite.id : null;
}

/* ------------------------------------------------------------------ *
 * Bundled backdrop presets (background menu options; also used by scene
 * files and the perspective tool)
 * ------------------------------------------------------------------ */

/** Option values in the background select look like "anime:<file name>". */
const ANIME_BACKDROP_PREFIX = "anime:";

/** In: none (reads the background select's options).
 * Out: file names of the bundled backdrops offered in the background menu.
 * Why: scene files and guide defaults refer to bundled backdrops by file name. */
function backdropPresetNames() {
  return [...backgroundSelect.options]
    .filter((o) => o.value.startsWith(ANIME_BACKDROP_PREFIX))
    .map((o) => o.value.slice(ANIME_BACKDROP_PREFIX.length));
}

/* ------------------------------------------------------------------ *
 * Scenes (src/editor/scenes/): named scenes, scene files, examples.
 * The scene records and flags below are owned here because the library,
 * background and export code read or set them too; the sub-module reaches
 * them through the `shared` accessors.
 * ------------------------------------------------------------------ */

let scenesData = null; // { current: sceneId, list: [{ id, name, state }] }
let currentSceneId = null;
let loadingScene = false;

/** In: none (reads the controller after a scene was applied).
 * Out: no return value; refreshes the volume, layer and inspector controls.
 * Why: the scenes sub-module calls this after loading a scene, so it does not
 *   need to know about the inspector or layers panel. */
function syncEditorToLoadedScene() {
  audioVolumeRange.value = String(Math.round(scene.audioVolume * 100));
  layers.populateLayerSelect();
  layers.rebuildLayersPanel();
  inspector.syncControlsToActive();
}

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
  backdrops: { prefix: ANIME_BACKDROP_PREFIX, presetNames: backdropPresetNames },
  blobToDataUrl: blobToBase64,
  onSceneLoaded: syncEditorToLoadedScene,
  elements: {
    status: statusEl,
    list: scenesList,
    panel: scenesPanel,
    toggleBtn: scenesBtn,
    newBtn: scenesNewBtn,
    exportBtn: $("scenes-export"),
    importBtn: $("scenes-import"),
    importInput: $("scenes-import-file"),
  },
});

/* ------------------------------------------------------------------ *
 * Export (POST /api/export + open-folder step)
 * ------------------------------------------------------------------ */

let lastExportName = null;

/** In: blob, an image/video/other Blob.
 * Out: promise of the blob as a data: URL string.
 * Why: export payloads and scene files carry background bytes as base64. A
 *   function declaration (hoisted) so the scenes wiring above can pass it. */
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ""));
    r.onerror = () => reject(r.error || new Error("cannot read blob"));
    r.readAsDataURL(blob);
  });
}

/** Extension + video flag for a background blob (used by the export). */
function bgBlobInfo(blob) {
  const type = String(blob?.type || "").toLowerCase();
  if (type.startsWith("video/")) {
    return { video: true, ext: type.includes("mp4") ? "mp4" : "webm" };
  }
  if (type.includes("jpeg")) return { video: false, ext: "jpg" };
  if (type.includes("webp")) return { video: false, ext: "webp" };
  if (type.includes("gif")) return { video: false, ext: "gif" };
  return { video: false, ext: "png" };
}

/** Export the current scene via the dev server into the combined
 *  Wallpaper-Engine/Octos folder package (+ .zip; Lively writes its own
 *  LivelyInfo.json on import), then offer/perform
 *  the open-folder step. */
async function exportCurrentScene() {
  const rec = namedScenes.getCurrentSceneRec();
  if (!rec) {
    statusEl.textContent = "Export failed: no scene to export.";
    return;
  }
  exportBtn.disabled = true;
  statusEl.textContent = "Exporting…";
  try {
    if (browserMode) {
      const missing = rec.state.sprites?.find((s) => !charactersById.has(s.characterId));
      if (missing) throw new Error(`Reconnect the library containing “${missing.characterId}” first.`);
      const { exportBrowserWallpaper } = await import("../export/browser-export.js");
      const bgFile = scene.bgMode === "image" && scene.bgImageBlob
        ? { ...bgBlobInfo(scene.bgImageBlob), data: scene.bgImageBlob } : null;
      const report = await exportBrowserWallpaper({ name: rec.name, scene: rec.state, bgFile, characters: CHARACTERS, assets: localLibrary?.assets });
      const url = URL.createObjectURL(report.blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = report.filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      statusEl.textContent = `Downloaded ${report.filename} (${report.sprites} sprite(s), ${report.files} files)`;
      return;
    }
    const payload = { name: rec.name, scene: rec.state };
    // Image/video background: the server cannot see the editor's blob, so the
    // bytes travel with the request (base64).
    if (scene.bgMode === "image" && scene.bgImageBlob) {
      const { ext, video } = bgBlobInfo(scene.bgImageBlob);
      const dataUrl = await blobToBase64(scene.bgImageBlob);
      payload.bgFile = { ext, video, data: dataUrl.slice(dataUrl.indexOf(",") + 1) };
    }
    const res = await fetch("api/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !data.ok) {
      throw new Error((data && data.error) || `HTTP ${res.status}`);
    }
    lastExportName = data.name;
    openFolderBtn.disabled = false;
    const mb = ((data.bytes || 0) / (1024 * 1024)).toFixed(1);
    const zipNote = data.zip ? " (+ .zip for Octos)" : "";
    statusEl.textContent = `Exported "${rec.name}" (${data.sprites} sprite(s), ${data.files} files, ${mb} MB) → ${data.displayPath}${zipNote}`;
    // Open-folder step: show the result in the OS file manager (best effort).
    openExportedFolder(data.name);
  } catch (err) {
    statusEl.textContent = `Export failed: ${err.message}`;
  } finally {
    exportBtn.disabled = false;
  }
}

/** Ask the dev server to reveal an exported package in the file manager. */
async function openExportedFolder(name) {
  if (!name) return;
  try {
    await fetch("api/export/open", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
  } catch (err) {
    console.warn("open folder failed:", err);
  }
}

/* ------------------------------------------------------------------ *
 * Fullscreen preview (view the wallpaper without the editor UI)
 * ------------------------------------------------------------------ */

function setPreview(on) {
  if (on) {
    inspector.stopBubblePlacement();
    // Preview is a viewing mode: dragging/removing sprites via the edit
    // overlays must not be possible in it, so leave edit mode on the way in
    // (also clears any in-progress drag/resize and the overlays).
    if (stageInteraction.isEditMode()) stageInteraction.setEditMode(false);
  }
  document.body.classList.toggle("preview", !!on);
  previewBtn.textContent = on ? "Exit preview" : "Preview";
  previewBtn.classList.toggle("active", !!on);
  previewHint.classList.toggle("hidden", !on);
  if (on) {
    libraryPicker.closePicker();
    layersPanel.classList.add("hidden");
    scenesPanel.classList.add("hidden");
  } else {
    stageInteraction.updateEditOverlays();
  }
  updateStageEmpty();
}

/* ------------------------------------------------------------------ *
 * Settings panel collapse (persisted)
 * ------------------------------------------------------------------ */

const PANEL_KEY = "spineViewer.panelCollapsed";

/* ------------------------------------------------------------------ *
 * Screen layouts + panel tabs
 *
 *  - desktop:   bars above/below, settings panel docked on the right.
 *  - portrait:  phones/tablets held upright — the bars become single
 *               scrolling rows above and below the board and the settings
 *               panel sits under the board (style.css, same queries).
 *  - landscape: short landscape screens (phones on their side) — compact
 *               rows and a narrower side panel; the panel tabs win the
 *               board its room back.
 *
 * The tab strip (#ui-tabs) shows/hides the top bar, the bottom bar and the
 * settings panel in every layout. Visibility is remembered per layout, so
 * hiding everything on a phone leaves the desktop editor alone.
 * ------------------------------------------------------------------ */

const UI_TABS_KEY = "spinalBoard.uiTabs";
const LAYOUT_QUERIES = {
  // Keep in sync with the @media blocks at the end of style.css.
  portrait: "(orientation: portrait) and (max-width: 900px)",
  landscape: "(orientation: landscape) and (max-height: 560px)",
};
const UI_PARTS = ["top", "bottom", "panel"];
const uiTabButtons = [...document.querySelectorAll("#ui-tabs .ui-tab")];
const topBarEl = document.getElementById("top-bar");
const bottomBarEl = document.getElementById("bottom-bar");

function currentLayout() {
  for (const [name, query] of Object.entries(LAYOUT_QUERIES)) {
    if (window.matchMedia?.(query).matches) return name;
  }
  return "desktop";
}

function readUiTabs() {
  try {
    const v = JSON.parse(localStorage.getItem(UI_TABS_KEY) || "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

/** { top, bottom, panel } visibility for a layout (true = shown). The
 *  desktop panel falls back to the older single collapse flag. */
function uiTabsFor(layout) {
  const saved = readUiTabs()[layout] || {};
  const out = {};
  for (const part of UI_PARTS) out[part] = saved[part] !== false;
  if (layout === "desktop" && saved.panel == null) {
    try {
      if (localStorage.getItem(PANEL_KEY) === "1") out.panel = false;
    } catch {}
  }
  return out;
}

let uiLayout = currentLayout();

function afterChromeChange() {
  requestAnimationFrame(() => {
    scene.stageRenderer.resize();
    guideTools.updateGuidesOverlay();
    stageInteraction.updateEditOverlays();
    syncChromeMetrics();
  });
}

/** Expose the bars' heights and the board's box to CSS: popups float above
 *  the bottom bar when it is a scrolling row, and the status toast sits at
 *  the bottom of the board. */
function syncChromeMetrics() {
  const root = document.documentElement.style;
  root.setProperty("--top-bar-h", `${topBarEl?.offsetHeight || 0}px`);
  root.setProperty("--bottom-bar-h", `${bottomBarEl?.offsetHeight || 0}px`);
  const r = stage.getBoundingClientRect();
  root.setProperty("--stage-bottom", `${Math.round(r.bottom)}px`);
  root.setProperty("--stage-cx", `${Math.round(r.left + r.width / 2)}px`);
  root.setProperty("--stage-w", `${Math.round(r.width)}px`);
}

function applyUiTabs(state) {
  document.body.classList.toggle("hide-top", !state.top);
  document.body.classList.toggle("hide-bottom", !state.bottom);
  document.body.classList.toggle("panel-collapsed", !state.panel);
  for (const btn of uiTabButtons) {
    const shown = state[btn.dataset.ui] !== false;
    btn.setAttribute("aria-pressed", String(shown));
    btn.classList.toggle("active", shown);
  }
  afterChromeChange();
}

/** Show (true) / hide (false) one part — "top" | "bottom" | "panel" — in the
 *  current layout and remember it. */
function setUiPart(part, shown) {
  if (!UI_PARTS.includes(part)) return;
  const all = readUiTabs();
  const state = { ...uiTabsFor(uiLayout), [part]: !!shown };
  all[uiLayout] = state;
  try {
    localStorage.setItem(UI_TABS_KEY, JSON.stringify(all));
    if (part === "panel" && uiLayout === "desktop") localStorage.setItem(PANEL_KEY, shown ? "0" : "1");
  } catch {}
  applyUiTabs(state);
}

/** H: hide every panel, or show them all again if any is hidden. */
function toggleAllUiParts() {
  const state = uiTabsFor(uiLayout);
  const show = !UI_PARTS.every((p) => state[p]);
  const all = readUiTabs();
  const next = Object.fromEntries(UI_PARTS.map((p) => [p, show]));
  all[uiLayout] = next;
  try {
    localStorage.setItem(UI_TABS_KEY, JSON.stringify(all));
    if (uiLayout === "desktop") localStorage.setItem(PANEL_KEY, show ? "0" : "1");
  } catch {}
  applyUiTabs(next);
}

function setPanelCollapsed(collapsed) {
  setUiPart("panel", !collapsed);
}

function restorePanelState() {
  uiLayout = currentLayout();
  document.body.dataset.layout = uiLayout;
  applyUiTabs(uiTabsFor(uiLayout));
  for (const btn of uiTabButtons) {
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      const part = btn.dataset.ui;
      setUiPart(part, !uiTabsFor(uiLayout)[part]);
    });
  }
  // Rotating a phone / resizing a window switches layouts: restore that
  // layout's own tab state.
  for (const query of Object.values(LAYOUT_QUERIES)) {
    window.matchMedia?.(query).addEventListener?.("change", () => {
      const next = currentLayout();
      if (next === uiLayout) return;
      uiLayout = next;
      document.body.dataset.layout = uiLayout;
      applyUiTabs(uiTabsFor(uiLayout));
    });
  }
  if (window.ResizeObserver) {
    const ro = new ResizeObserver(() => syncChromeMetrics());
    if (topBarEl) ro.observe(topBarEl);
    if (bottomBarEl) ro.observe(bottomBarEl);
    ro.observe(stage);
  }
  syncChromeMetrics();
  initStatusToast();
}

/** On compact layouts (and whenever the bottom bar is hidden) the status
 *  line floats over the board: flash it for a few seconds per message. */
function initStatusToast() {
  let timer = 0;
  const flash = () => {
    if (!statusEl.textContent.trim()) {
      statusEl.classList.remove("flash");
      return;
    }
    statusEl.classList.add("flash");
    clearTimeout(timer);
    timer = setTimeout(() => statusEl.classList.remove("flash"), 4000);
  };
  new MutationObserver(flash).observe(statusEl, { childList: true, characterData: true, subtree: true });
}

/* ------------------------------------------------------------------ *
 * Events
 * ------------------------------------------------------------------ */

/** In: initialized editor DOM and scene controller from the boot scope.
 * Out: no return value; installs editor interaction handlers.
 * Why: controls must dispatch changes through the same active scene. */
function wireEvents() {
  // "Add character" opens the picker in multi-select add/remove mode; the
  // panel's Character control opens it in single-select "change" mode.
  addCharBtn.addEventListener("click", () => libraryPicker.openPicker("add"));
  characterBtn.addEventListener("click", () => libraryPicker.openPicker("change"));
  libraryPicker.wireControls();
  // Listen on window (not document) so synthetic keydown dispatches on
  // window also reach the handler (real input bubbles to both).
  window.addEventListener("keydown", onKeyDown);

  // Stage: Edit button, sprite selection/press and edit-mode drag/resize.
  stageInteraction.wireControls();

  // Sprite inspector: playback, appearance, audio, bubble and snippet controls.
  inspector.wireControls();

  resetBtn.addEventListener("click", () => {
    if (loadingScene) return;
    scene.resetStage();
    namedScenes.saveCurrentSceneState({ keepMissing: false });
  });
  resetEditsBtn.addEventListener("click", () => scene.resetEdits());

  // Scene controls.
  namedScenes.wireControls();

  // Layer controls.
  layers.wireControls();

  // Settings panel toggle (persisted).
  panelToggle.addEventListener("click", () => setPanelCollapsed(true));
  panelOpen.addEventListener("click", () => setPanelCollapsed(false));

  // Clicking outside an open layers or scenes panel closes it.
  document.addEventListener("click", (ev) => {
    if (!layersPanel.classList.contains("hidden") && !layersPanel.contains(ev.target)) {
      layersPanel.classList.add("hidden");
    }
    if (!scenesPanel.classList.contains("hidden") && !scenesPanel.contains(ev.target)) {
      scenesPanel.classList.add("hidden");
    }
  });
  // Global audio volume (footer).
  audioVolumeRange.addEventListener("input", () => {
    scene.audioVolume = Number(audioVolumeRange.value) / 100;
    scene.persistStage();
  });

  // Guides + preview.
  guideTools.wireControls();
  previewBtn.addEventListener("click", () => setPreview(!document.body.classList.contains("preview")));
  // Export: current scene -> one combined folder (Wallpaper Engine + Octos
  // metadata; Lively generates its own LivelyInfo.json on import) + a .zip for
  // Octos, then offer/perform the open-folder step.
  exportBtn.addEventListener("click", exportCurrentScene);
  if (browserMode) openFolderBtn.classList.add("hidden");
  openFolderBtn.addEventListener("click", () => {
    if (lastExportName) openExportedFolder(lastExportName);
  });

  backgroundSelect.addEventListener("change", () => {
    const v = backgroundSelect.value;
    if (v.startsWith(ANIME_BACKDROP_PREFIX)) {
      applyAnimeBackdrop(v.slice(ANIME_BACKDROP_PREFIX.length));
      return;
    }
    if (v === "image") {
      // "Image / Video…" opens the file picker; revert the select until an
      // image/video lands.
      backgroundSelect.value = backgroundSelectValue();
      backgroundFile.click();
      return;
    }
    scene.bgMode = v;
    if (v === "custom") scene.bgColor = backgroundColorInput.value;
    else if (v === "#0f1115" || v === "#ffffff") scene.bgColor = v;
    scene.applyBackground();
  });

  backgroundColorInput.addEventListener("input", () => {
    scene.bgMode = "custom";
    scene.bgColor = backgroundColorInput.value;
    scene.applyBackground();
  });

  backgroundFile.addEventListener("change", () => {
    const file = backgroundFile.files && backgroundFile.files[0];
    backgroundFile.value = ""; // allow re-selecting the same file
    if (!file) return; // dialog cancelled — select already reverted
    scene.applyBgImage(file);
  });

  // Responsive: refit every sprite + guides on window/stage resize.
  const resizeHandler = () => {
    scene.stageRenderer.resize();
    guideTools.getPerspective()?.onStageResize();
    guideTools.updateGuidesOverlay();
    stageInteraction.updateEditOverlays();
    libraryPicker.fitPickerStrips();
  };
  window.addEventListener("resize", resizeHandler);
  const stageObserver = new ResizeObserver(resizeHandler);
  stageObserver.observe(stage);
  requestAnimationFrame(resizeHandler);
}

/** Keyboard shortcuts.
 *  - Esc: exit preview, else close the picker.
 *  - F:   toggle preview (entering preview always leaves edit mode).
 *  - E:   toggle edit mode.
 *  - A:   open the picker in add/remove mode.
 *  - G:   cycle aspect-ratio guides.
 *  - H:   hide all panels (top bar, bottom bar, settings), or show them again.
 *  Stage keys (delete / arrows / zoom) act on the active sprite; they are
 *  handled last, by the stage sub-module (stageInteraction.handleSpriteKey).
 *  Guards: while the modal picker is open only Esc/F act; while in preview
 *  only Esc/F act; keys are ignored while typing in a field.
 *  In: ev (keydown on window). Out: no return value.
 *  Why: one listener keeps the guard and shortcut order in one place. */
function onKeyDown(ev) {
  if (ev.key === "Escape") {
    if (document.body.classList.contains("preview")) {
      setPreview(false);
      return;
    }
    libraryPicker.closePicker();
    return;
  }
  const tag = (ev.target.tagName || "").toLowerCase();
  const typing =
    tag === "input" || tag === "textarea" || tag === "select" || ev.target.isContentEditable;
  if (typing) return;

  const inPreview = document.body.classList.contains("preview");
  const pickerOpen = !picker.classList.contains("hidden");

  // Preview is a viewing mode: only F (toggle it off) is meaningful there.
  if (inPreview) {
    if (ev.key === "f" || ev.key === "F") {
      ev.preventDefault();
      setPreview(false);
    }
    return;
  }

  if (ev.key === "f" || ev.key === "F") {
    // setPreview(true) turns edit mode off and hides the picker.
    ev.preventDefault();
    setPreview(true);
    return;
  }
  // The picker is a fullscreen modal — it owns the keyboard while open.
  if (pickerOpen) return;

  if (ev.key === "e" || ev.key === "E") {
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
    toggleAllUiParts();
    return;
  }
  // Stage keys (delete / arrows / zoom) for the active sprite come last.
  stageInteraction.handleSpriteKey(ev);
}

/* ------------------------------------------------------------------ *
 * Boot
 * ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ *
 * Anime backdrops, sound toggles and the credits dialog
 * ------------------------------------------------------------------ */

/** Load a bundled backdrop and apply it through the normal image-background
 *  path, so it persists per scene and is included in exports. */
async function applyAnimeBackdrop(fileName) {
  const sceneId = currentSceneId;
  statusEl.textContent = "Loading backdrop…";
  try {
    const res = await fetch(`assets/img/backgrounds/${fileName}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    if (sceneId !== currentSceneId || backgroundSelect.value !== `${ANIME_BACKDROP_PREFIX}${fileName}`) return;
    scene.applyBgImage(new File([blob], fileName, { type: blob.type || "image/jpeg" }));
    statusEl.textContent = "Backdrop applied";
  } catch (err) {
    console.warn("cannot load backdrop:", err);
    statusEl.textContent = "Could not load that backdrop";
    backgroundSelect.value = backgroundSelectValue();
  }
}

function wireSoundControls() {
  const sfxBtn = $("sfx-toggle");
  const paint = () => {
    sfxBtn.setAttribute("aria-pressed", String(isSfxOn()));
    sfxBtn.textContent = isSfxOn() ? "Sound: on" : "Sound: off";
  };
  sfxBtn.addEventListener("click", () => {
    setSfxOn(!isSfxOn());
    paint();
  });
  paint();
}

function wireCredits() {
  const dialog = $("credits-dialog");
  const close = () => dialog.classList.add("hidden");
  $("credits-btn").addEventListener("click", () => dialog.classList.remove("hidden"));
  $("credits-close").addEventListener("click", close);
  dialog.addEventListener("click", (ev) => {
    if (ev.target === dialog) close();
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && !dialog.classList.contains("hidden")) close();
  });
}

libraryPicker.buildPicker();
inspector.populateSpeedSelect();
wireEvents();
initSound();
wireSoundControls();
wireCredits();
initTheme(); initDisclaimer();
guideTools.restoreGuides();
restorePanelState();
guideTools.initPerspectiveTool();
namedScenes.initScenes().then(async () => {
  await namedScenes.loadExamples();
  requestAnimationFrame(() => {
    scene.stageRenderer.resize();
    stageInteraction.updateEditOverlays();
  });
  updateStageEmpty();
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
  get players() {
    return [...scene.sprites.values()].map((s) => s.model);
  },
  get activeCanvas() {
    return stageCanvas;
  },
  get activeId() {
    return scene.activeSpriteId;
  },
  get stage() {
    return scene.stageRenderer;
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
  /** Sprite ids that currently show a speech bubble. */
  get bubbleKeys() {
    return scene.bubbles?.keys ?? [];
  },
  /** Layout of a sprite's bubble on the stage (centre, half size, tail tip). */
  bubbleBox(spriteId) {
    return scene.bubbles?.boxOf(spriteId) ?? null;
  },
  get audioVolume() {
    return scene.audioVolume;
  },
  get audioCatalog() {
    return scene.audioCatalog;
  },
  addSprite: (id, opts) => scene.addSprite(id, opts),
  removeSprite: (id) => scene.removeSprite(id),
  selectCharacter,
  /** Set (object) or clear (null) the active/any sprite's audio snippet. */
  setAudioSnippet: (id, snip) => scene.setAudioSnippet(id, snip),
  background: {
    applyBgImage: (file) => scene.applyBgImage(file),
    get bgMode() {
      return scene.bgMode;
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
    toggle: () => setPreview(!document.body.classList.contains("preview")),
    set: (on) => setPreview(on),
    get on() {
      return document.body.classList.contains("preview");
    },
  },
};
