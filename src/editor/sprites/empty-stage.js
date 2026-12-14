/**
 * empty-stage.js: the card shown on an empty stage, saying what to do next
 * for the current library state.
 *
 * INDEX
 *   createEmptyStage    build this part from the sprites context
 *   updateStageEmpty    show or hide the card; rebuild it when the library kind changed
 *   rebuildStageEmpty   force a rebuild (the library changed)
 */
import { BUNDLED_CHARACTERS } from "../../library/bundled-library.js";

/** In: ctx (sprites context: scene, browserMode, getLibrary, getCharacters,
 *   getFolderNeedsPermission, getLibraryRestoreError, picker, scenes, elements.stageEmpty).
 * Out: { updateStageEmpty, rebuildStageEmpty }
 * Why: a new or broken library needs a different first step than an empty scene. */
export function createEmptyStage(ctx) {
  const { scene, browserMode, getLibrary, getCharacters, getFolderNeedsPermission, getLibraryRestoreError, picker, scenes } = ctx;
  const { stageEmpty } = ctx.elements;

  /** In: none (reads the sprites, preview state and library state).
   * Out: no return value; toggles the card and rebuilds it when needed.
   * Why: the card only depends on whether the library has items, so it is built
   *   once per kind (rebuildStageEmpty forces it after a library switch). */
  function updateStageEmpty() {
    const empty = scene.sprites.size === 0 && !document.body.classList.contains("preview");
    stageEmpty.classList.toggle("hidden", !empty);
    const CHARACTERS = getCharacters();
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
    const folderNeedsPermission = getFolderNeedsPermission();
    const libraryRestoreError = getLibraryRestoreError();
    const LIBRARY = getLibrary();
    if (folderNeedsPermission) {
      card.innerHTML = `<h2>Welcome back</h2><p>Your browser needs your OK to read <strong></strong> again.</p>`;
      card.querySelector("strong").textContent = folderNeedsPermission.name;
      picker.reconnectActions(actions);
    } else if (libraryRestoreError) {
      card.innerHTML = `<h2>Library not found</h2><p></p>`;
      card.querySelector("p").textContent = `${libraryRestoreError} Choose it again to continue.`;
      button("Choose library folder…", true, picker.chooseLibraryFolder);
    } else if (LIBRARY.characters.length) {
      card.innerHTML = `<h2>Your stage is empty</h2><p>Add characters, images or videos from your library to start building a wallpaper.</p>`;
      button("＋ Add character", true, () => picker.openPicker("add"));
    } else {
      card.innerHTML = `<h2>Welcome to Spinal Board</h2><p>Start by choosing the folder that holds your Spine characters or media.</p>`;
      button("Choose library folder…", true, picker.chooseLibraryFolder);
      if (browserMode && BUNDLED_CHARACTERS.length) {
        button("Open demo scene", false, scenes.openDemoScene);
        button("Browse demo assets", false, () => picker.openPicker("add"));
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

  /** In: none.
   * Out: no return value; forgets the built card and updates it.
   * Why: the picker sub-module calls this after the library changed. */
  function rebuildStageEmpty() {
    delete stageEmpty.dataset.libraryHasItems;
    updateStageEmpty();
  }

  return { updateStageEmpty, rebuildStageEmpty };
}
