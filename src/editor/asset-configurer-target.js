/**
 * asset-configurer-target.js: resolve the source asset behind a scene sprite and
 * keep the configurer's edits (PNG, Spine, tint, speech bubble) on that one sprite (B-052, B-056).
 *
 * INDEX
 *   createConfigurerTarget       create a resolver (and playback notifier) for the editor session
 *     resolveConfigurerTarget    read the current character, variant, animation, the sprite's edits,
 *                                the scene's voice-clip names (B-069 e) and the Playback hooks (B-085)
 *     isSameTarget               internal: whether a captured sprite still shows the captured asset
 *     applyPngEdits              publish PNG edits to the originating sprite
 *     applySpineEdits            publish a Spine companion edit to the originating sprite
 *     applyColour                set the originating sprite's tint
 *     applyBubble                set the originating sprite's speech-bubble content (B-056)
 *     clearFileEdits             drop the sprite's PNG / Spine edits once baked into the source file;
 *                                loaded sprites of that file switch to it (B-063)
 *     restoreFileEdits           undo of an in-place save: sprites switch back to the old file, the sprite gets its edits back
 *     savedStates                internal: per-sprite stack of pre-save states
 *
 * NOTES
 *   Owner decision 2026-12-15: configurer edits are kept per sprite in the scene by default;
 *   saving to the file or a ZIP stays optional. The draftKey stays per asset + variant, so
 *   the source-file save baseline is shared by every sprite of that asset; the sprite's
 *   own values (seeded through the callbacks) replace the retained draft on every open.
 *   B-085: the Playback menu hooks come from asset-configurer-playback.js.
 */
import { createConfigurerPlayback } from "./asset-configurer-playback.js";

const HEX_COLOUR = /^#[0-9a-f]{6}$/i;

/** In: the owning SceneController; onSpriteChanged(sprite) (optional; called after a tint,
 *   bubble or playback change, which the runtime does not announce).
 * Out: { resolveConfigurerTarget(spriteId), notifyPlaybackChanged(sprite) } (the latter: the
 *   inspector changed a sprite's playback settings; an open Playback menu re-reads them, B-085).
 * Why: the preview gets only asset data; writes can only target the captured sprite. */
