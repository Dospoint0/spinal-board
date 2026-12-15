/**
 * status-strip.js: the bottom strip's read-outs (B-039, owner D1): selected
 * element, active layer, target aspect with this screen's resolution, and key
 * hints for the current mode. The sprite count is ../sprites/ (#character-count).
 *
 * INDEX
 *   createStatusStrip   factory; returns { update, wireControls }
 *     update            refresh every read-out from the editor state
 *     wireControls      refresh on clicks, key presses, guide changes and resizes
 *
 * NOTES
 *   PLACEHOLDER: not designed. All wording here (labels, separators, hints).
 */

/** In: deps { scene, charactersById, getActiveSprite(), isEditMode(), guidesSelect,
 *   elements { selected, layer, aspect, hints } }.
 * Out: { update, wireControls }.
 * Why: read-outs only display state owned elsewhere, so they live in one small place. */
export function createStatusStrip({ scene, charactersById, getActiveSprite, isEditMode, guidesSelect, elements }) {
  const { selected, layer, aspect, hints } = elements;

  /** In: none. Out: none; rewrites the read-out texts.
   * Why: cheap (a few text writes), so callers refresh after any relevant change. */
  function update() {
    const sprite = getActiveSprite();
    const name = sprite ? charactersById.get(sprite.characterId)?.name ?? sprite.characterId : null;
    const layerName = sprite ? scene.layers.find((l) => l.id === sprite.layer)?.name ?? "" : "";
    const dpr = window.devicePixelRatio || 1;
    const screenRes = `${Math.round(screen.width * dpr)}×${Math.round(screen.height * dpr)}`;
    const ratio = guidesSelect.value === "off" ? "—" : guidesSelect.value.replace("/", ":");
    setText(selected, name ? `Selected: ${name}` : "Selected: —");
    setText(layer, layerName ? `Layer: ${layerName}` : "");
    setText(aspect, `Aspect ${ratio} · Screen ${screenRes}`);
    setText(hints, isEditMode()
      ? "Drag move · corner resize · arrows nudge · Del remove · E exit"
      : "A add · E edit · G aspect · F preview · H panels");
  }

  /** In: element, text. Out: none. Why: skip DOM writes when nothing changed. */
  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }

  /** In: none. Out: none.
   * Why: edit mode, selection and guides change through many paths; a refresh after
   *   each click or key release keeps the strip right without hooks into each one. */
  function wireControls() {
    document.addEventListener("click", update);
    document.addEventListener("keyup", update);
    guidesSelect.addEventListener("change", update);
    window.addEventListener("resize", update);
  }

  return { update, wireControls };
}
