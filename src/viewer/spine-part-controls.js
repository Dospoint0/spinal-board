/**
 * spine-part-controls.js: native slot visibility controls for a Spine companion draft.
 *
 * INDEX
 *   createSpinePartControls  mount the slot list and its name filter
 *     show                   refresh fields and their visibility states
 *     setScope               limit the list to a set of slots (box / animation filters)
 *     mark                   mark and scroll to one picked slot
 *     applyFilter            hide rows outside the text filter or the scope
 *   partField                one labeled visibility checkbox row
 */
import { createNameFilter, matchesFilter } from "./name-filter.js";

/** In: onToggle(slot, hidden). Out: { element, show(slots, hiddenNames), setScope, mark }.
 * Why: asset slot defaults are authored here, not as layer rows or per-scene flags. */
export function createSpinePartControls({ onToggle }) {
  // PLACEHOLDER: not designed (native list, checkboxes and filter placement).
  const element = document.createElement("div");
  element.dataset.viewerSpinePartsBox = ""; // style.css: bounded, scrolling list (B-080)
  const filter = createNameFilter("viewerSpinePartsFilter", applyFilter);
  const list = document.createElement("ul");
  list.dataset.viewerSpineParts = "";
  element.append(filter.label, list);
  let fields = new Map();
  let scope = null;
  let marked = null;

  /** In: loaded slot names and hidden default names. Out: refreshes fields and their states.
   * Why: reusing fields preserves focus on a checkbox while its draft is applied to the preview;
   *   the filter input is never rebuilt, so its text survives refreshes. */
  function show(slots, hidden) {
    const names = [...fields.keys()];
    if (names.length !== slots.length || names.some((name, i) => name !== slots[i])) {
      fields = new Map(slots.map((name) => [name, partField(name, onToggle)]));
      list.replaceChildren(...[...fields.values()].map(({ row }) => row));
      applyFilter();
      mark(marked, { scroll: false });
    }
    const hiddenNames = new Set(hidden);
    for (const [name, { checkbox }] of fields) checkbox.checked = !hiddenNames.has(name);
  }

  /** In: Set of slot names to keep listed, or null for no limit. Out: none; refilters the rows.
   * Why: box and animation filters combine with the text filter without touching drafts. */
  function setScope(names) {
    scope = names;
    applyFilter();
  }

  /** In: slot name or null; { scroll } (default true). Out: none; sets aria-current on its row only.
   * Why: a part picked on the model must be found in a long list (B-047); unstyled by design. */
  function mark(name, { scroll = true } = {}) {
    marked = name;
    for (const [slot, { row }] of fields) {
      if (slot === name) row.setAttribute("aria-current", "true");
      else row.removeAttribute("aria-current");
    }
    if (scroll && name != null) fields.get(name)?.row.scrollIntoView({ block: "nearest" });
  }

  /** In: current filter text and scope. Out: none; toggles row visibility only.
   * Why: filtering must never touch checkbox states, so visibility drafts stay as authored. */
  function applyFilter() {
    for (const [name, { row }] of fields) {
      row.hidden = !matchesFilter(name, filter.input.value) || (scope != null && !scope.has(name));
    }
  }

  return { element, show, setScope, mark };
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
