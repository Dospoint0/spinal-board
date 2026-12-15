/** name-filter.js: placeholder search input and matching rule for filtering asset-name lists. */

/** In: dataset key for the test hook, onInput(). Out: { label, input } of a native search field.
 * Why: the Spine Parts list and the bone select need the same native filter control.
 * Side effects: calls onInput on every edit, including the search field's clear button. */
export function createNameFilter(marker, onInput) {
  // PLACEHOLDER: not designed (native search field and label wording).
  const label = document.createElement("label");
  const input = Object.assign(document.createElement("input"), { type: "search" });
  input.dataset[marker] = "";
  input.addEventListener("input", onInput);
  label.append("Filter ", input);
  return { label, input };
}

/** In: asset name and filter text. Out: true when the name contains the text, ignoring case.
 * Why: slot and bone filters must match the same way; an empty filter matches everything. */
export function matchesFilter(name, text) {
  return name.toLowerCase().includes(text.toLowerCase());
}
