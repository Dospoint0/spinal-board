/**
 * scene-files.js: export and import scene files, and seed the bundled example scenes.
 *
 * INDEX
 *   createSceneFiles  build the scene-file functions around the named scenes
 *   sceneFileObject   the current scene as a portable scene-file object
 *   exportSceneFile   download the current scene as a .spinal-scene.json file
 *   addSceneFromFile  validate a scene-file object and add it as a new scene
 *   importSceneFile   read a user-chosen file and add it as a scene
 *   openDemoScene     switch to the bundled demo scene, re-adding it if deleted
 *   loadExamples      seed bundled example scenes once and set backdrop guide defaults
 *
 * NOTES
 *   A scene file is { format: "spinal-board-scene", version: 1, name, state,
 *   background }. `background` is { preset: "anime:<file>" } for a bundled
 *   backdrop, { file: { name, type, dataUrl } } for a user image/video, or
 *   null. Character ids refer to the library, so sprites only load when the
 *   same characters are available; guides and settings always travel.
 *
 *   Example scenes ship in assets/examples/examples.json ({ scenes: [scene
 *   file + { id, backdropDefault? }] }). Each is added to the scene list once
 *   per browser; an example with backdropDefault: true also provides the
 *   default perspective guides for its bundled backdrop.
 */
import { MAX_SPRITES } from "../../runtime/scene.js";
import { normaliseBackdropAdjust } from "../../runtime/backdrop-adjust.js";
import { normaliseSettings } from "../../guides/guide-settings.js";
import { validGuideSet } from "../../guides/guide-elements.js";

const SCENE_FILE_FORMAT = "spinal-board-scene";
const EXAMPLES_URL = "assets/examples/examples.json";
const EXAMPLES_SEEDED_KEY = "spinalBoard.examplesSeeded";
const DEMO_EXAMPLE_ID = "demo";

/** In: deps { scene, charactersById, shared, getPerspective, backdrops:
 *   { prefix, presetNames }, blobToDataUrl, elements: { status } } (see scenes.js);
 *   named, the functions returned by createNamedScenes.
 * Out: the scene-file functions listed in this file's INDEX.
 * Why: file transfer and example seeding build on the scene records but are a
 *   separate concern from storing and switching them. */
export function createSceneFiles(deps, named) {
  const { scene, charactersById, shared, getPerspective, backdrops, blobToDataUrl, elements } = deps;
  const { writeScenes, getCurrentSceneRec, saveCurrentSceneState, switchScene, rebuildScenesPanel } = named;

  /** In: none.
   * Out: promise of the current scene as a scene-file object, or null while loading.
   * Why: a portable scene must carry its guides and background, not rely on
   *   this browser's stored blobs or backdrop defaults. */
  async function sceneFileObject() {
    saveCurrentSceneState();
    const rec = getCurrentSceneRec();
    if (!rec || shared.loadingScene) return null;
    const state = structuredClone(rec.state);
    if (state.perspective && state.perspective.guides == null) {
      // A portable scene must not depend on this browser's backdrop defaults.
      state.perspective.guides = getPerspective()?.getEffectiveGuides() ?? null;
    }
    let background = null;
    if (scene.bgMode === "image" && scene.bgImageBlob) {
      const name = scene.bgImageBlob.name || "";
      if (name && backdrops.presetNames().includes(name)) {
        background = { preset: `${backdrops.prefix}${name}` };
      } else {
        background = { file: { name: name || "background", type: scene.bgImageBlob.type || "", dataUrl: await blobToDataUrl(scene.bgImageBlob) } };
      }
    }
    return { format: SCENE_FILE_FORMAT, version: 1, name: rec.name, background, state };
  }

  /** In: none.
   * Out: promise resolved once the download has been started.
   * Why: lets users move a scene between browsers or machines.
   * Side effects: clicks a temporary download link; updates the status line. */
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
    elements.status.textContent = `Scene file saved: ${link.download}`;
  }

  /** In: obj, a scene-file object; switchTo, whether to open it; id, a fixed id (examples).
   * Out: promise of the new scene id, or null when that id already exists.
   * Why: imported files are untrusted, so the shape, guides and background are
   *   validated before anything is stored.
   * Side effects / errors: throws Error with a user-facing message on invalid input. */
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
    if (shared.scenesData.list.some((s) => s.id === id)) return null;
    let blob = null;
    const bg = obj.background;
    if (bg?.preset != null) {
      const fileName = typeof bg.preset === "string" && bg.preset.startsWith(backdrops.prefix)
        ? bg.preset.slice(backdrops.prefix.length) : "";
      if (!backdrops.presetNames().includes(fileName)) throw new Error("Unknown bundled backdrop.");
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
    const adjust = normaliseBackdropAdjust(state.bg?.adjust);
    state.bg = { mode: blob ? "image" : mode, color, ...(adjust ? { adjust } : {}) };
    if (blob) await scene.saveBgImage(blob, id);
    const base = String(obj.name || "Imported scene").trim() || "Imported scene";
    let name = base;
    for (let n = 2; shared.scenesData.list.some((s) => s.name === name); n++) name = `${base} (${n})`;
    shared.scenesData.list.push({ id, name, state });
    writeScenes(shared.scenesData);
    if (switchTo) await switchScene(id);
    rebuildScenesPanel();
    return id;
  }

  /** In: file, a File chosen by the user.
   * Out: promise resolved once the scene is added or the failure is shown.
   * Why: import errors are reported on the status line instead of thrown. */
  async function importSceneFile(file) {
    try {
      const obj = JSON.parse(await file.text());
      await addSceneFromFile(obj, { switchTo: true });
      elements.status.textContent = `Imported scene: ${obj.name || file.name}`;
    } catch (err) {
      elements.status.textContent = `Import failed: ${err.message}`;
    }
  }

  /** In: none.
   * Out: promise resolved once the demo scene is current or the failure is shown.
   * Why: the empty-stage card offers the demo even after the user deleted it. */
  async function openDemoScene() {
    const id = `example-${DEMO_EXAMPLE_ID}`;
    try {
      if (!shared.scenesData) throw new Error("scenes are still loading");
      if (shared.scenesData.list.some((s) => s.id === id)) {
        await switchScene(id);
        return;
      }
      const res = await fetch(EXAMPLES_URL, { cache: "no-store" });
      const ex = res.ok ? (await res.json())?.scenes?.find((s) => s?.id === DEMO_EXAMPLE_ID) : null;
      if (!ex) throw new Error("the demo scene is not part of this build");
      await addSceneFromFile(ex, { switchTo: true, id });
    } catch (err) {
      elements.status.textContent = `Cannot open the demo scene: ${err.message}`;
    }
  }

  /** In: none.
   * Out: promise resolved once examples are seeded and backdrop defaults set.
   * Why: bundled examples are added once per browser (remembered in
   *   localStorage) and supply default guides for their bundled backdrops. */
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
    getPerspective()?.setBundledBackdropGuides(defaults);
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

  return { sceneFileObject, exportSceneFile, addSceneFromFile, importSceneFile, openDemoScene, loadExamples };
}
