/**
 * named-scenes.js: store, switch and manage the editor's named scenes.
 *
 * INDEX
 *   createNamedScenes      build the scene-record functions around the shared editor state
 *   readScenes             read the saved scene list from localStorage
 *   writeScenes            save the scene list and the current scene id
 *   getCurrentSceneRec     the record of the scene being edited
 *   emptySceneState        snapshot of an empty stage with default guides
 *   saveCurrentSceneState  copy the controller's stage into the current record
 *   loadSceneStateInto     apply a saved snapshot to the controller and refresh the editor
 *   switchScene            save the current scene, then load another one
 *   createNewScene         add an empty scene and switch to it
 *   renameScene            rename one scene
 *   deleteScene            remove one scene and its background blob
 *   rebuildScenesPanel     redraw the scene list with its actions
 *   initScenes             seed or restore the scene list at boot and load the current scene
 *
 * NOTES
 *   Each scene stores a full state snapshot (sprites, layers, audio volume,
 *   background mode/colour, guides) in localStorage under "spineViewer.scenes";
 *   the background image/video blob lives in IndexedDB keyed by the scene id.
 *   The current scene is auto-saved on every change via scene.onPersist.
 *   scenesData, currentSceneId and loadingScene are owned by main.js and reached
 *   through deps.shared, because other editor concerns read or set them too.
 */
import { newScenePerspective } from "../../guides/guide-settings.js";
import { renderSceneList } from "./scene-list.js";

const SCENES_KEY = "spineViewer.scenes";

/** In: none.
 * Out: the saved { current, list } object, or null when missing or unreadable.
 * Why: a corrupt or absent entry must fall back to seeding a first scene. */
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

/** In: none.
 * Out: a fresh scene snapshot (no sprites, one layer, transparent background).
 * Why: new scenes and first-run seeding start from the same empty stage. */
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

/** In: deps { scene, charactersById, shared, getLibrary, getPerspective,
 *   onSceneLoaded, elements: { status, list, panel } } (see scenes.js).
 * Out: the scene-record functions listed in this file's INDEX.
 * Why: lets the scene records live outside main.js while main.js keeps
 *   ownership of the state that other editor concerns share. */
