/** spine-part-controls.js: native slot visibility controls for a Spine companion draft. */

/** In: onToggle(slot, hidden). Out: { element, show(slots, hiddenNames) }.
 * Why: asset slot defaults are authored here, not as layer rows or per-scene flags. */
export function createSpinePartControls({ onToggle }) {
  // PLACEHOLDER: not designed (native list and checkboxes).
  const element = document.createElement("ul");
  element.dataset.viewerSpineParts = "";
  let fields = new Map();

  /** In: loaded slot names and hidden default names. Out: refreshes fields and their states.
   * Why: reusing fields preserves focus on a checkbox while its draft is applied to the preview. */
  function show(slots, hidden) {
    const names = [...fields.keys()];
    if (names.length !== slots.length || names.some((name, i) => name !== slots[i])) {
      fields = new Map(slots.map((name) => [name, partField(name, onToggle)]));
      element.replaceChildren(...[...fields.values()].map(({ row }) => row));
    }
    const hiddenNames = new Set(hidden);
    for (const [name, { checkbox }] of fields) checkbox.checked = !hiddenNames.has(name);
  }

  return { element, show };
}

/** In: slot name and onToggle. Out: a labeled visibility field and its list row.
 * Why: expose the raw asset name and its actual default visibility. */
function partField(name, onToggle) {
  const row = document.createElement("li");
  const label = document.createElement("label");
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.dataset.viewerSpinePart = name;
  checkbox.addEventListener("change", () => onToggle(name, !checkbox.checked));
  label.append(checkbox, name);
  row.append(label);
  return { row, checkbox };
}
