/**
 * main.js: coordinate scene editing and connect the editor to scene playback.
 *
 * INDEX (by concern)
 *   indexPickerFolders, buildPicker, openPicker   navigate the model library
 *   switchLibrary, switchBrowserLibrary          load a mounted or local library
 *   syncControlsToActive, rebuildAudioPanel       sync the sprite inspector
 *   setSpriteScale                               apply and persist a scale edit
 *   initBubbleControls, rebuildLayersPanel        edit click bubbles and layers
 *   readScenes, writeScenes, switchScene          store and apply scene snapshots
 *   createNewScene, renameScene, deleteScene       manage named scenes
 *   rebuildScenesPanel                           connect scene actions to the list
 *   exportSceneFile, addSceneFromFile, initScenes  transfer or restore snapshots
 *   initPerspectiveTool, applyGuides              configure guides
 *   exportCurrentScene, setPreview                package or preview wallpapers
 *   applyUiTabs, setPanelCollapsed                show or hide editor chrome
 *   pinSprite, updateEditOverlays, setEditMode     keep stage edits in canvas coordinates
 *   wireEvents, onKeyDown                         connect input and shortcuts
 *
 * NOTES
 *   The editor also owns persistence and boot order; wallpaper entries do not import it.
 */
import { SceneController, MAX_SPRITES, defaultClickAnimation, defaultVariant } from "../runtime/scene.js";
import { renderSceneList } from "./scene-list.js";
import { createScaleControl } from "./scale-control.js";
import { Thumbnailer } from "./thumbnailer.js";
import { PreviewQueue } from "./preview-queue.js";
import { loadLibrary } from "../library/manifest-loader.js";
import { assetUrl, setLocalAssetSource } from "../runtime/asset-source.js";
import {
  droppedLibrary,
  folderPermission,
  folderSelection,
  libraryFiles,
  pickFolderLibrary,
  prepareBrowserLibrary,
  readBrowserLibrary,
  saveBrowserLibrary,
  supportsFolderAccess,
} from "../library/browser-library.js";
import { SPEEDS } from "../runtime/spine-player.js";
import { saveAudioUpload, deleteAudioUpload, listAudioUploads } from "../runtime/audio.js";
import { SnippetWaveform } from "./audio-snippet-editor.js";
import { initSound, play as playSound, isSfxOn, setSfxOn } from "./sfx.js";
import { initDisclaimer, initTheme } from "./site-chrome.js";
import { initPerspective, newScenePerspective, normaliseSettings, validGuideSet } from "./perspective-ui.js";
import { BUNDLED_CHARACTERS } from "../library/bundled-library.js";
import { BUBBLE_SHAPES, BUBBLE_THEMES, BUBBLE_SIZES, BUBBLE_SAMPLE_TEXT } from "../runtime/bubble-config.js";

// The picker's "content folder" control remembers its choice under this key;
// it is re-applied to the server on every boot BEFORE the manifest is fetched
// so the library reflects the folder the user last chose.
const CONTENT_FOLDER_KEY = "lwpg.contentRoot";

// Dynamic manifest: prefers the local server's /api/manifest (scans the
// current library folder on every request), falls back to the bundled
// src/library/manifest.js when there is no server.
await applyPersistedContentRoot();
const serverLibrary = await loadLibrary();
const browserMode = !serverLibrary.live && !window.spinalBoard?.isDesktop;
let localLibrary = null;
let libraryThisTabOnly = false;
// A remembered folder the browser needs permission for again (asked on a click).
let folderNeedsPermission = null;
// Why a remembered library could not be opened (e.g. the folder was moved).
let libraryRestoreError = null;
if (browserMode) {
  try {
    const record = await readBrowserLibrary();
    if (record?.handle && (await folderPermission(record.handle)) !== "granted") {
      folderNeedsPermission = record;
    } else if (record) {
      localLibrary = await prepareBrowserLibrary(await libraryFiles(record));
    }
  } catch (error) {
    console.warn("Could not restore the browser library:", error);
    libraryRestoreError = error?.name === "NotFoundError"
      ? "Your library folder could not be found. It may have been moved, renamed or deleted."
      : `Your library could not be opened (${error?.message || error}).`;
  }
  setLocalAssetSource(localLibrary?.assets);
}
let LIBRARY = localLibrary || serverLibrary;
let CHARACTERS = libraryCharacters(LIBRARY);

function libraryCharacters(library) {
  return browserMode
    ? [...library.characters.filter((c) => !BUNDLED_CHARACTERS.some((b) => b.id === c.id)), ...BUNDLED_CHARACTERS]
    : library.characters;
}

// Native abilities offered by the desktop app's preload (electron/
// preload.cjs); absent in the browser build.
const desktopBridge = window.spinalBoard?.isDesktop ? window.spinalBoard : null;

function folderLabel(name) {
  return name.replace(/[_-]+/g, " ").trim().replace(/\b\w/g, (ch) => ch.toUpperCase()) || name;
}

// Reconstruct placement from the scanner. Older bundled manifests may only
// carry `tab`/`subtab` (or neither); keep those usable as well.
function getPickerFolder(siblings, name, parent = null) {
  if (!siblings.has(name)) {
    const label = folderLabel(name);
    siblings.set(name, {
      name, label, parent, children: new Map(),
      path: parent ? `${parent.path} / ${label}` : label,
    });
  }
  return siblings.get(name);
}

const pickerRoots = new Map();
const assetFolders = new Map();
function indexPickerFolders() {
  pickerRoots.clear();
  assetFolders.clear();
  for (const c of CHARACTERS) {
    let folder = getPickerFolder(pickerRoots, c.tab || "library");
    const path = c.folderPath ?? (c.subtab ? [c.subtab] : []);
    for (const name of path) folder = getPickerFolder(folder.children, name, folder);
    assetFolders.set(c.id, folder);
  }
}
const sortedPickerFolders = (folders) => [...folders.values()].sort((a, b) => a.name.localeCompare(b.name));

const $ = (id) => document.getElementById(id);

const characterBtn = $("character-btn");
const characterLabel = $("character-label");
const addCharBtn = $("add-char-btn");
const characterCount = $("character-count");
const variantSelect = $("variant-select");
const animationSelect = $("animation-select");
const clickSelect = $("click-select");
const resetBtn = $("reset-btn");
const resetEditsBtn = $("reset-edits-btn");
const panelToggle = $("panel-toggle");
const panelOpen = $("panel-open");
const panelEmpty = $("panel-empty");
const panelContent = $("panel-content");
const scaleRange = $("scale-range");
const scaleControl = createScaleControl(scaleRange, $("scale-number"), $("scale-value"));
const opacityRange = $("opacity-range");
const opacityValue = $("opacity-value");
const tintColor = $("tint-color");
const mirrorCheck = $("mirror-check");
const brightnessRange = $("brightness-range");
const brightnessValue = $("brightness-value");
const colorRRange = $("color-r-range");
const colorRValue = $("color-r-value");
const colorGRange = $("color-g-range");
const colorGValue = $("color-g-value");
const colorBRange = $("color-b-range");
const colorBValue = $("color-b-value");
const audioTitle = $("audio-title");
const audioAddBtn = $("audio-add-btn");
const audioUploadInput = $("audio-upload");
const audioCustom = $("audio-custom");
const audioCatWrap = $("audio-cat-wrap");
const audioOptions = $("audio-options");
const audioMute = $("audio-mute");
const bubbleShape = $("bubble-shape");
const bubbleOptions = $("bubble-options");
const bubbleTheme = $("bubble-theme");
const bubbleLines = $("bubble-lines");
const bubbleOrder = $("bubble-order");
const bubbleSize = $("bubble-size");
const bubbleSeconds = $("bubble-seconds");
const bubblePreview = $("bubble-preview");
const bubblePlaceBtn = $("bubble-place");
const bubblePlaceReset = $("bubble-place-reset");
const bubbleBoneField = $("bubble-bone-field");
const bubbleBone = $("bubble-bone");
const bubblePlaceHint = $("bubble-place-hint");
let bubbleEditSprite = null; // sprite whose bubble is being positioned
const audioVolumeRange = $("audio-volume");
const audioSnippetEl = $("audio-snippet");
const snippetFileSel = $("snippet-file");
const snippetWaveEl = $("snippet-wave");
const snippetStartInput = $("snippet-start");
const snippetEndInput = $("snippet-end");
const snippetPreviewBtn = $("snippet-preview");
const snippetClearBtn = $("snippet-clear");
const snippetHint = $("snippet-hint");
const playPauseBtn = $("play-pause-btn");
const restartBtn = $("restart-btn");
const loopCheck = $("loop-check");
const speedSelect = $("speed-select");
const layerSelect = $("layer-select");
const layersBtn = $("layers-btn");
const layersPanel = $("layers-panel");
const layersList = $("layers-list");
const layersNewName = $("layers-new-name");
const layersAddBtn = $("layers-add");
const editToggleBtn = $("edit-btn");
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
const pickerSearch = $("picker-search");
const pickerZoom = $("picker-zoom");
const pickerTabs = $("picker-tabs");
const pickerBreadcrumbs = $("picker-breadcrumbs");
const pickerSubtabs = $("picker-subtabs");
const pickerGrids = $("picker-grids");
const pickerGrid = $("picker-grid");
const pickerEmpty = $("picker-empty");
const pickerStatus = $("picker-status");
const pickerClose = $("picker-close");

// Content-folder control (the picker can repoint the library at another
// folder at runtime; the server root is switched via /api/content).
const pickerFolderBtn = $("picker-folder-btn");
const pickerPathBtn = $("picker-path-btn");
const pickerFolderRow = $("picker-folder-row");
const pickerFolderInput = $("picker-folder-input");
const pickerFolderApply = $("picker-folder-apply");
const pickerFolderReset = $("picker-folder-reset");
const pickerFolderStatus = $("picker-folder-status");
const pickerLibraryPath = $("picker-library-path");
const pickerLibraryWarn = $("picker-library-warn");
const pickerWarnings = $("picker-warnings");
const stageEmpty = $("stage-empty");
const dropOverlay = $("drop-overlay");

const charactersById = scene.charactersById;

/** Perspective tool (src/editor/perspective-ui.js); created at boot, see initPerspectiveTool(). */
let persp = null;

/* ------------------------------------------------------------------ *
 * Scene event subscriptions (keep the UI in sync with the scene)
 * ------------------------------------------------------------------ */

scene.on("spriteAdded", () => {
  playSound("add");
  updateSpriteCounter();
  refreshPickerCells();
});

scene.on("spriteRemoved", (sprite) => {
  playSound("remove");
  if (sprite.overlay) {
    sprite.overlay.remove();
    sprite.overlay = null;
  }
  updateSpriteCounter();
  refreshPickerCells();
});

scene.on("activeChanged", () => {
  syncControlsToActive();
  if (editMode) updateEditOverlays();
});

scene.on("status", (sprite, msg) => {
  if (sprite.id === scene.activeSpriteId) statusEl.textContent = msg;
});

scene.on("animationsChanged", (sprite, names, selected) => {
  if (sprite.id === scene.activeSpriteId) {
    onActiveAnimationsChanged(sprite, names, selected, { forceDefault: true });
    if (sprite.bubble) populateBubbleBones(sprite); // bones are known once loaded
    if (editMode) requestAnimationFrame(updateEditOverlays); // fitting completes after this event
  }
});

scene.on("settingsApplied", (sprite) => {
  if (sprite.id === scene.activeSpriteId) syncControlsToActive();
});

scene.on("audioReady", (sprite) => {
  if (sprite.id === scene.activeSpriteId) rebuildAudioPanel();
});

scene.on("editsReset", () => {
  updateEditOverlays();
  if (scene.getActiveSprite()) syncControlsToActive();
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
    persp?.onBackgroundChanged();
    saveCurrentSceneState();
  }
});

