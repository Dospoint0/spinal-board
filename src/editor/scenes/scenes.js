/**
 * scenes.js: entry of the editor's scenes sub-module; builds it from main.js's dependencies.
 *
 * INDEX
 *   createScenes   compose named scenes and scene files; return the functions main.js calls
 *   wireControls   connect the scene panel's buttons and file input (inside createScenes)
 */
import { createNamedScenes } from "./named-scenes.js";
import { createSceneFiles } from "./scene-files.js";

/** In: deps {
 *     scene: SceneController; charactersById: its live id -> character Map;
 *     shared: accessor object with get/set scenesData, currentSceneId, loadingScene (owned by main.js);
 *     getLibrary(), getPerspective(): current library and perspective tool (may be null);
 *     backdrops: { prefix, presetNames() }; blobToDataUrl(blob): Promise<string>;
 *     onSceneLoaded(): refresh inspector/layer controls after a scene is applied;
 *     elements: { status, list, panel, toggleBtn, newBtn, exportBtn, importBtn, importInput } }
 * Out: { getCurrentSceneRec, saveCurrentSceneState, switchScene, createNewScene,
 *   renameScene, deleteScene, sceneFileObject, addSceneFromFile, openDemoScene,
 *   initScenes, loadExamples, wireControls }
 * Why: everything comes in explicitly, so this sub-module never imports main.js. */
export function createScenes(deps) {
  const named = createNamedScenes(deps);
  const files = createSceneFiles(deps, named);
  const { elements } = deps;

  /** In: none (uses deps.elements).
   * Out: no return value; adds the scene panel's event listeners.
   * Why: called from main.js's wireEvents at the same point as before, so
   *   listener order is unchanged. */
  function wireControls() {
    elements.toggleBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      named.rebuildScenesPanel();
      elements.panel.classList.toggle("hidden");
    });
    elements.newBtn.addEventListener("click", () => {
      named.createNewScene();
      elements.panel.classList.add("hidden");
    });
    elements.exportBtn.addEventListener("click", () => {
      files.exportSceneFile();
      elements.panel.classList.add("hidden");
    });
    const sceneFileInput = elements.importInput;
    elements.importBtn.addEventListener("click", () => sceneFileInput.click());
    sceneFileInput.addEventListener("change", () => {
      const file = sceneFileInput.files && sceneFileInput.files[0];
      sceneFileInput.value = "";
      elements.panel.classList.add("hidden");
      if (file) files.importSceneFile(file);
    });
  }

  return {
    getCurrentSceneRec: named.getCurrentSceneRec,
    saveCurrentSceneState: named.saveCurrentSceneState,
    switchScene: named.switchScene,
    createNewScene: named.createNewScene,
    renameScene: named.renameScene,
    deleteScene: named.deleteScene,
    initScenes: named.initScenes,
    sceneFileObject: files.sceneFileObject,
    addSceneFromFile: files.addSceneFromFile,
    openDemoScene: files.openDemoScene,
    loadExamples: files.loadExamples,
    wireControls,
  };
}