export function createNamedScenes(deps) {
  const { scene, charactersById, shared, getLibrary, getPerspective, onSceneLoaded, elements } = deps;

  /** In: data, the scene list object ({ list }).
   * Out: no return value; writes localStorage (failures are only logged).
   * Why: currentSceneId is the single source of truth; data.current is
   *   derived at write time so it can never go stale. */
  function writeScenes(data) {
    try {
      localStorage.setItem(SCENES_KEY, JSON.stringify({ current: shared.currentSceneId, list: data.list }));
    } catch (err) {
      console.warn("cannot save scenes:", err);
    }
  }

  /** In: none.
   * Out: the current scene record, or null before the scenes are loaded.
   * Why: saving, exporting and library switches all act on the current scene. */
  function getCurrentSceneRec() {
    return shared.scenesData ? shared.scenesData.list.find((s) => s.id === shared.currentSceneId) : null;
  }

  /** In: keepMissing, whether to keep sprites whose library items are unavailable.
   * Out: no return value; updates the current record and saves the list.
   * Why: copies the controller state into the current scene; skipped while a
   *   scene is loading so a half-applied stage is never saved. */
  function saveCurrentSceneState({ keepMissing = true } = {}) {
    if (!shared.scenesData || shared.loadingScene) return;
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
    writeScenes(shared.scenesData);
  }

  /** In: state, a scene snapshot; sceneId, the scene it belongs to.
   * Out: promise resolved once the stage and editor controls show the scene.
   * Why: replaces the controller with a saved scene; loadingScene blocks
   *   auto-saves while the stage is half applied. */
  async function loadSceneStateInto(state, sceneId) {
    shared.loadingScene = true;
    scene.bgDbKey = sceneId;
    try {
      await scene.applyState(state, { bgBlobKey: sceneId });
      getPerspective()?.onSceneLoaded();
    } finally {
      shared.loadingScene = false;
    }
    saveCurrentSceneState();
    onSceneLoaded();
  }

  /** In: sceneId of an existing scene.
   * Out: promise of true when that scene is (now) current, false otherwise.
   * Why: the current scene must be saved before the stage is replaced. */
  async function switchScene(sceneId) {
    const rec = shared.scenesData.list.find((s) => s.id === sceneId);
    if (!rec || shared.loadingScene) return false;
    if (sceneId === shared.currentSceneId) return true;
    saveCurrentSceneState();
    shared.currentSceneId = sceneId;
    writeScenes(shared.scenesData);
    await loadSceneStateInto(rec.state, sceneId);
    rebuildScenesPanel();
    elements.status.textContent = `Scene: ${rec.name}`;
    return true;
  }

  /** In: name (optional; defaults to "Scene N").
   * Out: promise of the new scene id.
   * Why: a new scene starts EMPTY (zero sprites, default layer, transparent
   *   background) and becomes current immediately, clearing the stage. */
  async function createNewScene(name = null) {
    const id = `scene-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const label = String(name || "").trim() || `Scene ${shared.scenesData.list.length + 1}`;
    const state = emptySceneState();
    shared.scenesData.list.push({ id, name: label, state });
    writeScenes(shared.scenesData);
    await switchScene(id);
    rebuildScenesPanel();
    elements.status.textContent = `New empty scene: ${label}`;
    return id;
  }

  /** In: id of a scene; name, the new name (blank names are ignored).
   * Out: no return value; saves the list and redraws it.
   * Why: rename keeps the scene's id, so its background blob stays attached. */
  function renameScene(id, name) {
    const rec = shared.scenesData.list.find((s) => s.id === id);
    if (!rec) return;
    name = String(name || "").trim();
    if (!name) return;
    rec.name = name;
    writeScenes(shared.scenesData);
    rebuildScenesPanel();
  }

  /** In: id of a scene.
   * Out: promise resolved once the scene is gone and the list is redrawn.
   * Why: the last scene is never deleted; deleting the current scene loads
   *   the first remaining one. Side effects: deletes the scene's background blob. */
  async function deleteScene(id) {
    if (shared.scenesData.list.length <= 1) {
      elements.status.textContent = "Cannot delete the last scene";
      return;
    }
    shared.scenesData.list = shared.scenesData.list.filter((s) => s.id !== id);
    try {
      await scene.deleteBgImage(id);
    } catch (err) {
      console.warn("cannot delete scene image:", err);
    }
    if (shared.currentSceneId === id) {
      shared.currentSceneId = shared.scenesData.list[0].id;
      writeScenes(shared.scenesData);
      await loadSceneStateInto(shared.scenesData.list[0].state, shared.currentSceneId);
    } else {
      writeScenes(shared.scenesData);
    }
    rebuildScenesPanel();
  }

  /** In: none (reads the scene records and the scene panel elements).
   * Out: no return value; refreshes the list of named scenes.
   * Why: switching a scene should still close the editor's scene popover. */
  function rebuildScenesPanel() {
    renderSceneList(elements.list, shared.scenesData.list, shared.currentSceneId, {
      loadScene(id) {
        switchScene(id);
        elements.panel.classList.add("hidden");
      },
      renameScene,
      deleteScene,
    });
  }

  /** In: none.
   * Out: promise resolved once the current scene is loaded and listed.
   * Why: boots the scene manager: seeds the first scene (migrating the legacy
   *   saved stage + background) or restores the saved list, then loads it. */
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
      const first = getLibrary().characters[0]?.id;
      const state = hasLegacy
        ? { ...legacyStage, bg }
        : {
            ...emptySceneState(),
            active: first ?? null,
            sprites: first ? [{ characterId: first, variant: "normal", loop: true, speed: 1 }] : [],
            zOrder: first ? [first] : [],
            bg,
          };
      shared.scenesData = { current: id, list: [{ id, name: "Scene 1", state }] };
      shared.currentSceneId = id;
      writeScenes(shared.scenesData);
      // Migrate the legacy background blob (stored under the "current" key)
      // into the bg DB under the new scene id.
      try {
        const legacyBlob = await scene.loadBgImageBlob("current");
        if (legacyBlob) await scene.saveBgImage(legacyBlob, id);
      } catch (err) {
        console.warn("cannot migrate background blob:", err);
      }
    } else {
      shared.scenesData = stored;
      shared.currentSceneId =
        stored.current && stored.list.some((s) => s.id === stored.current)
          ? stored.current
          : stored.list[0].id;
    }

    scene.onPersist = () => saveCurrentSceneState();

    const rec = shared.scenesData.list.find((s) => s.id === shared.currentSceneId) ?? shared.scenesData.list[0];
    shared.currentSceneId = rec.id;
    await loadSceneStateInto(rec.state, rec.id);
    rebuildScenesPanel();
  }

  return {
    writeScenes,
    getCurrentSceneRec,
    saveCurrentSceneState,
    switchScene,
    createNewScene,
    renameScene,
    deleteScene,
    rebuildScenesPanel,
    initScenes,
  };
}