scene.on("layersChanged", () => {
  populateLayerSelect();
  rebuildLayersPanel();
  if (scene.getActiveSprite()) syncControlsToActive();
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

function resetEdits() {
  scene.resetEdits();
}

/* ------------------------------------------------------------------ *
 * Audio UI helpers
 * ------------------------------------------------------------------ */

function audioButtonLabel(sprite) {
  const total = sprite && sprite.audioEntry ? sprite.audioEntry.categories.size : 0;
  if (!total) return "—";
  const selected = sprite.audioCategories.size;
  return selected === total ? "All" : `${selected}/${total}`;
}

/** Rebuild the panel's Audio section: custom audio list when present, else
 *  the back-compat voice-line category checkboxes. */
function rebuildAudioPanel() {
  const sprite = getActiveSprite();
  const custom = sprite?.audioEntry?.custom || [];
  const hasCatalog =
    !!sprite && !!sprite.audioEntry && !custom.length && sprite.audioEntry.categories.size > 0;

  audioMute.disabled = !sprite;
  audioMute.checked = !!sprite && sprite.muted;

  if (custom.length) audioTitle.textContent = `Audio (${custom.length})`;
  else if (hasCatalog) audioTitle.textContent = `Audio: ${audioButtonLabel(sprite)}`;
  else audioTitle.textContent = "Audio";

  // Custom audio list (files next to the asset / uploaded).
  audioCustom.innerHTML = "";
  audioCustom.classList.toggle("hidden", !custom.length);
  for (const line of custom) {
    const row = document.createElement("div");
    row.className = "audio-item";

    const name = document.createElement("span");
    name.className = "audio-name";
    name.textContent = line.name;
    name.title = line.url;

    const play = document.createElement("button");
    play.type = "button";
    play.className = "audio-play";
    play.textContent = "▶";
    play.title = "Play this audio";
    play.addEventListener("click", () => {
      if (sprite) scene._playAudioUrl(sprite, line.url);
    });

    const del = document.createElement("button");
    del.type = "button";
    del.className = "audio-remove";
    del.textContent = "✕";
    del.title = "Remove this audio file";
    del.addEventListener("click", () => removeCustomAudio(sprite, line));

    row.appendChild(name);
    row.appendChild(play);
    if (!browserMode || line.idb) row.appendChild(del);
    audioCustom.appendChild(row);
  }

  // Back-compat: the voice-line catalogue's categories.
  audioCatWrap.classList.toggle("hidden", !hasCatalog);
  audioOptions.innerHTML = "";
  if (hasCatalog) {
    for (const category of sprite.audioEntry.categories.keys()) {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "checkbox";
      input.value = category;
      input.checked = sprite.audioCategories.has(category);
      input.addEventListener("change", () => {
        if (input.checked) sprite.audioCategories.add(category);
        else sprite.audioCategories.delete(category);
        audioTitle.textContent = `Audio: ${audioButtonLabel(sprite)}`;
        scene.persistStage();
      });
      label.appendChild(input);
      label.appendChild(document.createTextNode(category));
      audioOptions.appendChild(label);
    }
  }
  refreshSnippetEditor();
}

/* ------------------------------------------------------------------ *
 * Audio snippets (editor-only waveform trim)
 * ------------------------------------------------------------------ */

/** One shared waveform (created lazily — the panel can rebuild before this
 *  module's top-level initialisers finish during boot). */
let snippetWave = null;
function snippetEditor() {
  if (!snippetWave) {
    snippetWave = new SnippetWaveform(snippetWaveEl, (start, end) => {
      const sprite = getActiveSprite();
      if (sprite) applySnippetFromUI(sprite, start, end);
    });
  }
  return snippetWave;
}
let snippetSpriteId = null;
let snippetFileUrl = null;
let snippetInputsLocked = false;

const fmtSec = (v) => `${(Number(v) || 0).toFixed(2)}s`;

/** The audio line the snippet editor currently targets for a sprite. */
function currentSnippetLine(sprite) {
  const custom = sprite?.audioEntry?.custom || [];
  if (!custom.length) return null;
  const snip = sprite.audioSnippet;
  if (snip && custom.some((l) => l.name === snip.name)) {
    return custom.find((l) => l.name === snip.name) ?? null;
  }
  return custom[0];
}

/** Persist a trimmed range as the sprite's snippet and sync the inputs. */
function applySnippetFromUI(sprite, start, end) {
  const line = currentSnippetLine(sprite);
  if (!line) return;
  scene.setAudioSnippet(sprite.id, {
    name: line.name,
    file: line.idb ? null : line.url,
    start,
    end,
  });
  snippetInputsLocked = true;
  snippetStartInput.value = fmtSec(start).slice(0, -1);
  snippetEndInput.value = fmtSec(end).slice(0, -1);
  snippetInputsLocked = false;
  snippetHint.textContent = `Snippet set: ${fmtSec(start)} → ${fmtSec(end)} (plays on press)`;
}

function setSnippetInputs(start, end) {
  snippetInputsLocked = true;
  snippetStartInput.value = (Number(start) || 0).toFixed(2);
  snippetEndInput.value = (Number(end) || 0).toFixed(2);
  snippetInputsLocked = false;
}

/** Rebuild the snippet section for the active sprite (waveform reload only
 *  when the sprite/file actually changed). */
async function refreshSnippetEditor() {
  const sprite = getActiveSprite();
  const custom = sprite?.audioEntry?.custom || [];
  const show = !!sprite && custom.length > 0;
  audioSnippetEl.classList.toggle("hidden", !show);
  if (!show) {
    snippetSpriteId = null;
    snippetFileUrl = null;
    snippetFileSel.innerHTML = "";
    snippetHint.textContent = "";
    snippetEditor().destroy();
    return;
  }

  const snip =
    sprite.audioSnippet && custom.some((l) => l.name === sprite.audioSnippet.name)
      ? sprite.audioSnippet
      : null;
  const chosenName = snip ? snip.name : custom[0].name;

  // Refresh the file <select> options for this sprite's audio files.
  snippetFileSel.innerHTML = "";
  for (const line of custom) {
    const opt = document.createElement("option");
    opt.value = line.name;
    opt.textContent = line.name;
    opt.selected = line.name === chosenName;
    snippetFileSel.appendChild(opt);
  }

  const line = custom.find((l) => l.name === chosenName) ?? custom[0];
  if (!line) return;

  if (snippetSpriteId === sprite.id && snippetFileUrl === line.url) {
    // Already showing this file — keep the region in sync with the model.
    if (!snip) setSnippetInputs(0, snippetEditor().duration ?? (snippetEndInput.value || 0));
    else setSnippetInputs(snip.start, snip.end ?? (snippetEditor().duration ?? snip.start));
    return;
  }

  snippetSpriteId = sprite.id;
  snippetFileUrl = line.url;
  snippetHint.textContent = "Loading waveform…";
  const sid = sprite.id;
  const ok = await snippetEditor().load(assetUrl(line.url), snip ? snip.start : 0, snip ? snip.end : null);
  // The active sprite may have changed while the audio was decoding.
  const still = getActiveSprite();
  if (!still || still.id !== sid) return;
  if (ok) {
    const dur = snippetEditor().duration;
    if (snip) setSnippetInputs(snip.start, snip.end != null ? snip.end : dur ?? snip.start);
    else setSnippetInputs(0, dur ?? 0);
    snippetHint.textContent = snip
      ? `Snippet: ${fmtSec(snip.start)} → ${fmtSec(snip.end ?? dur)}`
      : "Drag the region's edges to trim; the element plays the highlighted part when pressed.";
  } else {
    snippetHint.textContent = "Could not decode this audio file for trimming.";
  }
}

snippetFileSel.addEventListener("change", () => {
  const sprite = getActiveSprite();
  if (!sprite) return;
  // A snippet belongs to one audio file — switching files starts untrimmed.
  scene.setAudioSnippet(sprite.id, null);
  snippetSpriteId = null;
  snippetFileUrl = null;
  snippetHint.textContent = "";
  refreshSnippetEditor();
});

snippetClearBtn.addEventListener("click", () => {
  const sprite = getActiveSprite();
  if (!sprite) return;
  scene.setAudioSnippet(sprite.id, null);
  snippetSpriteId = null;
  snippetFileUrl = null;
  setSnippetInputs(0, snippetEditor().duration ?? 0);
  snippetHint.textContent = "No snippet — the element plays its audio normally.";
  refreshSnippetEditor();
});

snippetStartInput.addEventListener("input", () => {
  if (snippetInputsLocked) return;
  const sprite = getActiveSprite();
  const s = parseFloat(snippetStartInput.value);
  const e = parseFloat(snippetEndInput.value);
  if (!sprite || !Number.isFinite(s) || !Number.isFinite(e) || e <= s) return;
  applySnippetFromUI(sprite, s, e);
  snippetEditor().update(s, e);
});

snippetEndInput.addEventListener("input", () => {
  if (snippetInputsLocked) return;
  const sprite = getActiveSprite();
  const s = parseFloat(snippetStartInput.value);
  const e = parseFloat(snippetEndInput.value);
  if (!sprite || !Number.isFinite(s) || !Number.isFinite(e) || e <= s) return;
  applySnippetFromUI(sprite, s, e);
  snippetEditor().update(s, e);
});

snippetPreviewBtn.addEventListener("click", () => {
  const sprite = getActiveSprite();
  const line = currentSnippetLine(sprite);
  if (!sprite || !line) return;
  const s = parseFloat(snippetStartInput.value) || 0;
  const e = parseFloat(snippetEndInput.value);
  if (!Number.isFinite(e) || e <= s) {
    snippetHint.textContent = "Set a valid end after the start to preview.";
    return;
  }
  if (!sprite.audioSnippet) {
    scene.setAudioSnippet(sprite.id, {
      name: line.name,
      file: line.idb ? null : line.url,
      start: s,
      end: e,
    });
  }
  snippetEditor().update(s, e);
  snippetEditor().preview();
  snippetHint.textContent = `Previewing ${fmtSec(s)} → ${fmtSec(e)}`;
});

/** Attach an uploaded custom-audio line to a sprite and refresh the UI. */
function addCustomAudio(sprite, line) {
  let entry = sprite.audioEntry;
  if (!entry) {
    entry = { sourceId: sprite.characterId, categories: new Map(), custom: [] };
    sprite.audioEntry = entry;
  } else if (!Array.isArray(entry.custom)) {
    entry.custom = [];
  }
  if (!entry.custom.some((l) => l.name === line.name)) entry.custom.push(line);
  scene.audioCatalog.invalidate(sprite.characterId);
  rebuildAudioPanel();
  scene.persistStage();
  statusEl.textContent = `Audio added: ${line.name}`;
}

/** Remove a custom-audio line (deletes the server file or the IndexedDB
 *  upload, whichever backs it). */
async function removeCustomAudio(sprite, line) {
  const entry = sprite.audioEntry;
  if (!entry?.custom) return;
  if (line.idb) {
    try {
      await deleteAudioUpload(sprite.characterId, line.name);
    } catch (err) {
      console.warn("cannot delete audio upload:", err);
    }
    if (line.url) {
      try {
        URL.revokeObjectURL(line.url);
      } catch {}
    }
  } else {
    // A file next to the asset — ask the dev server to delete it.
    try {
      await fetch(`api/audio?path=${encodeURIComponent(line.url)}`, { method: "DELETE" });
    } catch {}
  }
  entry.custom = entry.custom.filter((l) => l !== line);
  // A snippet referencing the deleted file is gone too.
  if (sprite.audioSnippet && sprite.audioSnippet.name === line.name) {
    sprite.audioSnippet = null;
  }
  scene.audioCatalog.invalidate(sprite.characterId);
  rebuildAudioPanel();
  scene.persistStage();
  statusEl.textContent = `Audio removed: ${line.name}`;
}

/** Compute the next free audio file name for IndexedDB fallback uploads. */
async function nextIdbAudioName(charId, base, ext) {
  const character = charactersById.get(charId);
  const existing = new Set();
  for (const url of character?.audio || []) existing.add(url.slice(url.lastIndexOf("/") + 1));
  try {
    for (const u of await listAudioUploads(charId)) existing.add(u.name);
  } catch {}
  const first = `${base}${ext}`;
  if (!existing.has(first)) return first;
  for (let n = 1; n < 1000; n++) {
    const name = `${base}_${String(n).padStart(2, "0")}${ext}`;
    if (!existing.has(name)) return name;
  }
  return `${base}_${Date.now()}${ext}`;
}

/** Upload a custom audio file for a sprite: the dev server's upload endpoint
 *  when available (writes the file next to the asset), IndexedDB otherwise. */
async function uploadCustomAudio(sprite, file) {
  const character = charactersById.get(sprite.characterId);
  if (!character || !character.audioBase || !character.audioDir) {
    statusEl.textContent = "This asset cannot take custom audio.";
    return;
  }
  const dot = file.name.lastIndexOf(".");
  const ext = dot >= 0 ? file.name.slice(dot).toLowerCase() : "";
  const AUDIO_EXTS = [".wav", ".mp3", ".ogg", ".m4a"];
  if (!AUDIO_EXTS.includes(ext)) {
    statusEl.textContent = `Unsupported audio format (${ext || "none"}).`;
    return;
  }
  const base = character.audioBase;
  if (!browserMode) try {
    const res = await fetch(
      `api/audio?folder=${encodeURIComponent(character.audioDir)}&base=${encodeURIComponent(base)}&ext=${encodeURIComponent(ext)}`,
      { method: "POST", body: file }
    );
    if (res.ok) {
      const data = await res.json();
      addCustomAudio(sprite, { name: data.name, url: data.path, idb: false });
      return;
    }
  } catch {
    // No server — fall through to IndexedDB storage.
  }
  try {
    const name = await nextIdbAudioName(sprite.characterId, base, ext);
    await saveAudioUpload(sprite.characterId, name, file);
    addCustomAudio(sprite, { name, url: URL.createObjectURL(file), idb: true });
  } catch (err) {
    console.warn("cannot store audio upload:", err);
    statusEl.textContent = "Could not save the audio file.";
  }
}

/* ------------------------------------------------------------------ *
 * Header controls (bound to the active sprite)
 * ------------------------------------------------------------------ */

/** In: current scene selection and model state from the editor scope.
 * Out: no return value; refreshes the inspector controls.
 * Why: each selection has its own playback, transform and appearance settings. */
function syncControlsToActive() {
  const sprite = getActiveSprite();
  if (!sprite) {
    panelEmpty.classList.remove("hidden");
    panelContent.classList.add("hidden");
    characterLabel.textContent = "—";
    variantSelect.innerHTML = "";
    variantSelect.disabled = true;
    animationSelect.innerHTML = "";
    animationSelect.disabled = true;
    clickSelect.innerHTML = "";
    clickSelect.disabled = true;
    playPauseBtn.disabled = true;
    mirrorCheck.checked = false;
    mirrorCheck.disabled = true;
    layerSelect.innerHTML = "";
    layerSelect.disabled = true;
    statusEl.textContent = "";
    return;
  }
  panelEmpty.classList.add("hidden");
  panelContent.classList.remove("hidden");
  const character = charactersById.get(sprite.characterId);
  characterLabel.textContent = character?.name ?? "—";
  populateVariantSelectFor(sprite);
  if (sprite.model.animationNames.length) {
    onActiveAnimationsChanged(sprite, sprite.model.animationNames, sprite.model.currentAnimation);
  } else {
    animationSelect.innerHTML = "";
    const opt = document.createElement("option");
    opt.textContent = "(no animations)";
    opt.disabled = true;
    opt.selected = true;
    animationSelect.appendChild(opt);
    animationSelect.disabled = true;
    clickSelect.innerHTML = "";
    clickSelect.disabled = true;
  }
  speedSelect.value = String(sprite.model.speed);
  loopCheck.checked = sprite.model.loop;
  // With perspective auto-sizing both Scale inputs edit the character scale.
  if (persp) persp.syncScaleControl(sprite);
  else scaleControl.render(sprite.model.layoutConfig?.scale ?? 1);
  persp?.syncSpritePanel();
  opacityRange.value = String(Math.round(sprite.opacity * 100));
  opacityValue.textContent = `${Math.round(sprite.opacity * 100)}%`;
  tintColor.value = sprite.tint;
  const briPct = Math.round((sprite.brightness ?? 1) * 100);
  brightnessRange.value = String(briPct);
  brightnessValue.textContent = `${briPct}%`;
  const rgb = sprite.rgb || {};
  const setChannel = (range, valueEl, channel) => {
    const pct = Math.round((rgb[channel] ?? 1) * 100);
    range.value = String(pct);
    valueEl.textContent = `${pct}%`;
  };
  setChannel(colorRRange, colorRValue, "r");
  setChannel(colorGRange, colorGValue, "g");
  setChannel(colorBRange, colorBValue, "b");
  mirrorCheck.disabled = false;
  mirrorCheck.checked = !!sprite.model.mirror;
  populateLayerSelect();
  layerSelect.disabled = false;
  if (scene.layers.some((l) => l.id === sprite.layer)) layerSelect.value = sprite.layer;
  else layerSelect.value = scene.layers[0]?.id ?? "";
  audioVolumeRange.value = String(Math.round(scene.audioVolume * 100));
  syncBubbleControls(sprite);
  rebuildAudioPanel();
  updatePlayPauseLabel();
  statusEl.textContent = sprite.statusText;
}

/* ------------------------------------------------------------------ *
 * Speech bubble (shown when the element is clicked)
 * ------------------------------------------------------------------ */

function fillSelect(select, entries) {
  for (const [value, label] of entries) {
    const opt = document.createElement("option");
    opt.value = value;
    opt.textContent = label;
    select.appendChild(opt);
  }
}

/** Bone choices for the active Spine sprite ("Element" = no bone). */
function populateBubbleBones(sprite) {
  const bones = scene.spriteBones(sprite);
  bubbleBoneField.classList.toggle("hidden", !bones.length);
  const key = `${sprite?.id}|${bones.length}`;
  if (bubbleBone.dataset.key !== key) {
    bubbleBone.dataset.key = key;
    bubbleBone.replaceChildren();
    fillSelect(bubbleBone, [["", "Element"], ...bones.map((name) => [name, `Bone: ${name}`])]);
  }
  const bone = sprite?.bubble?.bone ?? "";
  if (bone && !bones.includes(bone)) fillSelect(bubbleBone, [[bone, `Bone: ${bone} (missing)`]]);
  bubbleBone.value = bone;
}

function syncBubbleControls(sprite) {
  const b = sprite?.bubble;
  if (bubbleEditSprite && (!b || bubbleEditSprite !== sprite?.id)) stopBubblePlacement();
  bubbleShape.value = b?.shape ?? "";
  bubbleOptions.classList.toggle("hidden", !b);
  if (!b) return;
  populateBubbleBones(sprite);
  bubblePlaceReset.disabled = !b.place;
  bubbleTheme.value = b.theme;
  if (document.activeElement !== bubbleLines) bubbleLines.value = b.lines.join("\n");
  bubbleOrder.value = b.order;
  bubbleSize.value = b.size;
  bubbleSeconds.value = [...bubbleSeconds.options].some((o) => Number(o.value) === b.seconds) ? String(b.seconds) : "0";
}

/** Read the bubble controls into the active sprite. */
function applyBubbleControls({ preview = false } = {}) {
  const sprite = getActiveSprite();
  if (!sprite) return;
  const shape = bubbleShape.value;
  if (!shape) {
    scene.setSpriteBubble(sprite.id, null);
    syncBubbleControls(sprite);
    return;
  }
  let lines = bubbleLines.value.split(/\r?\n/);
  if (!sprite.bubble && !lines.some((l) => l.trim())) lines = [BUBBLE_SAMPLE_TEXT[shape] ?? "Hello!"];
  scene.setSpriteBubble(sprite.id, {
    shape,
    theme: bubbleTheme.value,
    lines,
    order: bubbleOrder.value,
    size: bubbleSize.value,
    seconds: Number(bubbleSeconds.value),
    place: sprite.bubble?.place ?? null,
    bone: sprite.bubble ? bubbleBone.value : "",
  });
  syncBubbleControls(sprite);
  // While positioning, the pinned bubble reflects every change.
  if (bubbleEditSprite === sprite.id) scene.editSpriteBubble(sprite, BUBBLE_SAMPLE_TEXT[shape]);
  else if (preview) scene.showSpriteBubble(sprite);
}

/* Positioning: the bubble stays up with drag handles until "Done". */

function startBubblePlacement() {
  const sprite = getActiveSprite();
  if (!sprite?.bubble) return;
  if (document.body.classList.contains("preview")) setPreview(false);
  bubbleEditSprite = sprite.id;
  bubblePlaceBtn.textContent = "Done";
  bubblePlaceBtn.setAttribute("aria-pressed", "true");
  bubblePlaceBtn.classList.add("active");
  bubblePlaceHint.classList.remove("hidden");
  scene.editSpriteBubble(sprite, BUBBLE_SAMPLE_TEXT[sprite.bubble.shape]);
}

function stopBubblePlacement() {
  if (!bubbleEditSprite) return;
  bubbleEditSprite = null;
  scene.stopBubbleEdit();
  bubblePlaceBtn.textContent = "Position on stage";
  bubblePlaceBtn.setAttribute("aria-pressed", "false");
  bubblePlaceBtn.classList.remove("active");
  bubblePlaceHint.classList.add("hidden");
}

function initBubbleControls() {
  fillSelect(bubbleShape, BUBBLE_SHAPES);
  fillSelect(bubbleTheme, BUBBLE_THEMES);
  fillSelect(bubbleSize, BUBBLE_SIZES);
  bubbleTheme.value = "comic";
  bubbleSize.value = "m";
  bubbleShape.addEventListener("change", () => applyBubbleControls({ preview: true }));
  for (const el of [bubbleTheme, bubbleOrder, bubbleSize]) el.addEventListener("change", () => applyBubbleControls({ preview: true }));
  bubbleSeconds.addEventListener("change", () => applyBubbleControls());
  bubbleLines.addEventListener("input", () => applyBubbleControls());
  bubbleLines.addEventListener("blur", () => syncBubbleControls(getActiveSprite()));
  bubblePreview.addEventListener("click", () => {
    const sprite = getActiveSprite();
    if (!sprite?.bubble) return;
    stopBubblePlacement();
    scene.showSpriteBubble(sprite);
  });
  bubbleBone.addEventListener("change", () => applyBubbleControls({ preview: true }));
  bubblePlaceBtn.addEventListener("click", () => (bubbleEditSprite ? stopBubblePlacement() : startBubblePlacement()));
  bubblePlaceReset.addEventListener("click", () => {
    const sprite = getActiveSprite();
    if (!sprite?.bubble) return;
    sprite.bubble.place = null;
    scene.persistStage();
    syncBubbleControls(sprite);
    if (bubbleEditSprite !== sprite.id) scene.showSpriteBubble(sprite);
  });
  scene.on("bubbleMoved", (sprite) => {
    if (sprite === getActiveSprite()) bubblePlaceReset.disabled = !sprite.bubble?.place;
  });
  window.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && bubbleEditSprite) stopBubblePlacement();
  });
}

