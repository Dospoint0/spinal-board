/**
 * asset-configurer-target.js: resolve the source asset behind a scene sprite.
 *
 * INDEX
 *   createConfigurerTarget       create a resolver for the editor session
 *     resolveConfigurerTarget    read the current character, variant and animation
 */

/** In: the scene's public sprites and character maps.
 * Out: resolveConfigurerTarget(spriteId).
 * Why: the preview gets asset identity and playback context, not scene settings. */
export function createConfigurerTarget({ sprites, charactersById }) {
  const assetKeys = new WeakMap();
  let nextAssetKey = 0;

  /** In: a scene sprite ID.
   * Out: { character, options: { variantId, animation, draftKey } }, or null.
   * Why: layers can target an unselected sprite; newly mounted libraries can
   *   have the same IDs/paths but must not inherit another source's drafts. */
  function resolveConfigurerTarget(spriteId) {
    const sprite = sprites.get(spriteId);
    if (!sprite) return null;
    const character = charactersById.get(sprite.characterId);
    if (!character) return null;
    const variantId = sprite.variant;
    if (sprite.kind === "spine" && !Object.hasOwn(character.variants ?? {}, variantId)) return null;

    // Scene sprites share the catalogue entry until its source is replaced.
    if (!assetKeys.has(character)) assetKeys.set(character, ++nextAssetKey);
    return {
      character,
      options: {
        variantId,
        animation: sprite.model.currentAnimation,
        draftKey: JSON.stringify([assetKeys.get(character), variantId]),
      },
    };
  }

  return resolveConfigurerTarget;
}
