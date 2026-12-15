/**
 * spine-part-controls.js: native slot visibility controls for a Spine companion draft.
 *
 * INDEX
 *   createSpinePartControls  mount the slot list and its name filter
 *     show                   refresh fields and their visibility states
 *     applyFilter            hide rows whose slot name does not match the filter
 *   partField                one labeled visibility checkbox row
 */
import { createNameFilter, matchesFilter } from "./name-filter.js";

/** In: onToggle(slot, hidden). Out: { element, show(slots, hiddenNames) }.
 * Why: asset slot defaults are authored here, not as layer rows or per-scene flags. */
export function createSpinePartControls({ onToggle }) {
  // PLACEHOLDER: not designed (native list, checkboxes and filter placement).
  const element = document.createElement("div");
  const filter = createNameFilter("viewerSpinePartsFilter", applyFilter);
  const list = document.createElement("ul");
  list.dataset.viewerSpineParts = "";
  element.append(filter.label, list);
  let fields = new Map();

  /** In: loaded slot names and hidden default names. Out: refreshes fields and their states.
   * Why: reusing fields preserves focus on a checkbox while its draft is applied to the preview;
   *   the filter input is never rebuilt, so its text survives refreshes. */
  function show(slots, hidden) {
    const names = [...fields.keys()];
    if (names.length !== slots.length || names.some((name, i) => name !== slots[i])) {
      fields = new Map(slots.map((name) => [name, partField(name, onToggle)]));
      list.replaceChildren(...[...fields.values()].map(({ row }) => row));
      applyFilter();
    }
    const hiddenNames = new Set(hidden);
    for (const [name, { checkbox }] of fields) checkbox.checked = !hiddenNames.has(name);
  }

  /** In: current filter text. Out: none; toggles row visibility only.
   * Why: filtering must never touch checkbox states, so visibility drafts stay as authored. */
  function applyFilter() {
    for (const [name, { row }] of fields) row.hidden = !matchesFilter(name, filter.input.value);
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