function populateVariantSelectFor(sprite) {
  const character = charactersById.get(sprite.characterId);
  variantSelect.innerHTML = "";
  // Custom image/video assets have no variants.
  const variants = character && character.variants ? Object.keys(character.variants) : [];
  if (!variants.length) {
    const opt = document.createElement("option");
    opt.textContent = "(no variants)";
    opt.disabled = true;
    opt.selected = true;
    variantSelect.appendChild(opt);
    variantSelect.disabled = true;
    return;
  }
  variantSelect.disabled = false;
  for (const name of variants) {
    const opt = document.createElement("option");
    opt.value = name;
    opt.textContent = name;
    if (name === sprite.variant) opt.selected = true;
    variantSelect.appendChild(opt);
  }
}

function onActiveAnimationsChanged(sprite, names, selected, opts = {}) {
  animationSelect.innerHTML = "";
  if (!names.length) {
    const opt = document.createElement("option");
    opt.textContent = "(no animations)";
    opt.disabled = true;
    opt.selected = true;
    animationSelect.appendChild(opt);
    animationSelect.disabled = true;
    rebuildClickSelectFor(sprite, [], opts);
    updatePlayPauseLabel();
    return;
  }
  animationSelect.disabled = false;
  for (const name of names) {
    const opt = document.createElement("option");
    opt.value = name;
    opt.textContent = name;
    if (name === selected) opt.selected = true;
    animationSelect.appendChild(opt);
  }
  rebuildClickSelectFor(sprite, names, opts);
  updatePlayPauseLabel();
}

function rebuildClickSelectFor(sprite, names, opts = {}) {
  clickSelect.innerHTML = "";
  const noneOpt = document.createElement("option");
  noneOpt.value = "none";
  noneOpt.textContent = "none";
  clickSelect.appendChild(noneOpt);
  for (const name of names) {
    const opt = document.createElement("option");
    opt.value = name;
    opt.textContent = name;
    clickSelect.appendChild(opt);
  }
  clickSelect.disabled = names.length === 0;

  // A fresh load applies the kind-specific default. Spine: variant-specific
  // (aim -> aim_fire, cover -> reload, normal -> action). Live2D: the model's
  // inferred reaction motion (e.g. a touch-named motion or TapBody group). On
  // a mere re-activation of the same sprite, keep the manual choice.
  const stored = sprite.clickAnimation;
  const fallback = () => {
    if (sprite.kind === "live2d") {
      const d = sprite.model.live2d?.defaultClickName;
      if (d && names.includes(d)) return d;
      const byStem = names.find((n) => /touch|tap|click|press|hit/i.test(n));
      return byStem ?? "none";
    }
    return defaultClickAnimation(sprite.variant, names);
  };
  const wanted = opts.forceDefault
    ? fallback()
    : stored === "none" || (stored && names.includes(stored))
      ? stored
      : fallback();
  clickSelect.value = wanted;
  sprite.clickAnimation = wanted;
}

function updatePlayPauseLabel() {
  const p = getActivePlayer();
  if (!p) {
    playPauseBtn.textContent = "Pause";
    playPauseBtn.disabled = true;
    return;
  }
  playPauseBtn.textContent = p.paused ? "Play" : "Pause";
  playPauseBtn.disabled = !p.playing && !p.currentAnimation;
}

function populateSpeedSelect() {
  speedSelect.innerHTML = "";
  for (const s of SPEEDS) {
    const opt = document.createElement("option");
    opt.value = String(s);
    opt.textContent = `${s}x`;
    if (s === 1) opt.selected = true;
    speedSelect.appendChild(opt);
  }
}

/* ------------------------------------------------------------------ *
 * Layers UI (per-sprite layer select + layer management panel)
 * ------------------------------------------------------------------ */

function populateLayerSelect() {
  layerSelect.innerHTML = "";
  for (const l of scene.layers) {
    const opt = document.createElement("option");
    opt.value = l.id;
    opt.textContent = l.name;
    layerSelect.appendChild(opt);
  }
}

function rebuildLayersPanel() {
  layersList.innerHTML = "";
  scene.layers.forEach((layer, index) => {
    const row = document.createElement("div");
    row.className = "layer-item";

    const name = document.createElement("button");
    name.type = "button";
    name.className = "layer-name";
    name.textContent = layer.name;
    name.title = "Rename layer";
    name.addEventListener("click", () => {
      const n = window.prompt("Layer name", layer.name);
      if (n != null && n.trim()) scene.renameLayer(layer.id, n.trim());
    });

    const up = document.createElement("button");
    up.type = "button";
    up.className = "layer-up";
    up.textContent = "↑";
    up.title = "Move layer down";
    up.disabled = index === 0;
    up.addEventListener("click", () => scene.reorderLayer(layer.id, index - 1));

    const down = document.createElement("button");
    down.type = "button";
    down.className = "layer-down";
    down.textContent = "↓";
    down.title = "Move layer up";
    down.disabled = index === scene.layers.length - 1;
    down.addEventListener("click", () => scene.reorderLayer(layer.id, index + 1));

    const del = document.createElement("button");
    del.type = "button";
    del.className = "layer-delete";
    del.textContent = "✕";
    del.title = "Delete layer (its sprites move to the bottom layer)";
    del.addEventListener("click", () => scene.removeLayer(layer.id));

    row.appendChild(name);
    row.appendChild(up);
    row.appendChild(down);
    row.appendChild(del);
    layersList.appendChild(row);
  });
}

/* ------------------------------------------------------------------ *
 * Character picker: folder navigation, global search, viewport previews.
 * ------------------------------------------------------------------ */

const THUMB_W = 256;
const THUMB_H = 320;
const PREVIEW_MARGIN = 160; // px, prefetch the next row or two while scrolling
const PICKER_ZOOM_KEY = "spinalBoard.pickerThumbnailSize";
const gridCells = new Map(); // id -> card plus its folder and search data
const thumbnailer = new Thumbnailer(charactersById, setCellThumbnail);

/** Renders thumbnails for custom image/video assets (best-effort). */
class CustomAssetThumbnailer extends PreviewQueue {
  constructor(onThumbnail) {
    super(onThumbnail);
    this.canvas = null;
  }

  _ensureCanvas() {
    if (this.canvas) return this.canvas;
    this.canvas = document.createElement("canvas");
    this.canvas.width = THUMB_W;
    this.canvas.height = THUMB_H;
    this.canvas.style.position = "fixed";
    this.canvas.style.left = "-10000px";
    this.canvas.style.top = "0";
    document.body.appendChild(this.canvas);
    return this.canvas;
  }

  async _renderOne(id) {
    const c = charactersById.get(id);
    if (!c) return null;
    const canvas = this._ensureCanvas();
    const ctx = canvas.getContext("2d");
    try {
      const source = c.kind === "video" ? await this._videoFrame(c.url) : await this._image(c.url);
      if (!source) return null;
      const w = source.videoWidth || source.naturalWidth || 0;
      const h = source.videoHeight || source.naturalHeight || 0;
      if (!w || !h) return null;
      ctx.clearRect(0, 0, THUMB_W, THUMB_H);
      const scale = Math.min(THUMB_W / w, THUMB_H / h);
      const dw = w * scale;
      const dh = h * scale;
      ctx.drawImage(source, (THUMB_W - dw) / 2, (THUMB_H - dh) / 2, dw, dh);
      return canvas.toDataURL("image/png");
    } catch (err) {
      console.warn(`[CustomThumbnailer] ${id}: ${err.message}`);
      return null;
    }
  }

  _image(url) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = assetUrl(url);
    });
  }

  _videoFrame(url) {
    return new Promise((resolve) => {
      const v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.preload = "auto";
      v.style.position = "fixed";
      v.style.left = "-9999px";
      v.style.width = "2px";
      v.style.height = "2px";
      let done = false;
      const finish = (val) => {
        if (done) return;
        done = true;
        try {
          v.pause();
          v.remove();
        } catch {}
        resolve(val);
      };
      v.addEventListener("error", () => finish(null));
      v.addEventListener("loadeddata", () => {
        try {
          v.currentTime = 0.1;
        } catch {}
      });
      v.addEventListener("seeked", () => finish(v), { once: true });
      v.addEventListener("loadedmetadata", () => {
        if (v.videoWidth) setTimeout(() => finish(v), 400);
      });
      document.body.appendChild(v);
      v.src = assetUrl(url);
      v.load();
      v.play().catch(() => {});
      setTimeout(() => finish(null), 4000);
    });
  }
}

