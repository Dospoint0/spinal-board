/**
 * scene-list.js: render the editor's named-scene controls.
 * INDEX
 *   renderSceneList   replace the scene rows and wire their actions
 *   requestSceneName  enter a scene name without a browser-native prompt
 */

/** In: trigger button, current name, and callback accepting a new name.
 * Out: no return value; opens a temporary form that is removed when closed.
 * Why: Electron's renderer does not implement window.prompt. */
function requestSceneName(trigger, name, commit) {
  // PLACEHOLDER: not designed.
  const dialog = document.createElement("dialog");
  dialog.setAttribute("aria-label", trigger.title);
  const form = document.createElement("form");
  const field = document.createElement("input");
  field.type = "text";
  field.setAttribute("aria-label", "Scene name");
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

/** In: list element, scene records, current scene id, and action callbacks.
 * Out: no return value; replaces the list's DOM.
 * Why: scene markup can change without taking ownership of saved scene state. */
export function renderSceneList(list, records, currentSceneId, { loadScene, renameScene, deleteScene }) {
  list.innerHTML = "";
  for (const rec of records) {
    const row = document.createElement("div");
    row.className = "scene-item" + (rec.id === currentSceneId ? " active" : "");

    const load = document.createElement("button");
    load.type = "button";
    load.className = "scene-load";
    load.textContent = rec.id === currentSceneId ? `${rec.name} (current)` : rec.name;
    load.title = "Switch to this scene";
    load.addEventListener("click", () => loadScene(rec.id));

    const rename = document.createElement("button");
    rename.type = "button";
    rename.className = "scene-rename";
    rename.textContent = "✎";
    rename.title = "Rename scene";
    rename.addEventListener("click", () => requestSceneName(rename, rec.name, (name) => renameScene(rec.id, name)));

    const del = document.createElement("button");
    del.type = "button";
    del.className = "scene-delete";
    del.textContent = "✕";
    del.title = "Delete scene";
    del.addEventListener("click", () => {
      if (window.confirm(`Delete scene "${rec.name}"?`)) deleteScene(rec.id);
    });

    row.appendChild(load);
    row.appendChild(rename);
    row.appendChild(del);
    list.appendChild(row);
  }
}
