/**
 * action-field-controls.js: native control builders shared by the action editor files.
 * PLACEHOLDER: not designed (default unstyled elements).
 *
 * INDEX
 *   actionButton   button with a viewer action selector
 *   actionSelect   exact-name select, including unavailable saved names
 *   labelField     wrap a control in a native label
 *   numberField    number input that rejects invalid edits
 */

/** In: label, dataset key. Out: native button that does not submit forms.
 *  Why: the editor may be embedded in a host form. */
export function actionButton(label, key) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.dataset[key] = "";
  return button;
}

/** In: dataset key, allowed names, current selections, optional multiple and empty label.
 *  Out: native select including any saved names absent from the loaded model.
 *  Why: changing a different field must never erase an unmatched Spine name. */
export function actionSelect(key, names, selected, { multiple = false, emptyLabel } = {}) {
  const select = document.createElement("select");
  select.dataset[key] = "";
  select.multiple = multiple;
  if (emptyLabel !== undefined) select.add(new Option(emptyLabel, "", false, !selected.length));
  const values = new Set(selected);
  for (const name of new Set([...selected, ...names])) {
    select.add(new Option(name, name, false, values.has(name)));
  }
  return select;
}

/** In: label text and existing control. Out: native wrapping label.
 *  Why: controls stay labelled without IDs that collide across mounts. */
export function labelField(text, control) {
  const label = document.createElement("label");
  label.append(`${text} `, control);
  return label;
}

/** In: dataset key, current value, HTML minimum, max, integer flag and commit callback.
 *  Out: number input; invalid edits restore the last accepted value.
 *  Why: companion v2 requires positive finite speed, integer repeat and line numbers. */
export function numberField(key, current, min, max, integer, commit) {
  const input = document.createElement("input");
  input.dataset[key] = "";
  input.type = "number";
  input.min = min;
  input.max = String(max);
  input.step = integer ? "1" : "any";
  input.value = String(current);
  input.addEventListener("change", () => {
    const value = input.valueAsNumber;
    if (!Number.isFinite(value) || value <= 0 || value > max || (integer && !Number.isInteger(value))) {
      input.value = String(current);
    } else if (value !== current) {
      current = value;
      commit(value);
    }
  });
  return input;
}