const customThumbnailer = new CustomAssetThumbnailer(setCellThumbnail);

// Prefer the user's library on open; bundled examples remain a separate tab.
let activePickerFolder;
/** "add" = multi-select add/remove; "change" = replace the active sprite. */
let pickerMode = "add";

function buildPickerGrid() {
  const cards = document.createDocumentFragment();
  for (const c of CHARACTERS) {
    const folder = assetFolders.get(c.id);
    const previews = c.kind === "live2d" ? null
      : ["image", "video", "gif"].includes(c.kind) ? customThumbnailer : thumbnailer;
    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "picker-cell";
    cell.dataset.id = c.id;
    cell.title = `${c.name} — ${folder.path}`;

    const thumb = document.createElement("div");
    thumb.className = "picker-thumb";
    const placeholder = document.createElement("div");
    placeholder.className = "thumb-placeholder";
    placeholder.textContent = previews ? "…" : "Live2D";
    placeholder.setAttribute("aria-hidden", "true");
    thumb.appendChild(placeholder);

    const check = document.createElement("span");
    check.className = "picker-check";
    check.textContent = "✓";
    thumb.appendChild(check);

    const name = document.createElement("div");
    name.className = "picker-name";
    name.textContent = c.name;

    const variants = document.createElement("div");
    variants.className = "picker-variants";
    if (c.kind === "image") variants.textContent = "image";
    else if (c.kind === "video") variants.textContent = "video";
    else if (c.kind === "gif") variants.textContent = "gif";
    else if (c.kind === "live2d") variants.textContent = c.live2dVersion === 2 ? "cubism 2" : "live2d";
    else {
      const n = Object.keys(c.variants || {}).length;
      variants.textContent = `${n} variant${n === 1 ? "" : "s"}`;
    }

    const location = document.createElement("div");
    location.className = "picker-location";
    location.textContent = folder.path;
    cell.append(thumb, name, variants, location);

    cell.addEventListener("click", () => onPickerCellClick(c.id));
    cards.appendChild(cell);

    const text = `${c.id} ${c.name} ${folder.path}`.toLowerCase();
    const searchText = `${text} ${text.replace(/[_-]+/g, " ")}`;
    gridCells.set(c.id, { root: cell, placeholder, folder, previews, searchText });
  }
  pickerGrid.appendChild(cards);
}

/** Route a picker-cell click by the current mode. */
function onPickerCellClick(id) {
  if (pickerMode === "change") changeActiveSpriteCharacter(id);
  else toggleSprite(id);
}

function makeFolderButton(folder, className, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = folder.label;
  button.setAttribute("aria-label", folder.label);
  button.title = folder.path;
  button.addEventListener("click", onClick);
  return button;
}

function buildPicker() {
  indexPickerFolders();
  activePickerFolder = sortedPickerFolders(pickerRoots).find((folder) => folder.name !== "examples") ?? pickerRoots.get("examples");
  gridCells.clear();
  pickerGrid.replaceChildren();
  pickerTabs.replaceChildren();
  if (!pickerRoots.size) {
    pickerGrids.appendChild(buildLibraryEmpty());
    return;
  }
  for (const folder of sortedPickerFolders(pickerRoots)) {
    const button = makeFolderButton(folder, "picker-tab", () => showPickerFolder(folder));
    button.dataset.tab = folder.name;
    pickerTabs.appendChild(button);
  }
  buildPickerGrid();
}

/** True when `folder` is `ancestor` or nested anywhere below it. */
function folderWithin(folder, ancestor) {
  for (let f = folder; f; f = f.parent) if (f === ancestor) return true;
  return false;
}

/** Folders act as filters: a folder shows every asset nested below it, and
 *  the chip row narrows the view to one subfolder. In a folder without
 *  subfolders the row keeps showing its siblings so the filter can be
 *  switched in one click ("All" returns to the parent). */
function renderPickerFolders(searching) {
  const path = [];
  for (let folder = activePickerFolder; folder; folder = folder.parent) path.unshift(folder);

  for (const button of pickerTabs.children) {
    const active = !searching && button.dataset.tab === path[0]?.name;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  }

  pickerBreadcrumbs.replaceChildren();
  pickerSubtabs.replaceChildren();
  const showPath = !searching && (path.length > 1 || activePickerFolder?.children.size > 0);
  pickerBreadcrumbs.classList.toggle("hidden", !showPath);
  pickerSubtabs.classList.add("hidden");
  if (!showPath) return;

  for (const folder of path) {
    if (folder === activePickerFolder) {
      const current = document.createElement("span");
      current.textContent = folder.label;
      current.title = folder.path;
      current.setAttribute("aria-current", "location");
      pickerBreadcrumbs.appendChild(current);
    } else {
      pickerBreadcrumbs.appendChild(makeFolderButton(folder, "picker-crumb", () => showPickerFolder(folder, true)));
    }
  }
  pickerBreadcrumbs.scrollLeft = pickerBreadcrumbs.scrollWidth;

  const filterBase = activePickerFolder.children.size ? activePickerFolder : activePickerFolder.parent;
  if (filterBase) {
    const all = makeFolderButton(filterBase, "picker-tab picker-folder picker-all", () => showPickerFolder(filterBase, true));
    all.textContent = "All";
    all.dataset.all = "";
    all.setAttribute("aria-label", `All of ${filterBase.label}`);
    all.title = `Everything in ${filterBase.path}`;
    pickerSubtabs.appendChild(all);
    for (const child of sortedPickerFolders(filterBase.children)) {
      const button = makeFolderButton(child, "picker-tab picker-folder", () => showPickerFolder(child, true));
      button.dataset.subtab = child.name;
      pickerSubtabs.appendChild(button);
    }
    for (const button of pickerSubtabs.children) {
      const active = button === all ? filterBase === activePickerFolder : button.dataset.subtab === activePickerFolder.name && filterBase !== activePickerFolder;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    }
  }
  pickerSubtabs.classList.toggle("hidden", !pickerSubtabs.childElementCount);
}

function showPickerFolder(folder, moveFocus = false) {
  const previous = activePickerFolder;
  activePickerFolder = folder;
  pickerSearch.value = "";
  applyPickerView();
  if (moveFocus) {
    const chips = [...pickerSubtabs.children];
    const backTo = chips.find((child) => previous?.parent === folder && child.dataset.subtab === previous.name);
    (backTo ?? chips.find((child) => child.classList.contains("active")) ?? pickerSubtabs.firstElementChild ?? pickerGrids).focus();
  }
}

function applyPickerView() {
  const terms = pickerSearch.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const searching = terms.length > 0;
  pickerGrid.classList.toggle("searching", searching);
  renderPickerFolders(searching);
  fitPickerStrips();
  resetPickerPreviews();

  let count = 0;
  pickerGrids.scrollTop = 0;
  for (const [id, cell] of gridCells) {
    const visible = searching ? terms.every((term) => cell.searchText.includes(term)) : folderWithin(cell.folder, activePickerFolder);
    cell.root.style.display = visible ? "" : "none";
    if (!visible) continue;
    count++;
    if (cell.previews && cell.previews.get(id) === undefined) pickerPreviewObserver.observe(cell.root);
  }
  refreshPickerCells();
  pickerEmpty.hidden = !pickerRoots.size || count > 0;
  pickerEmpty.textContent = searching ? "No assets match your search." : "This folder has no assets.";

  if (!pickerRoots.size) {
    pickerStatus.textContent = "No assets found.";
  } else if (pickerMode === "change") {
    const active = scene.getActiveSprite();
    const activeName = charactersById.get(active?.characterId)?.name ?? "the current element";
    pickerStatus.textContent = `Pick a character to replace ${activeName}`;
  } else {
    const noun = searching ? "result" : "asset";
    pickerStatus.textContent = `${count} ${noun}${count === 1 ? "" : "s"}${searching ? " across the library" : ""}`;
  }
}

/** Tabs/subtabs: the strips wrap onto up to two rows by default (CSS); when a
 *  strip would need more rows than fit, it is switched (.scroll) to ONE line
 *  that scrolls horizontally, so a huge number of folders never clips or eats
 *  the panel's height. Re-run whenever the strips change or the window
 *  resizes. */
function fitPickerStrips() {
  for (const el of [pickerTabs, pickerSubtabs]) {
    if (el.clientHeight <= 0) continue; // hidden — measured when shown
    const left = el.scrollLeft;
    el.classList.remove("scroll");
    el.classList.toggle("scroll", el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1);
    el.scrollLeft = left;
  }
}

// Observe the scroller, not the window. Initially only the first viewport and
// its overscan are queued; crossing new rows later replaces stale pending jobs.
let pickerPreviewFrame = 0;
const pickerPreviewCandidates = new Set();
const pickerPreviewObserver = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    if (isIntersecting) pickerPreviewCandidates.add(target);
    else pickerPreviewCandidates.delete(target);
  }
  schedulePickerPreviews();
}, { root: pickerGrids, rootMargin: `${PREVIEW_MARGIN}px 0px` });

function resetPickerPreviews() {
  pickerPreviewObserver.disconnect();
  pickerPreviewObserver.takeRecords();
  pickerPreviewCandidates.clear();
  cancelAnimationFrame(pickerPreviewFrame);
  pickerPreviewFrame = 0;
  thumbnailer.setTargets([]);
  customThumbnailer.setTargets([]);
}

function schedulePickerPreviews() {
  if (pickerPreviewFrame || picker.classList.contains("hidden")) return;
  pickerPreviewFrame = requestAnimationFrame(() => {
    pickerPreviewFrame = 0;
    const viewport = pickerGrids.getBoundingClientRect();
    const targets = [];
    for (const root of pickerPreviewCandidates) {
      const rect = root.getBoundingClientRect();
      // Re-rank even if the observed overscan set didn't change: newly visible
      // rows should jump ahead of rows that are only near the viewport.
      const distance = Math.max(0, viewport.top - rect.bottom, rect.top - viewport.bottom);
      if (rect.height && distance <= PREVIEW_MARGIN) targets.push({ id: root.dataset.id, distance, top: rect.top, left: rect.left });
    }
    targets.sort((a, b) => a.distance - b.distance || a.top - b.top || a.left - b.left);
    thumbnailer.setTargets(targets.filter(({ id }) => gridCells.get(id).previews === thumbnailer).map(({ id }) => id));
    customThumbnailer.setTargets(targets.filter(({ id }) => gridCells.get(id).previews === customThumbnailer).map(({ id }) => id));
  });
}

function setPickerThumbnailSize(value) {
  // Keep the actual control value as the single source of truth for clamping.
  pickerZoom.value = value;
  pickerGrid.style.setProperty("--picker-card-size", `${pickerZoom.value}px`);
  pickerZoom.setAttribute("aria-valuetext", `${pickerZoom.value} pixels wide`);
  schedulePickerPreviews();
}

function setCellThumbnail(id, url) {
  const cell = gridCells.get(id);
  if (!cell) return;
  pickerPreviewObserver.unobserve(cell.root);
  pickerPreviewCandidates.delete(cell.root);
  if (url == null) {
    cell.placeholder.classList.add("failed");
    cell.placeholder.textContent = "";
    return;
  }
  const img = document.createElement("img");
  img.alt = ""; // the asset name is already part of the card
  img.decoding = "async";
  img.addEventListener("load", () => cell.placeholder.remove(), { once: true });
  img.src = assetUrl(url);
  cell.root.querySelector(".picker-thumb").appendChild(img);
}

function openPicker(mode = "add") {
  pickerMode = mode === "change" ? "change" : "add";
  picker.classList.toggle("change-mode", pickerMode === "change");
  picker.classList.remove("hidden");
  pickerSearch.value = "";
  pickerFolderRow.classList.add("hidden"); // fresh open: collapsed path row
  if (!librarySwitchInProgress) setFolderStatus("");
  applyPickerView();
  pickerSearch.focus();
}

function closePicker() {
  pickerMode = "add";
  picker.classList.remove("change-mode");
  picker.classList.add("hidden");
  resetPickerPreviews();
}

/* ------------------------------------------------------------------ *
 * Library folder (runtime switch of the content library)
 *
 * The picker's library bar shows the folder being read and changes it: the
 * native folder dialog in the desktop app, a typed/pasted path in the
 * browser, or a folder dropped onto the window. A candidate folder is
 * scanned first (GET /api/content/preview) so the user learns what was found
 * — or why nothing was — before anything changes. Switching points the
 * server at the folder (POST /api/content), remembers it, and reloads.
 * ------------------------------------------------------------------ */

let librarySwitchInProgress = false;

/** Show a message under the library bar ("" hides it). */
function setFolderStatus(message, { error = false } = {}) {
  pickerFolderStatus.textContent = message;
  pickerFolderStatus.classList.toggle("error", !!error);
  pickerFolderStatus.classList.toggle("hidden", !message);
}

function setLibrarySwitchInProgress(busy) {
  librarySwitchInProgress = busy;
  for (const b of [pickerFolderBtn, pickerPathBtn, pickerFolderApply, pickerFolderReset]) b.disabled = busy;
}

/** Fill the library bar from the loaded manifest. */
function renderLibraryBar() {
  // LRM marks keep the path's slashes in place inside the RTL (end-visible) box.
  pickerLibraryPath.textContent = LIBRARY.root
    ? `\u200e${LIBRARY.root}${libraryThisTabOnly ? " (this tab only)" : ""}\u200e`
    : folderNeedsPermission
      ? `${folderNeedsPermission.name} (needs permission)`
      : (browserMode ? "No local folder selected" : "Built-in list (no library server)");
  pickerLibraryPath.title = LIBRARY.root ?? folderNeedsPermission?.name ?? "";
  const n = LIBRARY.warnings.length;
  pickerLibraryWarn.classList.toggle("hidden", !n);
  pickerLibraryWarn.textContent = `⚠ ${n} skipped`;
  pickerWarnings.textContent = LIBRARY.warnings.join("\n");
  // Without the desktop bridge "Choose folder…" is the path entry itself.
  pickerPathBtn.classList.toggle("hidden", !desktopBridge);
  for (const b of [pickerFolderBtn, pickerPathBtn, pickerFolderReset]) b.disabled = !browserMode && !LIBRARY.live;
  if (browserMode) {
    pickerFolderReset.textContent = "Clear local library";
    pickerFolderReset.disabled = !localLibrary && !folderNeedsPermission;
  }
}

