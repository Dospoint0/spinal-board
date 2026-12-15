/** asset-drafts.js: mount-lifetime draft identity for embedded or standalone sources. */

/** In: none. Out: getDraft(character, variant, optional host key) -> shared draft record.
 * Why: tint and companion edits must survive unloading without being shared with another asset. */
export function createAssetDrafts() {
  const named = new Map();
  const objects = new WeakMap();

  /** In: source catalogue entry, variant ID and optional host-supplied identity.
   * Out: the same record whenever the same asset variant is opened in this mount.
   * Why: a standalone scan can supply a short-lived object key rather than trusting file names. */
  function getDraft(character, variant, key = character.id) {
    const drafts = key !== null && (typeof key === "object" || typeof key === "function") ? objects : named;
    if (!drafts.has(key)) drafts.set(key, new Map());
    const variants = drafts.get(key);
    if (!variants.has(variant)) variants.set(variant, {});
    return variants.get(variant);
  }

  return getDraft;
}
