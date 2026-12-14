/**
 * background-controls.js: the background menu, custom colour and image/video
 * file input, and the bundled backdrop presets offered in the menu.
 *
 * INDEX
 *   ANIME_BACKDROP_PREFIX       option value prefix of bundled backdrops ("anime:")
 *   createBackgroundControls    build this part from the scene-settings context
 *   backdropPresetNames         file names of the bundled backdrops in the menu
 *   backgroundSelectValue       menu value that matches the scene's background
 *   syncBackgroundControls      show the scene's background in the menu and colour input
 *   applyAnimeBackdrop          load a bundled backdrop as the image background
 *   wireBackgroundControls      connect the menu, colour and file inputs
 */

/** Option values in the background select look like "anime:<file name>". */
export const ANIME_BACKDROP_PREFIX = "anime:";

/** In: ctx (scene-settings context: scene, getCurrentSceneId, elements.backgroundSelect,
 *   backgroundColorInput, backgroundFile, statusEl).
 * Out: { backdropPresetNames, syncBackgroundControls, wireBackgroundControls }
 * Why: every background change goes through the SceneController; this part only
 *   turns menu choices into those calls and shows the result. */
export function createBackgroundControls(ctx) {
  const { scene, getCurrentSceneId } = ctx;
  const { backgroundSelect, backgroundColorInput, backgroundFile, statusEl } = ctx.elements;

  /** In: none (reads the background select's options).
   * Out: file names of the bundled backdrops offered in the background menu.
   * Why: scene files and guide defaults refer to bundled backdrops by file name. */
  function backdropPresetNames() {
    return [...backgroundSelect.options]
      .filter((o) => o.value.startsWith(ANIME_BACKDROP_PREFIX))
      .map((o) => o.value.slice(ANIME_BACKDROP_PREFIX.length));
  }

  /** In: none (reads scene.bgMode and the background blob's name).
   * Out: the menu value for the current background.
   * Why: a bundled backdrop is shown by name rather than as a generic "Image / Video…". */
  function backgroundSelectValue() {
    if (scene.bgMode === "image") {
      const name = scene.bgImageBlob?.name;
      const preset = name && [...backgroundSelect.options].find((o) => o.value === `anime:${name}`);
      if (preset) return preset.value;
    }
    return scene.bgMode;
  }

  /** In: none.
   * Out: no return value; sets the menu and colour input from the scene.
   * Why: main.js calls this first on the scene's bgChanged event. */
  function syncBackgroundControls() {
    backgroundSelect.value = backgroundSelectValue();
    backgroundColorInput.value = scene.bgColor;
  }

  /** In: fileName of a bundled backdrop.
   * Out: promise; no value. Applies it, or reports the failure and reverts the menu.
   * Why: goes through the normal image-background path, so it persists per scene
   *   and is included in exports; a scene switch or menu change meanwhile wins. */
  async function applyAnimeBackdrop(fileName) {
    const sceneId = getCurrentSceneId();
    statusEl.textContent = "Loading backdrop…";
    try {
      const res = await fetch(`assets/img/backgrounds/${fileName}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      if (sceneId !== getCurrentSceneId() || backgroundSelect.value !== `${ANIME_BACKDROP_PREFIX}${fileName}`) return;
      scene.applyBgImage(new File([blob], fileName, { type: blob.type || "image/jpeg" }));
      statusEl.textContent = "Backdrop applied";
    } catch (err) {
      console.warn("cannot load backdrop:", err);
      statusEl.textContent = "Could not load that backdrop";
      backgroundSelect.value = backgroundSelectValue();
    }
  }

  /** In: none (uses ctx.elements).
   * Out: no return value; wires the menu, colour input and file input.
   * Why: "Image / Video…" opens the file picker and reverts the menu until a file lands. */
  function wireBackgroundControls() {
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
  }

  return { backdropPresetNames, syncBackgroundControls, wireBackgroundControls };
}