/** One line on where the static editor keeps the chosen library. */
function browserLibraryNote() {
  return supportsFolderAccess()
    ? "Your files stay where they are. The browser only remembers which folder you chose."
    : "This browser saves a copy if it fits in site storage. Otherwise, the folder is available only in this tab until you reload.";
}

/** Primary actions for a remembered folder that needs permission again. */
function reconnectActions(actions) {
  const allow = document.createElement("button");
  allow.type = "button";
  allow.className = "primary";
  allow.textContent = `Allow access to “${folderNeedsPermission.name}”`;
  allow.addEventListener("click", reconnectLibraryFolder);
  const other = document.createElement("button");
  other.type = "button";
  other.textContent = "Choose another folder…";
  other.addEventListener("click", chooseLibraryFolder);
  actions.append(allow, other);
}

/** Plain-language summary of what the scanner looks for. */
const LIBRARY_HELP = `Spinal Board looks for Spine skeletons (<code>.skel</code> or <code>.json</code> with a matching <code>.atlas</code> and its <code>.png</code> textures — Spine 3.7 to 4.1), Live2D models, images, GIFs and videos.`;

/** The picker body for a library with nothing in it. */
function buildLibraryEmpty() {
  const box = document.createElement("div");
  box.className = "library-empty";
  if (folderNeedsPermission) {
    box.innerHTML = `
      <h2>Reconnect your library</h2>
      <p>Your browser needs your OK to read <code>${escapeHtml(folderNeedsPermission.name)}</code> again.</p>`;
    const actions = document.createElement("div");
    actions.className = "stage-empty-actions";
    actions.style.justifyContent = "flex-start";
    reconnectActions(actions);
    box.appendChild(actions);
    return box;
  }
  const where = LIBRARY.root
    ? `<p class="library-empty-path">Looking in <code>${escapeHtml(LIBRARY.root)}</code></p>`
    : "";
  box.innerHTML = `
    <h2>No characters found in this library</h2>
    ${where}
    <p>${LIBRARY_HELP}</p>
    <p>Pick the folder you downloaded or extracted — any of these layouts work:</p>
    <ul>
      <li>a folder of character folders, e.g. <code>BD2 Spines\\char000101\\char000101.skel</code></li>
      <li>a single character folder, or a folder with loose <code>.skel</code> + <code>.atlas</code> files</li>
      <li>a library of tabs, e.g. <code>content\\characters\\…</code> and <code>content\\media\\…</code></li>
    </ul>`;
  const actions = document.createElement("div");
  actions.className = "stage-empty-actions";
  actions.style.justifyContent = "flex-start";
  const choose = document.createElement("button");
  choose.type = "button";
  choose.className = "primary";
  choose.textContent = "Choose library folder…";
  choose.disabled = !browserMode && !LIBRARY.live;
  choose.addEventListener("click", chooseLibraryFolder);
  actions.appendChild(choose);
  box.appendChild(actions);
  const tip = document.createElement("p");
  tip.style.marginTop = "12px";
  tip.textContent = browserMode ? `Choose or drop a folder. ${browserLibraryNote()}` : desktopBridge
    ? "Tip: you can also drag a folder onto this window."
    : "Tip: paste the folder's full path — in Windows Explorer, Shift + right-click the folder → “Copy as path”.";
  box.appendChild(tip);
  if (LIBRARY.warnings.length) {
    const warn = document.createElement("pre");
    warn.className = "picker-warnings";
    warn.style.border = "none";
    warn.style.padding = "0";
    warn.textContent = `Skipped:\n${LIBRARY.warnings.slice(0, 20).join("\n")}${LIBRARY.warnings.length > 20 ? `\n… and ${LIBRARY.warnings.length - 20} more` : ""}`;
    box.appendChild(warn);
  }
  return box;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/** "Choose folder…": native dialog in the desktop app, path entry otherwise. */
async function chooseLibraryFolder() {
  if (librarySwitchInProgress) return;
  if (picker.classList.contains("hidden")) openPicker("add");
  if (browserMode) {
    // Chromium: remember the folder itself. Elsewhere: copy the files in.
    if (supportsFolderAccess()) switchBrowserLibrary(pickFolderLibrary);
    else browserFolderInput().click();
    return;
  }
  if (!desktopBridge) {
    showPathEntry();
    return;
  }
  let dir = null;
  try {
    dir = await desktopBridge.pickFolder(LIBRARY.root || "");
  } catch (err) {
    setFolderStatus(`Cannot open the folder dialog (${err.message}). Use “Paste path” instead.`, { error: true });
    return;
  }
  if (dir) await switchLibrary(dir);
}

let folderInput;
function browserFolderInput() {
  if (folderInput) return folderInput;
  folderInput = document.createElement("input");
  folderInput.type = "file";
  folderInput.id = "browser-library-folder";
  folderInput.setAttribute("webkitdirectory", "");
  folderInput.multiple = true;
  folderInput.hidden = true;
  folderInput.addEventListener("change", () => {
    const record = folderSelection(folderInput.files);
    folderInput.value = "";
    if (record.entries.length) switchBrowserLibrary(() => record);
  });
  document.body.appendChild(folderInput);
  return folderInput;
}

/**
 * Switch the static editor's library. `select` resolves to a record to use,
 * null to clear the library, or undefined when the user cancelled.
 */
async function switchBrowserLibrary(select) {
  if (librarySwitchInProgress) return;
  setLibrarySwitchInProgress(true);
  setFolderStatus("Scanning local files…");
  try {
    const record = await select();
    if (record === undefined) {
      setFolderStatus("");
      return;
    }
    const preview = record ? await prepareBrowserLibrary(await libraryFiles(record)) : null;
    if (preview && !preview.characters.length) {
      setFolderStatus(`Nothing usable found in ${preview.root}.${preview.warnings.length ? ` ${preview.warnings.slice(0, 3).join("; ")}` : ""}`, { error: true });
      return;
    }
    if (scene.sprites.size && !window.confirm("Change the local library? Characters not in the next library will not be available on the stage.")) {
      setFolderStatus("");
      return;
    }
    try {
      await saveBrowserLibrary(record);
    } catch (error) {
      if (!preview || error?.name !== "QuotaExceededError") throw error;
      useTransientLibrary(preview);
      const message = "Browser storage is full or this library is too large to save. You can use it in this tab, but you'll need to choose it again after reloading.";
      setFolderStatus(message);
      statusEl.textContent = message;
      return;
    }
    if (preview) {
      try { sessionStorage.setItem(LIBRARY_SWITCHED_KEY, `${preview.characters.length} local item(s)`); } catch {}
    }
    location.reload();
  } catch (error) {
    setFolderStatus(`Could not open the local library: ${error.message}`, { error: true });
  } finally {
    setLibrarySwitchInProgress(false);
    if (!localLibrary && !folderNeedsPermission) pickerFolderReset.disabled = true;
  }
}

/** Mount an unsaved library in this document without reloading away its Files. */
function useTransientLibrary(preview) {
  saveCurrentSceneState();
  const current = getCurrentSceneRec();
  const state = current?.state ?? scene.captureStage();
  loadingScene = true;
  try {
    resetPickerPreviews();
    thumbnailer.clear();
    customThumbnailer.clear();
    scene.resetStage();
    localLibrary = LIBRARY = preview;
    libraryThisTabOnly = true;
    folderNeedsPermission = null;
    libraryRestoreError = null;
    setLocalAssetSource(preview.assets);
    CHARACTERS = libraryCharacters(preview);
    scene.setCharacters(CHARACTERS);
    buildPicker();
    scene.restoreSprites(state);
  } finally {
    loadingScene = false;
  }
  saveCurrentSceneState();
  renderLibraryBar();
  delete stageEmpty.dataset.libraryHasItems;
  updateStageEmpty();
  if (!picker.classList.contains("hidden")) openPicker("add");
}

/** Ask the browser for permission to read the remembered folder again. */
async function reconnectLibraryFolder() {
  if (!folderNeedsPermission || librarySwitchInProgress) return;
  try {
    const state = await folderPermission(folderNeedsPermission.handle, { request: true });
    if (state === "granted") {
      location.reload();
      return;
    }
    const message = `Spinal Board was not allowed to read “${folderNeedsPermission.name}”. Allow access, or choose another folder.`;
    statusEl.textContent = message;
    setFolderStatus(message, { error: true });
  } catch (error) {
    const message = `Could not reconnect the library (${error.message}). Choose the folder again.`;
    statusEl.textContent = message;
    setFolderStatus(message, { error: true });
  }
}

function showPathEntry() {
  pickerFolderRow.classList.remove("hidden");
  if (!pickerFolderInput.value) pickerFolderInput.value = LIBRARY.root || "";
  pickerFolderInput.focus();
  pickerFolderInput.select();
}

/**
 * Point the library at `dir` ("" = the default folder): preview it, explain
 * an empty result, confirm when the stage would lose characters, then switch
 * and reload.
 */
async function switchLibrary(dir, { allowEmpty = false } = {}) {
  if (librarySwitchInProgress) return;
  setLibrarySwitchInProgress(true);
  setFolderStatus(dir ? "Scanning folder…" : "");
  try {
    const res = await fetch(`api/content/preview?dir=${encodeURIComponent(dir)}`, { cache: "no-store" });
    const preview = await res.json().catch(() => null);
    if (!res.ok || !preview) throw new Error(`HTTP ${res.status}`);
    if (!preview.ok) {
      setFolderStatus(`Cannot use “${dir}”: ${preview.error}`, { error: true });
      return;
    }
    if (preview.dir === LIBRARY.root) {
      setFolderStatus(`Already using ${preview.dir}`);
      return;
    }
    if (!preview.items && !allowEmpty) {
      const why = preview.warnings.length ? `\nSkipped: ${preview.warnings.slice(0, 3).join("; ")}` : "";
      setFolderStatus(
        `Nothing usable found in ${preview.dir}.\nSpinal Board needs Spine skeletons (.skel or .json + .atlas + textures), Live2D models, images or videos.${why}`,
        { error: true }
      );
      return;
    }
    const tabs = preview.tabs.length;
    const summary = `${preview.items} item${preview.items === 1 ? "" : "s"}${tabs > 1 ? ` in ${tabs} tabs` : ""}`;
    if (
      scene.sprites.size &&
      !window.confirm(
        `Use this library folder?\n\n${preview.dir}\n(${summary})\n\nCharacters on the stage that are not in this folder will be removed from the scene.`
      )
    ) {
      setFolderStatus("");
      return;
    }
    const apply = await fetch("api/content", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dir: preview.dir }),
    });
    const data = await apply.json().catch(() => null);
    if (!apply.ok || !data?.ok) {
      setFolderStatus(`Cannot use that folder: ${data?.error || `HTTP ${apply.status}`}`, { error: true });
      return;
    }
    try {
      if (dir) localStorage.setItem(CONTENT_FOLDER_KEY, data.dir);
      else localStorage.removeItem(CONTENT_FOLDER_KEY);
      sessionStorage.setItem(LIBRARY_SWITCHED_KEY, summary);
    } catch {}
    location.reload();
  } catch (err) {
    setFolderStatus(`Failed: ${err.message}`, { error: true });
  } finally {
    setLibrarySwitchInProgress(false);
  }
}

/** Set after a switch so the reloaded editor can confirm what was loaded. */
const LIBRARY_SWITCHED_KEY = "lwpg.librarySwitched";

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
    reconnectActions(actions);
  } else if (libraryRestoreError) {
    card.innerHTML = `<h2>Library not found</h2><p></p>`;
    card.querySelector("p").textContent = `${libraryRestoreError} Choose it again to continue.`;
    button("Choose library folder…", true, chooseLibraryFolder);
  } else if (LIBRARY.characters.length) {
    card.innerHTML = `<h2>Your stage is empty</h2><p>Add characters, images or videos from your library to start building a wallpaper.</p>`;
    button("＋ Add character", true, () => openPicker("add"));
  } else {
    card.innerHTML = `<h2>Welcome to Spinal Board</h2><p>Start by choosing the folder that holds your Spine characters or media.</p>`;
    button("Choose library folder…", true, chooseLibraryFolder);
    if (browserMode && BUNDLED_CHARACTERS.length) {
      button("Open demo scene", false, openDemoScene);
      button("Browse demo assets", false, () => openPicker("add"));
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

/**
 * Drag a folder (or any file inside one) onto the window to use it as the
 * library. Only the desktop app can see the dropped path.
 */
function initFolderDrop() {
  const hasFiles = (ev) => [...(ev.dataTransfer?.types || [])].includes("Files");
  let depth = 0;
  window.addEventListener("dragenter", (ev) => {
    if (!hasFiles(ev)) return;
    depth++;
    dropOverlay.classList.remove("hidden");
  });
  window.addEventListener("dragleave", (ev) => {
    if (!hasFiles(ev)) return;
    depth = Math.max(0, depth - 1);
    if (!depth) dropOverlay.classList.add("hidden");
  });
  window.addEventListener("dragover", (ev) => {
    if (!hasFiles(ev)) return;
    ev.preventDefault();
    ev.dataTransfer.dropEffect = "copy";
  });
  window.addEventListener("drop", (ev) => {
    if (!hasFiles(ev)) return;
    // Audio files dropped on the audio panel are handled there.
    if (ev.defaultPrevented) {
      depth = 0;
      dropOverlay.classList.add("hidden");
      return;
    }
    ev.preventDefault();
    depth = 0;
    dropOverlay.classList.add("hidden");
    if (browserMode) {
      // Read the dropped items now: they are unreadable once this event ends.
      const select = droppedLibrary(ev.dataTransfer.items, ev.dataTransfer.files);
      openPicker("add");
      switchBrowserLibrary(select);
      return;
    }
    const file = ev.dataTransfer.files?.[0];
    const path = file && desktopBridge ? desktopBridge.pathForFile(file) : "";
    openPicker("add");
    if (!path) {
      setFolderStatus(
        "Dropping folders works in the desktop app. Here, paste the folder's path instead.",
        { error: true }
      );
      showPathEntry();
      return;
    }
    switchLibrary(path);
  });
}

/** On boot: point the server at the remembered content folder (if any) so the
 *  manifest/picker describe the library the user last chose. A no-op when
 *  nothing was remembered or when there is no /api/content (static hosting). */
async function applyPersistedContentRoot() {
  let stored = null;
  try {
    stored = localStorage.getItem(CONTENT_FOLDER_KEY);
  } catch {}
  if (!stored) return;
  try {
    const res = await fetch("api/content", { cache: "no-store" });
    if (!res.ok) return; // static deployment — leave localStorage alone
    const cur = await res.json();
    if (cur && cur.dir === stored) return; // already applied
    const apply = await fetch("api/content", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dir: stored }),
    });
    const data = await apply.json().catch(() => null);
    if (!apply.ok || !data || !data.ok) {
      // The remembered folder is gone — drop it and keep the server default.
      try {
        localStorage.removeItem(CONTENT_FOLDER_KEY);
      } catch {}
    }
  } catch {
    // No server reachable — keep the remembered choice for the next run.
  }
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
    closePicker();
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
  refreshPickerCells();
  closePicker();
  statusEl.textContent = `Element changed to ${character.name}`;
}

