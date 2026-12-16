/**
 * colour-draft.js: Spine preview tint draft; an embedded host may keep it on its sprite.
 *
 * INDEX
 *   createColourDraft   create the tint input and retain drafts for this mount
 *     prepare           bind the next preview's draft (seeded by a host) and return its starting tint
 *     apply             retain and render the changed tint on the preview sprite
 *     commit            hand a finished tint change to the host; restore the last kept one if rejected
 *     clear             unbind the current draft without deleting it
 *   hostColour          validate a host's "#rrggbb" seed
 */
const DEFAULT_COLOUR = "#ffffff";

/** In: isolated preview scene.
 * Out: { element, prepare, clear } for the Spine tint control.
 * Why: the draft survives close/reopen; only an embedded host's onColour can reach a scene. */
export function createColourDraft({ scene }) {
  let active = null;
  let onColour = null;
  let kept = DEFAULT_COLOUR;

  // PLACEHOLDER: not designed (native colour input).
  const element = document.createElement("label");
  const input = document.createElement("input");
  input.type = "color";
  input.dataset.viewerColour = "";
  element.append("Tint ", input);
  input.addEventListener("input", apply);
  // Commit on `change` (picker closed / value settled), not every `input`, so the scene is not flooded.
  input.addEventListener("change", () => void commit());

  /** In: the active variant's shared draft record and optional host { colour, onColour }.
   * Out: tint string, ready for the runtime's first draw.
   * Why: tint is draft data, not a preview transform; a host's per-sprite tint wins over the retained draft. */
  function prepare(draft, host = {}) {
    active = draft;
    onColour = host.onColour ?? null;
    if (onColour || host.colour !== undefined) {
      const seed = hostColour(host.colour);
      if (seed && seed !== DEFAULT_COLOUR) draft.colour = seed;
      else delete draft.colour;
    }
    input.value = draft.colour ?? DEFAULT_COLOUR;
    kept = input.value;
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

  /** In: none; reads the settled input value. Out: promise; calls the host's onColour(hex).
   * Why: a tint the owning sprite refuses must not stay in the preview or the draft. */
  async function commit() {
    const draft = active;
    const host = onColour;
    const value = input.value;
    if (!draft || !host || value === kept) return;
    let accepted = false;
    try {
      accepted = await host(value);
    } catch {
      // A failing host callback counts as a rejection.
    }
    if (active !== draft) return;
    if (accepted) kept = value;
    else if (input.value === value) {
      input.value = kept;
      apply();
    }
  }

  /** In: none.
   * Out: none; unbinds the active preview and resets the inactive control.
   * Why: the view can unload without throwing away its remembered tint. */
  function clear() {
    active = null;
    onColour = null;
    input.value = DEFAULT_COLOUR;
  }

  return { element, prepare, clear };
}

/** In: host colour value. Out: lower-case "#rrggbb", or null when absent or malformed.
 * Why: the native colour input only accepts this form; anything else means untinted. */
function hostColour(value) {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null;
}
