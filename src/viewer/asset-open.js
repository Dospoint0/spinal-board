/**
 * asset-open.js: open the asset to configure from the user's files: a dropped
 * file or folder, or the "Open file" / "Open folder" buttons. Browser only;
 * reuses the browser folder-library code (src/library/browser-library.js).
 *
 * INDEX
 *   createAssetOpen   add the open buttons and drop handling
 *     hiddenInput     hidden file / folder <input> for the buttons
 *     openFolder      system folder dialog where supported, else the folder input
 *     onDragOver / onDrop   accept dropped files and folders
 *     open            read a selection, scan it and hand over its first item
 *     dispose         remove the buttons and drop listeners
 */
import { setLocalAssetSource } from "../runtime/asset-source.js";
import {
  droppedLibrary,
  folderSelection,
  libraryFiles,
  pickFolderLibrary,
  prepareBrowserLibrary,
  supportsFolderAccess,
} from "../library/browser-library.js";

/**
 * In:   { bar (element the buttons go first into), dropTarget (element that
 *       accepts drops), onOpened(character, library), onMessage(text) }.
 * Out:  { dispose }.
 * Why:  the standalone page needs its own way to get an asset; the embedded
 *       editor mode will hand over its selected sprite instead, so this lives
 *       apart from the configurer.
 * Side effects / errors: replaces the runtime's local asset source on every
 *       successful open (one global map: do not use while the editor's
 *       library is mounted in the same document). Failures go to onMessage.
 */
export function createAssetOpen({ bar, dropTarget, onOpened, onMessage }) {
  let busy = false;
  let disposed = false;
  let mountedSource = false;
  const fileInput = hiddenInput(false);
  const folderInput = hiddenInput(true);
  // PLACEHOLDER: not designed (browser-default buttons, shortest labels).
  const fileButton = document.createElement("button");
  fileButton.type = "button";
  fileButton.textContent = "Open file";
  fileButton.addEventListener("click", () => fileInput.click());
  const folderButton = document.createElement("button");
  folderButton.type = "button";
  folderButton.textContent = "Open folder";
  folderButton.addEventListener("click", openFolder);
  bar.prepend(fileButton, folderButton, fileInput, folderInput);

  dropTarget.addEventListener("dragover", onDragOver);
  dropTarget.addEventListener("drop", onDrop);

  /**
   * In:   folder (true: pick a whole folder; false: one or more files).
   * Out:  the hidden <input type=file>, already listening for a choice.
   * Why:  file inputs work in every browser; a Spine model can be picked as
   *       its skeleton, atlas and texture files together.
   */
  function hiddenInput(folder) {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.hidden = true;
    if (folder) input.setAttribute("webkitdirectory", "");
    input.addEventListener("change", () => {
      const record = folderSelection(input.files);
      input.value = "";
      if (record.entries.length) open(() => record);
    });
    return input;
  }

  /**
   * In:   none.
   * Out:  none.
   * Why:  Chromium reads the folder in place through the File System Access API;
   *       other browsers fall back to the folder input (same rule as the editor).
   */
  function openFolder() {
    if (supportsFolderAccess()) open(pickFolderLibrary);
    else folderInput.click();
  }

  /**
   * In:   dragover event.
   * Out:  none.
   * Why:  a drop target must cancel dragover to receive the drop.
   */
  function onDragOver(ev) {
    if (![...(ev.dataTransfer?.types || [])].includes("Files")) return;
    ev.preventDefault();
    ev.dataTransfer.dropEffect = "copy";
  }

  /**
   * In:   drop event.
   * Out:  none.
   * Why:  dropped items are only readable during the event, so droppedLibrary
   *       is called synchronously here.
   */
  function onDrop(ev) {
    if (![...(ev.dataTransfer?.types || [])].includes("Files")) return;
    ev.preventDefault();
    open(() => droppedLibrary(ev.dataTransfer.items, ev.dataTransfer.files)());
  }

  /**
   * In:   select() resolving to a library record, or undefined when cancelled.
   * Out:  Promise<void>; never rejects.
   * Why:  one path for drop, file and folder: scan like a browser library and
   *       show the first item found.
   * Side effects / errors: setLocalAssetSource(scanned files) before onOpened;
   *       "Nothing found" or the error message go to onMessage.
   */
  async function open(select) {
    if (busy || disposed) return;
    busy = true;
    // PLACEHOLDER: not designed (status words).
    onMessage("Opening");
    try {
      const record = await select();
      if (disposed) return;
      if (!record) {
        onMessage("");
        return;
      }
      const library = await prepareBrowserLibrary(await libraryFiles(record));
      if (disposed) return;
      const character = library.characters[0];
      if (!character) {
        onMessage("Nothing found");
        return;
      }
      onMessage("");
      setLocalAssetSource(library.assets);
      mountedSource = true;
      onOpened(character, library);
    } catch (error) {
      if (!disposed) onMessage(`error: ${error?.message ?? error}`);
    } finally {
      busy = false;
    }
  }

  /**
   * In:   none.
   * Out:  none.
   * Why:  lets a host remove the open controls together with the configurer.
   * Side effects / errors: invalidates pending opens; revokes mounted asset URLs.
   */
  function dispose() {
    if (disposed) return;
    disposed = true;
    if (mountedSource) setLocalAssetSource(null);
    dropTarget.removeEventListener("dragover", onDragOver);
    dropTarget.removeEventListener("drop", onDrop);
    for (const el of [fileButton, folderButton, fileInput, folderInput]) el.remove();
  }

  return { dispose };
}
