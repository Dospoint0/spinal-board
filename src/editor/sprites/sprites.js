/**
 * sprites.js: entry of the editor's sprites sub-module; which characters are on
 * the stage: add/remove from a picker card, change the active sprite's
 * character, select (test hook), the sprite counter, the empty-stage card and
 * the Add character, Character, Reset and Reset edits buttons.
 *
 * INDEX
 *   createSprites                compose the sprites controls; return what main.js calls
 *   isUnsupportedLive2d          legacy Cubism 2 entries are listed but never added
 *   changeActiveSpriteCharacter  swap the active sprite's character (inside createSprites)
 *   toggleSprite                 add or remove a character from the stage (inside createSprites)
 *   selectCharacter              ensure a character is on stage and active (inside createSprites)
 *   updateSpriteCounter          paint "Sprites n/max" and the empty-stage card (inside createSprites)
 *   wireControls                 connect the add, character and reset buttons (inside createSprites)
 */
import { MAX_SPRITES, defaultVariant } from "../../runtime/scene.js";
import { createEmptyStage } from "./empty-stage.js";

/** In: character entry (or undefined).
 * Out: true for a Live2D Cubism 2 entry.
 * Why: the licensed runtime can only render Cubism 3/4/5 (.model3.json). */
function isUnsupportedLive2d(character) {
  return !!character && character.kind === "live2d" && character.live2dVersion === 2;
}

/** In: deps {
 *     scene: SceneController; charactersById; browserMode;
 *     getLibrary(), getCharacters(), getFolderNeedsPermission(), getLibraryRestoreError(),
 *     getLoadingScene(): library and scene state owned by main.js;
 *     picker: the ../picker/ factory result; scenes: the ../scenes/ factory result;
 *     elements: { characterCount, stageEmpty, statusEl, addCharBtn, characterBtn, resetBtn, resetEditsBtn } }
 * Out: { changeActiveSpriteCharacter, toggleSprite, selectCharacter, updateSpriteCounter,
 *   updateStageEmpty, rebuildStageEmpty, wireControls }
 * Why: everything comes in explicitly, so this sub-module never imports main.js. */
export function createSprites(deps) {
  const { scene, charactersById, getLoadingScene, picker, scenes } = deps;
  const { characterCount, statusEl, addCharBtn, characterBtn, resetBtn, resetEditsBtn } = deps.elements;
  const { updateStageEmpty, rebuildStageEmpty } = createEmptyStage(deps);

  /** In: newId of the picked character.
   * Out: no return value; reloads the active sprite as the new character.
   * Why: layout and visuals (position, size, colour/opacity, mirror, layer) are kept;
   *   variant/animation/click/audio reset to the new character's defaults. A character
   *   already on stage is refused (one instance each); the picker stays in change mode. */
  function changeActiveSpriteCharacter(newId) {
    const sprite = scene.getActiveSprite();
    if (!sprite) return;
    if (newId === sprite.characterId) {
      picker.closePicker();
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
    picker.refreshPickerCells();
    picker.closePicker();
    statusEl.textContent = `Element changed to ${character.name}`;
  }

  /** In: id of a character (or custom asset).
   * Out: no return value; removes it from the stage if present, else adds it.
   * Why: picker cards in add mode toggle; the stage holds at most MAX_SPRITES. */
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

  /** In: id of a character.
   * Out: the active sprite's id, or null when it cannot be added.
   * Why: legacy/debug API (window.__spineViewer.selectCharacter). */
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
    picker.closePicker();
    return sprite ? sprite.id : null;
  }

  /** In: none.
   * Out: no return value; paints the counter and updates the empty-stage card.
   * Why: main.js calls this when a sprite is added or removed. */
  function updateSpriteCounter() {
    characterCount.textContent = `Sprites ${scene.sprites.size}/${MAX_SPRITES}`;
    updateStageEmpty();
  }

  /** In: none (uses deps.elements).
   * Out: no return value; wires Add character, Character, Reset and Reset edits.
   * Why: called first in main.js's wireEvents. "Add character" opens the picker in
   *   multi-select add/remove mode, the panel's Character control in single-select
   *   "change" mode; Reset is ignored while a scene is being applied. */
  function wireControls() {
    addCharBtn.addEventListener("click", () => picker.openPicker("add"));
    characterBtn.addEventListener("click", () => picker.openPicker("change"));
    resetBtn.addEventListener("click", () => {
      if (getLoadingScene()) return;
      scene.resetStage();
      scenes.saveCurrentSceneState({ keepMissing: false });
    });
    resetEditsBtn.addEventListener("click", () => scene.resetEdits());
  }

  return {
    changeActiveSpriteCharacter,
    toggleSprite,
    selectCharacter,
    updateSpriteCounter,
    updateStageEmpty,
    rebuildStageEmpty,
    wireControls,
  };
}