export function createConfigurerTarget(scene, { onSpriteChanged = () => {} } = {}) {
  const { sprites, charactersById } = scene;
  const playback = createConfigurerPlayback(scene, { onSpriteChanged });
  const assetKeys = new WeakMap();
  const saveHistory = new WeakMap(); // sprite -> pre-save states, newest last (B-064)
  let nextAssetKey = 0;

  /** In: a scene sprite ID.
   * Out: { character, options } for the shared configurer, or null.
   * Why: layers can target an unselected sprite; newly mounted libraries can
   *   have the same IDs/paths but must not inherit another source's drafts.
   *   `voiceClips` lists the scene's uploaded voice clips (B-069 e) for action steps.
   *   `playback` (Spine/Live2D only, B-085) edits the sprite's own playback settings while it
   *   still shows the same asset variant. */
  function resolveConfigurerTarget(spriteId) {
    const sprite = sprites.get(spriteId);
    if (!sprite) return null;
    const character = charactersById.get(sprite.characterId);
    if (!character) return null;
    // Character swaps can leave the generic "normal" variant on URL-only media.
    // Its source has no selectable variants, regardless of the previous sprite kind.
    const variantId = character.variants ? sprite.variant : "main";
    if (character.variants && !Object.hasOwn(character.variants, variantId)) return null;

    // Scene sprites share the catalogue entry until its source is replaced.
    if (!assetKeys.has(character)) assetKeys.set(character, ++nextAssetKey);
    const imageEdits = scene.getSpriteImageEdits(spriteId);
    return {
      character,
      options: {
        variantId,
        animation: sprite.model.currentAnimation,
        draftKey: JSON.stringify([assetKeys.get(character), variantId]),
        ...(imageEdits && { imageEdits, onImageEdits: (edits) => applyPngEdits(sprite, character, edits) }),
        spineEdits: scene.getSpriteSpineEdits(spriteId) ?? null,
        onSpineEdits: (companion) => applySpineEdits(sprite, character, companion),
        colour: sprite.tint ?? null,
        onColour: (hex) => applyColour(sprite, character, hex),
        bubble: sprite.bubble ? structuredClone(sprite.bubble) : null,
        onBubble: (bubble) => applyBubble(sprite, character, bubble),
        // B-069 (e): the scene's uploaded voice clips, offered as an action step's Clip.
        // Guarded: scene.voiceClipNames is a runtime addition that may not exist yet.
        voiceClips: typeof scene.voiceClipNames === "function" ? scene.voiceClipNames() : [],
        onFileSaved: () => clearFileEdits(sprite, character),
        onFileUndone: () => restoreFileEdits(sprite, character),
        ...((sprite.kind === "spine" || sprite.kind === "live2d") && {
          playback: playback.hooksFor(sprite, () => isSameTarget(sprite, character) && sprite.variant === variantId),
        }),
      },
    };
  }

  /** In: captured sprite and source catalogue entry.
   * Out: true while the sprite is still on the stage and still shows that entry.
   * Why: never write to a new asset or to a sprite that replaced the captured one. */
  function isSameTarget(sprite, character) {
    return sprites.get(sprite.id) === sprite && charactersById.get(sprite.characterId) === character;
  }

  /** In: captured sprite, source catalogue entry and validated edit list.
   * Out: promise of true only when the same target accepted the edit.
   * Why: never write to a new asset or the active sibling in the scene. */
  async function applyPngEdits(sprite, character, edits) {
    if (!isSameTarget(sprite, character)) return false;
    if (!(await scene.setSpriteImageEdits(sprite.id, edits))) return false;
    scene.persistStage();
    return true;
  }

  /** In: captured sprite, source entry, companion (v2) or null to clear.
   * Out: promise of true only when the same target accepted the edit.
   * Why: Spine edits live on the originating sprite (B-052); the runtime validates,
   *   persists and announces the change (settingsApplied), so the stage updates at once. */
  async function applySpineEdits(sprite, character, companion) {
    if (!isSameTarget(sprite, character)) return false;
    return !!(await scene.setSpriteSpineEdits(sprite.id, companion));
  }

  /** In: captured sprite, source entry, "#rrggbb" colour.
   * Out: promise of true when the tint was set on the same target.
   * Why: same public path as the inspector's tint field (sprite.tint, applySpriteColor,
   *   persistStage); the inspector is refreshed through onSpriteChanged. */
  async function applyColour(sprite, character, hex) {
    if (!isSameTarget(sprite, character) || typeof hex !== "string" || !HEX_COLOUR.test(hex)) return false;
    sprite.tint = hex.toLowerCase();
    scene.applySpriteColor(sprite);
    scene.persistStage();
    onSpriteChanged(sprite);
    return true;
  }

  /** In: captured sprite, source entry, bubble settings from the configurer (or null to remove).
   * Out: promise of true when the same target took the settings.
   * Why: B-056: bubble content is edited in the configurer, but the on-stage placement stays
   *   the editor's (inspector "Position on stage"), so the sprite's current `place` is kept.
   *   Same public path as the old inspector section (setSpriteBubble persists the stage). */
  async function applyBubble(sprite, character, bubble) {
    if (!isSameTarget(sprite, character)) return false;
    scene.setSpriteBubble(sprite.id, bubble ? { ...bubble, place: sprite.bubble?.place ?? null } : null);
    onSpriteChanged(sprite);
    return true;
  }

  /** In: captured sprite and source entry. Out: promise resolving after edits are cleared.
   * Why: once PNG or Spine edits are baked into the source file, replaying them would
   *   double-apply (PNG) or shadow later file changes (Spine). Tint is not in the file and stays.
   *   B-063: loaded sprites of that file then draw from / act on the saved file. */
  async function clearFileEdits(sprite, character) {
    if (!isSameTarget(sprite, character)) return;
    const imageEdits = scene.getSpriteImageEdits(sprite.id);
    const spineEdits = scene.getSpriteSpineEdits(sprite.id);
    savedStates(sprite).push({ imageEdits, spineEdits, fileCompanion: sprite.model.companion ?? null });
    if (imageEdits?.ops.length && (await scene.setSpriteImageEdits(sprite.id, { v: 1, ops: [] }))) {
      scene.persistStage();
    }
    // B-063: every loaded sprite of this PNG re-reads the saved file and keeps its own edits.
    if (imageEdits) await scene.reloadFileImage(sprite.characterId);
    if (spineEdits) {
      // B-063: the file now holds these edits; loaded sprites of this variant switch to it.
      scene.replaceFileCompanion(sprite.characterId, sprite.variant, spineEdits);
      scene.setSpriteSpineEdits(sprite.id, null);
    }
  }

  /** In: captured sprite and source entry. Out: promise resolving after the pre-save state is back.
   * Why: B-064: undoing an in-place save restores the old file, so the sprite gets its edits back
   *   and loaded sprites act on the old companion (Spine) or draw from the old file (PNG) again. */
  async function restoreFileEdits(sprite, character) {
    const previous = savedStates(sprite).pop();
    if (!previous || !isSameTarget(sprite, character)) return;
    if (previous.spineEdits) {
      scene.replaceFileCompanion(sprite.characterId, sprite.variant, previous.fileCompanion);
      scene.setSpriteSpineEdits(sprite.id, previous.spineEdits);
    }
    // The restored file replaces the saved one under every loaded sprite before the edits return.
    if (previous.imageEdits) await scene.reloadFileImage(sprite.characterId);
    if (previous.imageEdits?.ops.length && (await scene.setSpriteImageEdits(sprite.id, previous.imageEdits))) {
      scene.persistStage();
    }
  }

  /** In: scene sprite. Out: its stack of pre-save states (created on first use).
   * Why: undo steps back one in-place save at a time, matching the save history. */
  function savedStates(sprite) {
    let stack = saveHistory.get(sprite);
    if (!stack) saveHistory.set(sprite, stack = []);
    return stack;
  }

  return { resolveConfigurerTarget, notifyPlaybackChanged: playback.notifyPlaybackChanged };
}
