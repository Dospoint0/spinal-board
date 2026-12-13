/**
 * folder-drop.js: drop a folder onto the editor window to use it as the library.
 *
 * INDEX
 *   initFolderDrop   show the drop overlay while dragging files and switch on drop
 */
import { droppedLibrary } from "../../library/browser-library.js";

/** In: ctx { browserMode, desktopBridge, elements.dropOverlay }, and parts
 *   (openPicker, switchBrowserLibrary, switchLibrary, setFolderStatus, showPathEntry).
 * Out: no return value; adds dragenter/dragleave/dragover/drop listeners on window.
 * Why: dropping a folder (or any file inside one) is the quickest way to pick a
 *   library. Only the desktop app can see the dropped path; the static editor
 *   reads the dropped files; the server editor in a browser asks for a path. */
export function initFolderDrop(ctx, parts) {
  const { browserMode, desktopBridge } = ctx;
  const { dropOverlay } = ctx.elements;
  const hasFiles = (ev) => [...(ev.dataTransfer?.types || [])].includes("Files");
  let depth = 0;
  window.addEventListener("dragenter", (ev) => {
    if (!hasFiles(ev)) return;
    depth++;
    dropOverlay.classList.remove("hidden");
  });
  window.addEventListener("dragleave", (ev) => {
    if (!hasFiles(ev)) return;
    depth = Math.max(0, depth - 1);
    if (!depth) dropOverlay.classList.add("hidden");
  });
  window.addEventListener("dragover", (ev) => {
    if (!hasFiles(ev)) return;
    ev.preventDefault();
    ev.dataTransfer.dropEffect = "copy";
  });
  window.addEventListener("drop", (ev) => {
    if (!hasFiles(ev)) return;
    // Audio files dropped on the audio panel are handled there.
    if (ev.defaultPrevented) {
      depth = 0;
      dropOverlay.classList.add("hidden");
      return;
    }
    ev.preventDefault();
    depth = 0;
    dropOverlay.classList.add("hidden");
    if (browserMode) {
      // Read the dropped items now: they are unreadable once this event ends.
      const select = droppedLibrary(ev.dataTransfer.items, ev.dataTransfer.files);
      parts.openPicker("add");
      parts.switchBrowserLibrary(select);
      return;
    }
    const file = ev.dataTransfer.files?.[0];
    const path = file && desktopBridge ? desktopBridge.pathForFile(file) : "";
    parts.openPicker("add");
    if (!path) {
      parts.setFolderStatus(
        "Dropping folders works in the desktop app. Here, paste the folder's path instead.",
        { error: true }
      );
      parts.showPathEntry();
      return;
    }
    parts.switchLibrary(path);
  });
}
