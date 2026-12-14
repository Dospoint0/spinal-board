/**
 * name-entry.js: ask the user for a new name in a small in-page form, used
 * instead of window.prompt (Electron's renderer does not implement it).
 * Callers: scenes/scene-list.js (scene rename), layers/layers.js (layer rename).
 */

/** In: trigger button (its title labels the dialog and the apply button),
 *   fieldLabel (accessible name of the text field, from the caller), current
 *   name, and commit(newName).
 * Out: no return value; opens a temporary modal form that is removed when closed.
 *   commit gets the trimmed name only when it is non-blank and changed.
 * Why: Electron's renderer does not implement window.prompt. */
export function requestName(trigger, fieldLabel, name, commit) {
  // PLACEHOLDER: not designed.
  const dialog = document.createElement("dialog");
  dialog.setAttribute("aria-label", trigger.title);
  const form = document.createElement("form");
  const field = document.createElement("input");
  field.type = "text";
  field.setAttribute("aria-label", fieldLabel);
  field.value = name;
  const apply = document.createElement("button");
  apply.type = "submit";
  apply.textContent = trigger.title;
  form.append(field, apply);
  dialog.append(form);
  dialog.addEventListener("close", () => dialog.remove(), { once: true });
  dialog.addEventListener("keydown", (ev) => ev.stopPropagation());
  form.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const value = field.value.trim();
    dialog.close();
    if (value && value !== name) commit(value);
  });
  trigger.after(dialog);
  dialog.showModal();
  field.select();
}
