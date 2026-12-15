/**
 * asset-configurer-target.js: resolve the source asset behind a scene sprite.
 *
 * INDEX
 *   createConfigurerTarget       create a resolver for the editor session
 *     resolveConfigurerTarget    read the current character, variant and animation
 *     applyPngEdits / clearPngEdits   publish PNG edits or reset them after baking to file
 */

/** In: the owning SceneController.
 * Out: resolveConfigurerTarget(spriteId).
 * Why: the preview gets only asset data; writes can only target the captured sprite. */
export function createConfigurerTarget(scene) {
  const { sprites, charactersById } = scene;
  const assetKeys = new WeakMap();
  let nextAssetKey = 0;

  /** In: a scene sprite ID.
   * Out: { character, options } for the shared configurer, or null.
   * Why: layers can target an unselected sprite; newly mounted libraries can
   *   have the same IDs/paths but must not inherit another source's drafts. */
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
        onFileSaved: () => clearPngEdits(sprite, character),
      },
    };
  }

  /** In: captured sprite, source catalogue entry and validated edit list.
   * Out: promise of true only when the same target accepted the edit.
   * Why: never write to a new asset or the active sibling in the scene. */
  async function applyPngEdits(sprite, character, edits) {
    if (sprites.get(sprite.id) !== sprite || charactersById.get(sprite.characterId) !== character) return false;
    if (!(await scene.setSpriteImageEdits(sprite.id, edits))) return false;
    scene.persistStage();
    return true;
  }

  /** In: captured sprite and source entry. Out: promise resolving after edits are cleared.
   * Why: once PNG edits are baked into the source file, replaying them again would double-apply. */
  async function clearPngEdits(sprite, character) {
    if (sprites.get(sprite.id) !== sprite || charactersById.get(sprite.characterId) !== character) return;
    if (await scene.setSpriteImageEdits(sprite.id, { v: 1, ops: [] })) scene.persistStage();
  }

  return resolveConfigurerTarget;
}