/** Show which characters are already on stage (✓ badge); in change mode,
 *  highlight the active sprite's current character instead. */
function refreshPickerCells() {
  const onStage = new Set([...scene.sprites.values()].map((s) => s.characterId));
  const activeChar = pickerMode === "change" ? scene.getActiveSprite()?.characterId : null;
  for (const [id, cell] of gridCells) {
    cell.root.classList.toggle("on-stage", pickerMode !== "change" && onStage.has(id));
    cell.root.classList.toggle("current-char", pickerMode === "change" && id === activeChar);
  }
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
  closePicker();
  return sprite ? sprite.id : null;
}

/* ------------------------------------------------------------------ *
 * Scenes (named, locally saved scene configurations — replaces presets)
 *
 * Each scene stores a full state snapshot (sprites, layers, audio volume and
 * background mode/colour) in localStorage under "spineViewer.scenes"; the
 * background image/video blob lives in IndexedDB keyed by the scene id. The
 * current scene is auto-saved on every change via scene.onPersist.
 * ------------------------------------------------------------------ */

const SCENES_KEY = "spineViewer.scenes";

function readScenes() {
  try {
    const raw = localStorage.getItem(SCENES_KEY);
    const data = raw ? JSON.parse(raw) : null;
    if (data && Array.isArray(data.list)) return data;
  } catch (err) {
    console.warn("cannot read scenes:", err);
  }
  return null;
}

function writeScenes(data) {
  try {
    // currentSceneId is the single source of truth; scenesData.current is
    // derived at write time so it can never go stale.
    localStorage.setItem(SCENES_KEY, JSON.stringify({ current: currentSceneId, list: data.list }));
  } catch (err) {
    console.warn("cannot save scenes:", err);
  }
}

let scenesData = null; // { current: sceneId, list: [{ id, name, state }] }
let currentSceneId = null;
let loadingScene = false;

function getCurrentSceneRec() {
  return scenesData ? scenesData.list.find((s) => s.id === currentSceneId) : null;
}

function emptySceneState() {
  return {
    active: null,
    layers: [{ id: "layer-1", name: "Layer 1" }],
    sprites: [],
    zOrder: [],
    audioVolume: 1,
    bg: { mode: "transparent", color: "#000000" },
    perspective: newScenePerspective(),
  };
}

/** Copy the current controller state into the current scene record. */
function saveCurrentSceneState({ keepMissing = true } = {}) {
  if (!scenesData || loadingScene) return;
  const rec = getCurrentSceneRec();
  if (!rec) return;
  const state = scene.captureStage();
  // Keep library-dependent sprites even when their folders are missing or
  // permission is pending. Guide edits and available sprites still save.
  const missing = keepMissing ? (rec.state?.sprites || []).filter((s) => !charactersById.has(s.characterId)) : [];
  state.sprites.push(...missing);
  const missingIds = new Set(missing.map((s) => s.characterId));
  state.zOrder.push(...(rec.state?.zOrder || []).filter((id) => missingIds.has(id)));
  if (!state.active && missingIds.has(rec.state?.active)) state.active = rec.state.active;
  rec.state = { ...state, bg: { mode: scene.bgMode, color: scene.bgColor } };
  writeScenes(scenesData);
}

/** Replace the controller with a scene's saved state and refresh the UI. */
async function loadSceneStateInto(state, sceneId) {
  loadingScene = true;
  scene.bgDbKey = sceneId;
  try {
    await scene.applyState(state, { bgBlobKey: sceneId });
    persp?.onSceneLoaded();
  } finally {
    loadingScene = false;
  }
  saveCurrentSceneState();
  audioVolumeRange.value = String(Math.round(scene.audioVolume * 100));
  populateLayerSelect();
  rebuildLayersPanel();
  syncControlsToActive();
}

/** Switch to another scene (saving the current one first). */
async function switchScene(sceneId) {
  const rec = scenesData.list.find((s) => s.id === sceneId);
  if (!rec || loadingScene) return false;
  if (sceneId === currentSceneId) return true;
  saveCurrentSceneState();
  currentSceneId = sceneId;
  writeScenes(scenesData);
  await loadSceneStateInto(rec.state, sceneId);
  rebuildScenesPanel();
  statusEl.textContent = `Scene: ${rec.name}`;
  return true;
}

/** Create a new EMPTY scene (zero sprites, default layer, transparent
 *  background) and switch to it immediately, clearing the stage. */
