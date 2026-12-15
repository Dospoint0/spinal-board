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
  let active = null;

  // PLACEHOLDER: not designed (native colour input).
  const element = document.createElement("label");
  const input = document.createElement("input");
  input.type = "color";
  input.dataset.viewerColour = "";
  element.append("Tint ", input);
  input.addEventListener("input", apply);

  /** In: the active variant's shared draft record.
   * Out: tint string, ready for the runtime's first draw.
   * Why: tint is draft data, not part of preview transforms or the wallpaper scene. */
  function prepare(draft) {
    active = draft;
    input.value = draft.colour ?? DEFAULT_COLOUR;
    return input.value;
  }

  /** In: none; reads the native colour input and the active preview sprite.
   * Out: none; applies the tint and keeps only non-default drafts.
   * Why: exercising the preview renderer proves the draft is more than a saved control value. */
  function apply() {
    const sprite = scene.getActiveSprite();
    if (!active || sprite?.kind !== "spine") return;
    if (input.value === DEFAULT_COLOUR) delete active.colour;
    else active.colour = input.value;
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
