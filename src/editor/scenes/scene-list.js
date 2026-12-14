/**
 * scene-list.js: render the editor's named-scene controls.
 * INDEX
 *   renderSceneList   replace the scene rows and wire their actions
 */
import { requestName } from "../name-entry.js";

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
    rename.addEventListener("click", () => requestName(rename, "Scene name", rec.name, (name) => renameScene(rec.id, name)));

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
