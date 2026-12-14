/**
 * colour-draft.js: temporary Spine preview tint (no scene or file writes).
 *
 * INDEX
 *   createColourDraft   create the tint input and retain drafts for this mount
 *     prepare           bind the next preview's draft and return its starting tint
 *     apply             retain and render the changed tint on the preview sprite
 *     clear             unbind the current draft without deleting it
 */
const DEFAULT_COLOUR = "#ffffff";

/** In: isolated preview scene.
 * Out: { element, prepare, clear } for the Spine tint control.
 * Why: the draft survives close/reopen but cannot reach the owning scene or source files. */
export function createColourDraft({ scene }) {
  const defaults = new Map();
  const named = new Map();
  const byObject = new WeakMap();
  let active = null;

  // PLACEHOLDER: not designed (native colour input).
  const element = document.createElement("label");
  const input = document.createElement("input");
  input.type = "color";
  input.dataset.viewerColour = "";
  element.append("Tint ", input);
  input.addEventListener("input", apply);

  /** In: character entry, resolved variant ID, and optional host draft key for that asset/variant.
   * Out: tint string, ready for the runtime's first draw.
   * Why: by default the library ID and exact variant identify a draft; standalone opens can use an ephemeral object key. */
  function prepare(character, variant, draftKey) {
    const objectKey = draftKey != null && (typeof draftKey === "object" || typeof draftKey === "function");
    const drafts = draftKey == null ? defaults : objectKey ? byObject : named;
    const key = draftKey ?? JSON.stringify([character.id, variant]);
    active = { drafts, key };
    input.value = drafts.get(key) ?? DEFAULT_COLOUR;
    return input.value;
  }

  /** In: none; reads the native colour input and the active preview sprite.
   * Out: none; applies the tint and keeps only non-default drafts.
   * Why: exercising the preview renderer proves the draft is more than a saved control value. */
  function apply() {
    const sprite = scene.getActiveSprite();
    if (!active || sprite?.kind !== "spine") return;
    const { drafts, key } = active;
    if (input.value === DEFAULT_COLOUR) drafts.delete(key);
    else drafts.set(key, input.value);
    sprite.tint = input.value;
    scene.applySpriteColor(sprite);
  }

  /** In: none.
   * Out: none; unbinds the active preview and resets the inactive control.
   * Why: the view can unload without throwing away its remembered tint. */
  function clear() {
    active = null;
    input.value = DEFAULT_COLOUR;
  }

  return { element, prepare, clear };
}