async function createNewScene(name = null) {
  const id = `scene-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const label = String(name || "").trim() || `Scene ${scenesData.list.length + 1}`;
  const state = emptySceneState();
  scenesData.list.push({ id, name: label, state });
  writeScenes(scenesData);
  await switchScene(id);
  rebuildScenesPanel();
  statusEl.textContent = `New empty scene: ${label}`;
  return id;
}

function renameScene(id, name) {
  const rec = scenesData.list.find((s) => s.id === id);
  if (!rec) return;
  name = String(name || "").trim();
  if (!name) return;
  rec.name = name;
  writeScenes(scenesData);
  rebuildScenesPanel();
}

async function deleteScene(id) {
  if (scenesData.list.length <= 1) {
    statusEl.textContent = "Cannot delete the last scene";
    return;
  }
  scenesData.list = scenesData.list.filter((s) => s.id !== id);
  try {
    await scene.deleteBgImage(id);
  } catch (err) {
    console.warn("cannot delete scene image:", err);
  }
  if (currentSceneId === id) {
    currentSceneId = scenesData.list[0].id;
    writeScenes(scenesData);
    await loadSceneStateInto(scenesData.list[0].state, currentSceneId);
  } else {
    writeScenes(scenesData);
  }
  rebuildScenesPanel();
}

/** In: current scene records and editor panel from the boot scope.
 * Out: no return value; refreshes the list of named scenes.
 * Why: switching a scene should still close the editor's scene popover. */
function rebuildScenesPanel() {
  renderSceneList(scenesList, scenesData.list, currentSceneId, {
    loadScene(id) {
      switchScene(id);
      scenesPanel.classList.add("hidden");
    },
    renameScene,
    deleteScene,
  });
}

/* ------------------------------------------------------------------ *
 * Scene files (JSON export / import) and bundled example scenes
 *
 * A scene file is { format: "spinal-board-scene", version: 1, name, state,
 * background }. `background` is { preset: "anime:<file>" } for a bundled
 * backdrop, { file: { name, type, dataUrl } } for a user image/video, or
 * null. Character ids refer to the library, so sprites only load when the
 * same characters are available; guides and settings always travel.
 *
 * Example scenes ship in assets/examples/examples.json ({ scenes: [scene
 * file + { id, backdropDefault? }] }). Each is added to the scene list once
 * per browser; an example with backdropDefault: true also provides the
 * default perspective guides for its bundled backdrop.
 * ------------------------------------------------------------------ */

const SCENE_FILE_FORMAT = "spinal-board-scene";
const EXAMPLES_URL = "assets/examples/examples.json";
const EXAMPLES_SEEDED_KEY = "spinalBoard.examplesSeeded";

function backdropPresetNames() {
  return [...backgroundSelect.options]
    .filter((o) => o.value.startsWith(ANIME_BACKDROP_PREFIX))
    .map((o) => o.value.slice(ANIME_BACKDROP_PREFIX.length));
}

/** The current scene as a scene-file object. */
async function sceneFileObject() {
  saveCurrentSceneState();
  const rec = getCurrentSceneRec();
  if (!rec || loadingScene) return null;
  const state = structuredClone(rec.state);
  if (state.perspective && state.perspective.guides == null) {
    // A portable scene must not depend on this browser's backdrop defaults.
    state.perspective.guides = persp?.getEffectiveGuides() ?? null;
  }
  let background = null;
  if (scene.bgMode === "image" && scene.bgImageBlob) {
    const name = scene.bgImageBlob.name || "";
    if (name && backdropPresetNames().includes(name)) {
      background = { preset: `${ANIME_BACKDROP_PREFIX}${name}` };
    } else {
      background = { file: { name: name || "background", type: scene.bgImageBlob.type || "", dataUrl: await blobToBase64(scene.bgImageBlob) } };
    }
  }
  return { format: SCENE_FILE_FORMAT, version: 1, name: rec.name, background, state };
}

async function exportSceneFile() {
  const obj = await sceneFileObject();
  if (!obj) return;
  const slug = obj.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "scene";
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${slug}.spinal-scene.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  statusEl.textContent = `Scene file saved: ${link.download}`;
}

/** Add a scene from a scene-file object. Returns the new scene id or null. */
async function addSceneFromFile(obj, { switchTo = true, id = null } = {}) {
  if (obj?.format !== SCENE_FILE_FORMAT || obj.version !== 1 || !Array.isArray(obj.state?.sprites)) {
    throw new Error("Not a supported Spinal Board scene file.");
  }
  const state = structuredClone(obj.state);
  if (state.sprites.length > MAX_SPRITES || state.sprites.some((s) => typeof s?.characterId !== "string") ||
      (state.layers != null && (!Array.isArray(state.layers) || state.layers.some((l) => typeof l?.id !== "string"))) ||
      (state.zOrder != null && (!Array.isArray(state.zOrder) || state.zOrder.some((id) => typeof id !== "string")))) {
    throw new Error("The scene has invalid sprites or layers.");
  }
  if (state.perspective?.guides != null && !validGuideSet(state.perspective.guides)) {
    throw new Error("The scene has invalid perspective guides.");
  }
  state.perspective = normaliseSettings(state.perspective);
  id = id || `scene-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  if (scenesData.list.some((s) => s.id === id)) return null;
  let blob = null;
  const bg = obj.background;
  if (bg?.preset != null) {
    const fileName = typeof bg.preset === "string" && bg.preset.startsWith(ANIME_BACKDROP_PREFIX)
      ? bg.preset.slice(ANIME_BACKDROP_PREFIX.length) : "";
    if (!backdropPresetNames().includes(fileName)) throw new Error("Unknown bundled backdrop.");
    const res = await fetch(`assets/img/backgrounds/${fileName}`);
    if (!res.ok) throw new Error("Could not load the bundled backdrop.");
    const data = await res.blob();
    blob = new File([data], fileName, { type: data.type || "image/jpeg" });
  } else if (bg?.file) {
    const url = bg.file.dataUrl;
    if (typeof url !== "string" || !/^data:(image|video)\//i.test(url)) throw new Error("Invalid background media.");
    const data = await (await fetch(url)).blob();
    blob = new File([data], String(bg.file.name || "background"), { type: data.type });
  }
  // Imports can only use the embedded image/video or a known bundled preset;
  // bg.file is reserved for trusted baked wallpaper exports.
  const color = /^#[\da-f]{6}$/i.test(state.bg?.color) ? state.bg.color : "#000000";
  const mode = ["transparent", "custom", "#0f1115", "#ffffff"].includes(state.bg?.mode) ? state.bg.mode : "transparent";
  state.bg = { mode: blob ? "image" : mode, color };
  if (blob) await scene.saveBgImage(blob, id);
  const base = String(obj.name || "Imported scene").trim() || "Imported scene";
  let name = base;
  for (let n = 2; scenesData.list.some((s) => s.name === name); n++) name = `${base} (${n})`;
  scenesData.list.push({ id, name, state });
  writeScenes(scenesData);
  if (switchTo) await switchScene(id);
  rebuildScenesPanel();
  return id;
}

async function importSceneFile(file) {
  try {
    const obj = JSON.parse(await file.text());
    await addSceneFromFile(obj, { switchTo: true });
    statusEl.textContent = `Imported scene: ${obj.name || file.name}`;
  } catch (err) {
    statusEl.textContent = `Import failed: ${err.message}`;
  }
}

const DEMO_EXAMPLE_ID = "demo";

/** Switch to the bundled demo scene, re-adding it if it was deleted. */
async function openDemoScene() {
  const id = `example-${DEMO_EXAMPLE_ID}`;
  try {
    if (!scenesData) throw new Error("scenes are still loading");
    if (scenesData.list.some((s) => s.id === id)) {
      await switchScene(id);
      return;
    }
    const res = await fetch(EXAMPLES_URL, { cache: "no-store" });
    const ex = res.ok ? (await res.json())?.scenes?.find((s) => s?.id === DEMO_EXAMPLE_ID) : null;
    if (!ex) throw new Error("the demo scene is not part of this build");
    await addSceneFromFile(ex, { switchTo: true, id });
  } catch (err) {
    statusEl.textContent = `Cannot open the demo scene: ${err.message}`;
  }
}

/** Load bundled example scenes (once per browser) and backdrop defaults. */
async function loadExamples() {
  let data = null;
  try {
    const res = await fetch(EXAMPLES_URL, { cache: "no-store" });
    if (res.ok) data = await res.json();
  } catch {}
  const examples = Array.isArray(data?.scenes) ? data.scenes : [];
  const defaults = {};
  for (const ex of examples) {
    const preset = ex?.background?.preset;
    const guides = ex?.state?.perspective?.guides;
    if (ex?.backdropDefault && preset && guides) defaults[preset] = guides;
  }
  persp?.setBundledBackdropGuides(defaults);
  let seeded = [];
  try {
    seeded = JSON.parse(localStorage.getItem(EXAMPLES_SEEDED_KEY) || "[]");
  } catch {}
  if (!Array.isArray(seeded)) seeded = [];
  for (const ex of examples) {
    if (!ex?.id || seeded.includes(ex.id)) continue;
    // Bundled demo characters exist only where the examples library is
    // offered (the static web editor); elsewhere wait rather than seed a
    // scene whose sprites cannot load.
    if (Array.isArray(ex.state?.sprites) && ex.state.sprites.some((s) => !charactersById.has(s?.characterId))) continue;
    try {
      await addSceneFromFile(ex, { switchTo: false, id: `example-${ex.id}` });
      seeded.push(ex.id);
    } catch (err) {
      console.warn("cannot add example scene:", err);
    }
  }
  try {
    localStorage.setItem(EXAMPLES_SEEDED_KEY, JSON.stringify(seeded));
  } catch {}
}

/** In: scene, stage and inspector elements from the editor scope.
 * Out: no return value; initializes the editor's perspective controller.
 * Why: the tool needs the active scene without owning editor boot or persistence. */
function initPerspectiveTool() {
  persp = initPerspective({
    scene,
    stage,
    stageCanvas,
    statusEl,
    footerAnchor: guidesSelect.closest("label"),
    panelAnchor: scaleRange.closest("section"),
    renderScale: scaleControl.render,
    getActiveSprite,
    pinSprite,
    updateEditOverlays,
    charactersById,
    playSound,
    backdropPresets: backdropPresetNames,
  });
}

/** Boot the scene manager: seed the first scene (migrating the legacy saved
 *  stage + background), then load the current scene. */
async function initScenes() {
  let stored = readScenes();
  if (!stored || !stored.list.length) {
    let legacyStage = null;
    let legacyBg = null;
    try {
      legacyStage = JSON.parse(localStorage.getItem("spineViewer.stage") || "null");
    } catch {}
    try {
      legacyBg = JSON.parse(localStorage.getItem("spineViewer.bg") || "null");
    } catch {}
    const id = `scene-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const hasLegacy = legacyStage && Array.isArray(legacyStage.sprites) && legacyStage.sprites.length;
    const bg = { mode: legacyBg?.mode || "transparent", color: legacyBg?.color || "#000000" };
    // Do not place the bundled demo asset automatically. The user will author
    // a separate demo scene; an editor with no personal library starts empty.
    const first = LIBRARY.characters[0]?.id;
    const state = hasLegacy
      ? { ...legacyStage, bg }
      : {
          ...emptySceneState(),
          active: first ?? null,
          sprites: first ? [{ characterId: first, variant: "normal", loop: true, speed: 1 }] : [],
          zOrder: first ? [first] : [],
          bg,
        };
    scenesData = { current: id, list: [{ id, name: "Scene 1", state }] };
    currentSceneId = id;
    writeScenes(scenesData);
    // Migrate the legacy background blob (stored under the "current" key)
    // into the bg DB under the new scene id.
    try {
      const legacyBlob = await scene.loadBgImageBlob("current");
      if (legacyBlob) await scene.saveBgImage(legacyBlob, id);
    } catch (err) {
      console.warn("cannot migrate background blob:", err);
    }
  } else {
    scenesData = stored;
    currentSceneId =
      stored.current && stored.list.some((s) => s.id === stored.current)
        ? stored.current
        : stored.list[0].id;
  }

  scene.onPersist = () => saveCurrentSceneState();

  const rec = scenesData.list.find((s) => s.id === currentSceneId) ?? scenesData.list[0];
  currentSceneId = rec.id;
  await loadSceneStateInto(rec.state, rec.id);
  rebuildScenesPanel();
}

/* ------------------------------------------------------------------ *
 * Aspect-ratio guides overlay
 * ------------------------------------------------------------------ */

const GUIDES_KEY = "spineViewer.guides";

function restoreGuides() {
  try {
    const v = localStorage.getItem(GUIDES_KEY);
    if (v && [...guidesSelect.options].some((o) => o.value === v)) guidesSelect.value = v;
  } catch {}
  applyGuides();
}

function applyGuides() {
  try {
    localStorage.setItem(GUIDES_KEY, guidesSelect.value);
  } catch {}
  updateGuidesOverlay();
}

function updateGuidesOverlay() {
  const [rw, rh] = (guidesSelect.value || "off").split("/").map(Number);
  if (!rw || !rh) {
    guidesOverlay.classList.add("hidden");
    return;
  }
  const w = stage.clientWidth || 1;
  const h = stage.clientHeight || 1;
  const gw = Math.min(w, (h * rw) / rh);
  const gh = (gw * rh) / rw;
  guidesOverlay.style.width = `${gw}px`;
  guidesOverlay.style.height = `${gh}px`;
  guidesOverlay.classList.remove("hidden");
}

function cycleGuides() {
  const options = [...guidesSelect.options].map((o) => o.value);
  const idx = options.indexOf(guidesSelect.value);
  guidesSelect.value = options[(idx + 1) % options.length];
  applyGuides();
}

/* ------------------------------------------------------------------ *
 * Export (POST /api/export + open-folder step)
 * ------------------------------------------------------------------ */

let lastExportName = null;

const blobToBase64 = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ""));
    r.onerror = () => reject(r.error || new Error("cannot read blob"));
    r.readAsDataURL(blob);
  });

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
  const rec = getCurrentSceneRec();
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
    stopBubblePlacement();
    // Preview is a viewing mode: dragging/removing sprites via the edit
    // overlays must not be possible in it, so leave edit mode on the way in
    // (also clears any in-progress drag/resize and the overlays).
    if (editMode) setEditMode(false);
  }
  document.body.classList.toggle("preview", !!on);
  previewBtn.textContent = on ? "Exit preview" : "Preview";
  previewBtn.classList.toggle("active", !!on);
  previewHint.classList.toggle("hidden", !on);
  if (on) {
    closePicker();
    layersPanel.classList.add("hidden");
    scenesPanel.classList.add("hidden");
  } else {
    updateEditOverlays();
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
    updateGuidesOverlay();
    updateEditOverlays();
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
 * Edit mode (drag / resize / remove overlays)
 * ------------------------------------------------------------------ */

let editMode = false;
let dragState = null; // { sprite, sx, sy, startX, startY }
let resizeState = null; // { sprite, startDist, startFw, startFh }

function canvasSize() {
  return {
    w: stageCanvas.clientWidth || 1,
    h: stageCanvas.clientHeight || 1,
  };
}

/** In: sprite with a rendered model and mutable layout configuration.
 * Out: no return value; stores position and unscaled bounds as canvas fractions.
 * Why: drag/resize must keep the rendered footprint without consuming the scale multiplier. */
function pinSprite(sprite) {
  const { w, h } = canvasSize();
  const r = sprite.model.modelRect(w, h);
  if (!r) return;
  const cfg = sprite.model.layoutConfig;
  // cfg.x is the CAMERA centre fraction. A mirrored sprite renders at
  // (canvas − camera centre), so the stored fraction is the reflection.
  const cx = (r.left + r.right) / (2 * w);
  cfg.x = sprite.model.mirror ? 1 - cx : cx;
  cfg.y = (r.top + r.bottom) / (2 * h);
  const scale = cfg.scale || 1;
  cfg.fw = (r.right - r.left) / (w * scale);
  cfg.fh = (r.bottom - r.top) / (h * scale);
}

function ensureEditOverlay(sprite) {
  if (sprite.overlay) return sprite.overlay;
  const ov = document.createElement("div");
  ov.className = "edit-overlay";
  ov.dataset.spriteId = sprite.id;

  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "edit-remove";
  remove.title = "Remove sprite";
  remove.textContent = "×";
  remove.addEventListener("pointerdown", (ev) => ev.stopPropagation());
  remove.addEventListener("click", (ev) => {
    ev.stopPropagation();
    scene.removeSprite(sprite.id);
  });

  const handle = document.createElement("div");
  handle.className = "edit-resize";
  handle.title = "Drag to resize";
  handle.addEventListener("pointerdown", (ev) => {
    ev.stopPropagation();
    ev.preventDefault();
    const { w, h } = canvasSize();
    const r = sprite.model.modelRect(w, h);
    if (!r) return;
    const cx = (r.left + r.right) / 2;
    const cy = (r.top + r.bottom) / 2;
    const dist = Math.hypot(ev.clientX - cx, ev.clientY - cy) || 1;
    pinSprite(sprite); // freeze position + size before resizing
    const cfg = sprite.model.layoutConfig;
    resizeState = { sprite, startDist: dist, startFw: cfg.fw, startFh: cfg.fh };
    if (persp?.isAutoFor(sprite)) {
      // Auto-sized: the handle edits the character scale (0.1–2). Measure
      // from the starting centre so the growing box doesn't feed back.
      const box = stageCanvas.getBoundingClientRect();
      Object.assign(resizeState, { auto: true, cx: box.left + cx, cy: box.top + cy, startCharScale: sprite.charScale ?? 1 });
      resizeState.startDist = Math.hypot(ev.clientX - resizeState.cx, ev.clientY - resizeState.cy) || 1;
    }
  });

  ov.appendChild(remove);
  ov.appendChild(handle);
  stage.appendChild(ov);
  sprite.overlay = ov;
  return ov;
}

/** In: current stage geometry, selection and perspective warnings from editor state.
 * Out: no return value; updates stage overlays.
 * Why: only the selected sprite gets edit affordances, but invalid perspective still needs feedback. */
function updateEditOverlays() {
  const { w, h } = canvasSize();
  const preview = document.body.classList.contains("preview");
  for (const sprite of scene.sprites.values()) {
    const selected = editMode && sprite.id === scene.activeSpriteId;
    if (preview || (!selected && !sprite.perspInvalid)) {
      sprite.overlay?.remove();
      sprite.overlay = null;
      continue;
    }
    const r = sprite.model.modelRect(w, h);
    const ov = ensureEditOverlay(sprite);
    ov.classList.toggle("warning-only", !selected);
    if (!r) {
      ov.style.display = "none";
      continue;
    }
    ov.style.display = "block";
    ov.style.left = `${r.left}px`;
    ov.style.top = `${r.top}px`;
    ov.style.width = `${r.right - r.left}px`;
    ov.style.height = `${r.bottom - r.top}px`;
    persp?.decorateOverlay(sprite, ov);
  }
}

function setEditMode(on) {
  editMode = on;
  editToggleBtn.textContent = on ? "Done" : "Edit";
  editToggleBtn.classList.toggle("active", on);
  if (on) {
    updateEditOverlays();
  } else {
    dragState = null;
    resizeState = null;
    updateEditOverlays();
  }
}

/** In: resize factor for the active sprite.
 * Out: no return value; updates saved stage dimensions or character scale.
 * Why: keyboard resizing must keep the sprite centered and obey perspective when active. */
function scaleActiveSprite(factor) {
  const sprite = getActiveSprite();
  if (!sprite) return;
  if (persp?.isAutoFor(sprite)) {
    persp.scaleBy(sprite, factor);
    return;
  }
  pinSprite(sprite);
  const cfg = sprite.model.layoutConfig;
  const scale = cfg.scale || 1;
  cfg.fw = Math.min(5 / scale, Math.max(0.05 / scale, (cfg.fw ?? 0.2 / scale) * factor));
  cfg.fh = Math.min(5 / scale, Math.max(0.05 / scale, (cfg.fh ?? 0.2 / scale) * factor));
  scene.stageRenderer.resize();
  updateEditOverlays();
  scene.persistStage();
}

/** In: normalized scale from the transform control.
 * Out: no return value; updates and persists the active sprite's sizing.
 * Why: scale edits affect either manual sizing or the perspective height, never both. */
function setSpriteScale(scale) {
  const sprite = getActiveSprite();
  if (!sprite) return;
  if (persp?.isAutoFor(sprite)) {
    persp.setCharScale(sprite, scale);
    return;
  }
  sprite.model.layoutConfig.scale = scale;
  scaleControl.render(scale);
  scene.stageRenderer.resize();
  updateEditOverlays();
  scene.persistStage();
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
  addCharBtn.addEventListener("click", () => openPicker("add"));
  characterBtn.addEventListener("click", () => openPicker("change"));
  pickerClose.addEventListener("click", closePicker);
  picker.addEventListener("click", (ev) => {
    if (ev.target === picker) closePicker();
  });
  pickerSearch.addEventListener("input", applyPickerView);
  pickerGrids.addEventListener("scroll", schedulePickerPreviews, { passive: true });
  let thumbnailSize = pickerZoom.value;
  try {
    const stored = localStorage.getItem(PICKER_ZOOM_KEY);
    if (/^\d+$/.test(stored)) thumbnailSize = stored;
  } catch {}
  setPickerThumbnailSize(thumbnailSize);
  pickerZoom.addEventListener("input", () => {
    setPickerThumbnailSize(pickerZoom.value);
    try {
      localStorage.setItem(PICKER_ZOOM_KEY, pickerZoom.value);
    } catch {}
  });

  // Library bar: choose/paste/reset the library folder.
  pickerFolderBtn.addEventListener("click", chooseLibraryFolder);
  pickerPathBtn.addEventListener("click", () => {
    if (pickerFolderRow.classList.contains("hidden")) showPathEntry();
    else pickerFolderRow.classList.add("hidden");
  });
  const applyTypedPath = () => {
    const dir = pickerFolderInput.value.trim();
    if (!dir) setFolderStatus("Enter the folder's path (or press Default).", { error: true });
    else switchLibrary(dir);
  };
  pickerFolderApply.addEventListener("click", applyTypedPath);
  pickerFolderReset.addEventListener("click", () => browserMode ? switchBrowserLibrary(() => null) : switchLibrary("", { allowEmpty: true }));
  pickerFolderInput.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") {
      ev.preventDefault();
      applyTypedPath();
    }
  });
  pickerLibraryWarn.addEventListener("click", () => pickerWarnings.classList.toggle("hidden"));
  renderLibraryBar();
  initFolderDrop();
  // Scroll long folder strips / breadcrumb paths horizontally with the wheel.
  for (const strip of [pickerTabs, pickerBreadcrumbs, pickerSubtabs]) {
    strip.addEventListener(
      "wheel",
      (ev) => {
        if (ev.deltaY && strip.scrollWidth > strip.clientWidth) {
          strip.scrollLeft += ev.deltaY;
          ev.preventDefault();
        }
      },
      { passive: false }
    );
  }
  // Listen on window (not document) so synthetic keydown dispatches on
  // window also reach the handler (real input bubbles to both).
  window.addEventListener("keydown", onKeyDown);

  editToggleBtn.addEventListener("click", () => setEditMode(!editMode));

  // Clicking a sprite selects it; holding on the sprite plays its click
  // animation. In edit mode, clicking/dragging moves the sprite instead.
  // The stage is one shared canvas, so find the sprite whose model bounds
  // contain the point (topmost wins).
  stageCanvas.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0) return; // left button / primary touch only
    const rect = stageCanvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    const sprite = scene.spriteAtPoint(x, y);
    if (!sprite) return;
    scene.activateSprite(sprite.id);

    if (editMode) {
      // Drag the sprite. Pin it first so it keeps its size (and gains an
      // explicit position) rather than shrinking when sprites are added.
      pinSprite(sprite);
      const cfg = sprite.model.layoutConfig;
      dragState = { sprite, sx: ev.clientX, sy: ev.clientY, startX: cfg.x, startY: cfg.y };
      // Auto-sized sprites are dragged by their feet (size follows depth).
      if (persp?.isAutoFor(sprite)) dragState.foot = persp.footOf(sprite);
      return;
    }

    scene.pressSprite(sprite);
  });

  window.addEventListener("pointermove", (ev) => {
    if (dragState) {
      // The first actual move lifts the sprite to the top of the draw order
      // (unless the perspective stacks sprites by depth instead).
      if (!dragState.front) {
        dragState.front = true;
        if (!persp?.isDepthOrdering()) scene.stageRenderer.bringToFront(dragState.sprite.model);
      }
      const { w, h } = canvasSize();
      if (dragState.foot && persp?.isAutoFor(dragState.sprite)) {
        persp.placeFeet(dragState.sprite, dragState.foot.x + ev.clientX - dragState.sx, dragState.foot.y + ev.clientY - dragState.sy);
        updateEditOverlays();
        return;
      }
      // A mirrored sprite renders at (canvas - camera centre), so its camera
      // must move opposite the mouse for the sprite to follow the pointer.
      const dirX = dragState.sprite.model.mirror ? -1 : 1;
      dragState.sprite.groundAnchor = null;
      const dx = ((ev.clientX - dragState.sx) / w) * dirX;
      const dy = (ev.clientY - dragState.sy) / h;
      dragState.sprite.model.layoutConfig.x = dragState.startX + dx;
      dragState.sprite.model.layoutConfig.y = dragState.startY + dy;
      scene.stageRenderer.resize();
      persp?.applyDepthOrder();
      updateEditOverlays();
    } else if (resizeState?.auto) {
      const dist = Math.hypot(ev.clientX - resizeState.cx, ev.clientY - resizeState.cy) || 1;
      persp.setCharScale(resizeState.sprite, resizeState.startCharScale * (dist / resizeState.startDist), { persist: false });
      updateEditOverlays();
    } else if (resizeState) {
      const { w, h } = canvasSize();
      const r = resizeState.sprite.model.modelRect(w, h);
      if (r) {
        const cx = (r.left + r.right) / 2;
        const cy = (r.top + r.bottom) / 2;
        const dist = Math.hypot(ev.clientX - cx, ev.clientY - cy) || 1;
        const ratio = Math.min(5, Math.max(0.1, dist / resizeState.startDist));
        resizeState.sprite.model.layoutConfig.fw = resizeState.startFw * ratio;
        resizeState.sprite.model.layoutConfig.fh = resizeState.startFh * ratio;
        scene.stageRenderer.resize();
        persp?.applyDepthOrder();
        updateEditOverlays();
      }
    }
  });

  const endDrag = () => {
    if (dragState || resizeState) {
      dragState = null;
      resizeState = null;
      scene.persistStage();
      // Refresh the inspector after either manual or perspective resizing.
      syncControlsToActive();
      updateEditOverlays();
    }
  };
  window.addEventListener("pointerup", endDrag);
  window.addEventListener("pointercancel", endDrag);
  window.addEventListener("blur", endDrag);
  window.addEventListener("pointerup", () => scene.releaseSprite());
  window.addEventListener("pointercancel", () => scene.releaseSprite());
  window.addEventListener("blur", () => scene.releaseSprite());

  variantSelect.addEventListener("change", () => {
    const sprite = getActiveSprite();
    if (!sprite) return;
    sprite.variant = variantSelect.value;
    scene.loadSprite(sprite);
    scene.persistStage();
  });

  animationSelect.addEventListener("change", () => {
    const sprite = getActiveSprite();
    if (!sprite) return;
    sprite.model.setAnimation(animationSelect.value, loopCheck.checked);
    updatePlayPauseLabel();
    scene.persistStage();
  });

  clickSelect.addEventListener("change", () => {
    const sprite = getActiveSprite();
    if (sprite) {
      sprite.clickAnimation = clickSelect.value;
      scene.persistStage();
    }
  });

  playPauseBtn.addEventListener("click", () => {
    const sprite = getActiveSprite();
    if (!sprite || !sprite.model.currentAnimation) return;
    sprite.model.togglePause();
    updatePlayPauseLabel();
    scene.persistStage();
  });

  restartBtn.addEventListener("click", () => {
    const sprite = getActiveSprite();
    if (!sprite) return;
    sprite.model.restart();
    updatePlayPauseLabel();
  });

  loopCheck.addEventListener("change", () => {
    const sprite = getActiveSprite();
    if (sprite) {
      sprite.model.setLoop(loopCheck.checked);
      scene.persistStage();
    }
  });

  speedSelect.addEventListener("change", () => {
    const sprite = getActiveSprite();
    if (sprite) {
      sprite.model.setSpeed(Number(speedSelect.value));
      scene.persistStage();
    }
  });

  opacityRange.addEventListener("input", () => {
    const sprite = getActiveSprite();
    if (!sprite) return;
    sprite.opacity = Number(opacityRange.value) / 100;
    opacityValue.textContent = `${Math.round(sprite.opacity * 100)}%`;
    scene.applySpriteColor(sprite);
    scene.persistStage();
  });

  scaleControl.listen(setSpriteScale);

  tintColor.addEventListener("input", () => {
    const sprite = getActiveSprite();
    if (!sprite) return;
    sprite.tint = tintColor.value;
    scene.applySpriteColor(sprite);
    scene.persistStage();
  });

  brightnessRange.addEventListener("input", () => {
    const sprite = getActiveSprite();
    if (!sprite) return;
    sprite.brightness = Number(brightnessRange.value) / 100;
    brightnessValue.textContent = `${brightnessRange.value}%`;
    scene.applySpriteColor(sprite);
    scene.persistStage();
  });

  // Per-channel RGB balance sliders.
  const wireChannel = (range, valueEl, channel) => {
    range.addEventListener("input", () => {
      const sprite = getActiveSprite();
      if (!sprite) return;
      sprite.rgb = sprite.rgb || { r: 1, g: 1, b: 1 };
      sprite.rgb[channel] = Number(range.value) / 100;
      valueEl.textContent = `${range.value}%`;
      scene.applySpriteColor(sprite);
      scene.persistStage();
    });
  };
  wireChannel(colorRRange, colorRValue, "r");
  wireChannel(colorGRange, colorGValue, "g");
  wireChannel(colorBRange, colorBValue, "b");

  mirrorCheck.addEventListener("change", () => {
    const sprite = getActiveSprite();
    if (!sprite) return;
    sprite.model.setMirror(mirrorCheck.checked);
    sprite.groundAnchor = null;
    persp?.applyAll({ only: sprite, persist: false });
    updateEditOverlays();
    scene.persistStage();
  });

  resetBtn.addEventListener("click", () => {
    if (loadingScene) return;
    scene.resetStage();
    saveCurrentSceneState({ keepMissing: false });
  });
  resetEditsBtn.addEventListener("click", () => scene.resetEdits());

  // Scene controls.
  scenesBtn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    rebuildScenesPanel();
    scenesPanel.classList.toggle("hidden");
  });
  scenesNewBtn.addEventListener("click", () => {
    createNewScene();
    scenesPanel.classList.add("hidden");
  });
  $("scenes-export").addEventListener("click", () => {
    exportSceneFile();
    scenesPanel.classList.add("hidden");
  });
  const sceneFileInput = $("scenes-import-file");
  $("scenes-import").addEventListener("click", () => sceneFileInput.click());
  sceneFileInput.addEventListener("change", () => {
    const file = sceneFileInput.files && sceneFileInput.files[0];
    sceneFileInput.value = "";
    scenesPanel.classList.add("hidden");
    if (file) importSceneFile(file);
  });

  // Layer controls.
  layerSelect.addEventListener("change", () => {
    const sprite = getActiveSprite();
    if (!sprite) return;
    scene.setSpriteLayer(sprite.id, layerSelect.value);
  });
  layersBtn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    rebuildLayersPanel();
    layersPanel.classList.toggle("hidden");
  });
  layersAddBtn.addEventListener("click", () => {
    const name = layersNewName.value.trim();
    if (!name) return;
    scene.addLayer(name);
    layersNewName.value = "";
  });
  layersNewName.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter") layersAddBtn.click();
  });

  // Settings panel toggle (persisted).
  panelToggle.addEventListener("click", () => setPanelCollapsed(true));
  panelOpen.addEventListener("click", () => setPanelCollapsed(false));

  // Audio controls.
  audioAddBtn.addEventListener("click", () => audioUploadInput.click());
  audioUploadInput.addEventListener("change", () => {
    const file = audioUploadInput.files && audioUploadInput.files[0];
    audioUploadInput.value = ""; // allow re-selecting the same file
    const sprite = getActiveSprite();
    if (!file || !sprite) return;
    uploadCustomAudio(sprite, file);
  });
  document.addEventListener("click", (ev) => {
    if (!layersPanel.classList.contains("hidden") && !layersPanel.contains(ev.target)) {
      layersPanel.classList.add("hidden");
    }
    if (!scenesPanel.classList.contains("hidden") && !scenesPanel.contains(ev.target)) {
      scenesPanel.classList.add("hidden");
    }
  });
  audioCatWrap.addEventListener("click", (ev) => {
    const act = ev.target.closest("[data-act]");
    if (!act) return;
    const sprite = getActiveSprite();
    if (!sprite || !sprite.audioEntry || !sprite.audioEntry.categories.size) return;
    if (act.dataset.act === "all") sprite.audioCategories = new Set(sprite.audioEntry.categories.keys());
    else sprite.audioCategories = new Set();
    rebuildAudioPanel();
    scene.persistStage();
  });
  initBubbleControls();
  audioMute.addEventListener("change", () => {
    const sprite = getActiveSprite();
    if (!sprite) return;
    sprite.muted = audioMute.checked;
    if (sprite.muted && sprite.audio) {
      try {
        sprite.audio.pause();
      } catch {}
      sprite.audio = null;
    }
    scene.persistStage();
  });
  audioVolumeRange.addEventListener("input", () => {
    scene.audioVolume = Number(audioVolumeRange.value) / 100;
    scene.persistStage();
  });

  // Guides + preview.
  guidesSelect.addEventListener("change", applyGuides);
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
    persp?.onStageResize();
    updateGuidesOverlay();
    updateEditOverlays();
    fitPickerStrips();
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
 *  Stage keys (delete / arrows / zoom) act on the active sprite.
 *  Guards: while the modal picker is open only Esc/F act; while in preview
 *  only Esc/F act; keys are ignored while typing in a field. */
function onKeyDown(ev) {
  if (ev.key === "Escape") {
    if (document.body.classList.contains("preview")) {
      setPreview(false);
      return;
    }
    closePicker();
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
    setEditMode(!editMode);
    return;
  }
  if (ev.key === "a" || ev.key === "A") {
    ev.preventDefault();
    openPicker("add");
    return;
  }
  if (ev.key === "g" || ev.key === "G") {
    ev.preventDefault();
    cycleGuides();
    return;
  }
  if ((ev.key === "h" || ev.key === "H") && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
    ev.preventDefault();
    toggleAllUiParts();
    return;
  }
  const sprite = getActiveSprite();
  if (ev.key === "Delete" || ev.key === "Backspace") {
    ev.preventDefault();
    if (sprite) scene.removeSprite(sprite.id);
    return;
  }
  if (!sprite) return;
  if (ev.key.startsWith("Arrow")) {
    ev.preventDefault();
    pinSprite(sprite);
    const cfg = sprite.model.layoutConfig;
    const { w, h } = canvasSize();
    const step = ev.shiftKey ? 10 : 1;
    const dx = ev.key === "ArrowLeft" ? -step : ev.key === "ArrowRight" ? step : 0;
    const dy = ev.key === "ArrowUp" ? -step : ev.key === "ArrowDown" ? step : 0;
    if (persp?.isAutoFor(sprite)) {
      const foot = persp.footOf(sprite);
      if (foot) {
        persp.placeFeet(sprite, foot.x + dx, foot.y + dy);
        updateEditOverlays();
        scene.persistStage();
        return;
      }
    }
    const dirX = sprite.model.mirror ? -1 : 1;
    sprite.groundAnchor = null;
    cfg.x = (cfg.x ?? 0.5) + (dx / w) * dirX;
    cfg.y = (cfg.y ?? 0.5) + dy / h;
    scene.stageRenderer.resize();
    persp?.applyDepthOrder();
    updateEditOverlays();
    scene.persistStage();
    return;
  }
  if (ev.key === "+" || ev.key === "=") {
    ev.preventDefault();
    scaleActiveSprite(1.1);
    return;
  }
  if (ev.key === "-" || ev.key === "_") {
    ev.preventDefault();
    scaleActiveSprite(1 / 1.1);
  }
}

/* ------------------------------------------------------------------ *
 * Boot
 * ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ *
 * Anime backdrops, sound toggles and the credits dialog
 * ------------------------------------------------------------------ */

/** Option values in the background select look like "anime:<file name>". */
const ANIME_BACKDROP_PREFIX = "anime:";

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

buildPicker();
populateSpeedSelect();
wireEvents();
initSound();
wireSoundControls();
wireCredits();
initTheme(); initDisclaimer();
restoreGuides();
restorePanelState();
initPerspectiveTool();
initScenes().then(async () => {
  await loadExamples();
  requestAnimationFrame(() => {
    scene.stageRenderer.resize();
    updateEditOverlays();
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
  thumbnailer,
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
    create: (name) => createNewScene(name),
    switch: (id) => switchScene(id),
    rename: (id, name) => renameScene(id, name),
    remove: (id) => deleteScene(id),
    fileObject: () => sceneFileObject(),
    addFromFile: (obj, opts) => addSceneFromFile(obj, opts),
  },
  get perspective() {
    return persp?.debug;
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
      applyGuides();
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
