/**
 * library-switch.js: change the library the editor reads, at runtime.
 *
 * INDEX
 *   createLibrarySwitch           switch state and the switching actions
 *     setLibrarySwitchInProgress  mark a switch as running and lock the bar's buttons
 *     chooseLibraryFolder         "Choose folder…": native dialog, browser picker or path entry
 *     browserFolderInput          hidden folder <input> for browsers without folder access
 *     switchBrowserLibrary        scan, confirm, save and reload the static editor's library
 *     useTransientLibrary         mount an unsaved library in this tab without reloading
 *     reconnectLibraryFolder      ask the browser to read the remembered folder again
 *     switchLibrary               scan, confirm and point the server at a folder, then reload
 *
 * NOTES
 *   The desktop app uses the native folder dialog, the server editor a typed
 *   path, the static editor the browser's folder access. A candidate folder is
 *   scanned first (GET /api/content/preview) so the user learns what was found
 *   (or why nothing was) before anything changes. Switching points the server
 *   at the folder (POST /api/content), remembers it, and reloads.
 */
import { setLocalAssetSource } from "../../runtime/asset-source.js";
import {
  folderPermission,
  folderSelection,
  libraryFiles,
  pickFolderLibrary,
  prepareBrowserLibrary,
  saveBrowserLibrary,
  supportsFolderAccess,
} from "../../library/browser-library.js";
import { CONTENT_FOLDER_KEY, LIBRARY_SWITCHED_KEY, libraryCharacters } from "./library-boot.js";

/** In: ctx { scene, shared (LIBRARY, CHARACTERS, localLibrary, folderNeedsPermission,
 *   libraryRestoreError, loadingScene), browserMode, desktopBridge, previews,
 *   scenes { saveCurrentSceneState, getCurrentSceneRec }, rebuildStageEmpty(),
 *   elements }, and parts (openPicker, buildPicker, setFolderStatus,
 *   renderLibraryBar, showPathEntry; looked up when called).
 * Out: { chooseLibraryFolder, switchBrowserLibrary, switchLibrary,
 *   reconnectLibraryFolder, isLibrarySwitchInProgress, isLibraryThisTabOnly }.
 * Why: only one switch may run at a time; this part owns that flag. */
export function createLibrarySwitch(ctx, parts) {
  const { scene, shared, browserMode, desktopBridge, previews } = ctx;
  const { picker, pickerFolderBtn, pickerPathBtn, pickerFolderApply, pickerFolderReset, status: statusEl } = ctx.elements;
  let librarySwitchInProgress = false;
  // True once a library too large to save was mounted for this tab only.
  let libraryThisTabOnly = false;
  let folderInput;

  /** In: busy flag. Out: no return value.
   * Why: a second click must not start a parallel scan or switch. */
  function setLibrarySwitchInProgress(busy) {
    librarySwitchInProgress = busy;
    for (const b of [pickerFolderBtn, pickerPathBtn, pickerFolderApply, pickerFolderReset]) b.disabled = busy;
  }

  /** In: none. Out: Promise<void>.
   * Why: one "Choose folder…" action works in all three builds; it opens the
   *   picker first so the status line is visible. */
  async function chooseLibraryFolder() {
    if (librarySwitchInProgress) return;
    if (picker.classList.contains("hidden")) parts.openPicker("add");
    if (browserMode) {
      // Chromium: remember the folder itself. Elsewhere: copy the files in.
      if (supportsFolderAccess()) switchBrowserLibrary(pickFolderLibrary);
      else browserFolderInput().click();
      return;
    }
    if (!desktopBridge) {
      parts.showPathEntry();
      return;
    }
    let dir = null;
    try {
      dir = await desktopBridge.pickFolder(shared.LIBRARY.root || "");
    } catch (err) {
      parts.setFolderStatus(`Cannot open the folder dialog (${err.message}). Use “Paste path” instead.`, { error: true });
      return;
    }
    if (dir) await switchLibrary(dir);
  }

  /** In: none. Out: the hidden folder input (created on first use).
   * Why: browsers without folder access can still read a chosen folder's files. */
  function browserFolderInput() {
    if (folderInput) return folderInput;
    folderInput = document.createElement("input");
    folderInput.type = "file";
    folderInput.id = "browser-library-folder";
    folderInput.setAttribute("webkitdirectory", "");
    folderInput.multiple = true;
    folderInput.hidden = true;
    folderInput.addEventListener("change", () => {
      const record = folderSelection(folderInput.files);
      folderInput.value = "";
      if (record.entries.length) switchBrowserLibrary(() => record);
    });
    document.body.appendChild(folderInput);
    return folderInput;
  }

  /** In: select(), resolving to a record to use, null to clear the library, or
   *   undefined when the user cancelled.
   * Out: Promise<void>; reloads the page on success.
   * Why: the static editor saves its library in the browser; one too large to
   *   save is still usable in this tab (useTransientLibrary). */
  async function switchBrowserLibrary(select) {
    if (librarySwitchInProgress) return;
    setLibrarySwitchInProgress(true);
    parts.setFolderStatus("Scanning local files…");
    try {
      const record = await select();
      if (record === undefined) {
        parts.setFolderStatus("");
        return;
      }
      const preview = record ? await prepareBrowserLibrary(await libraryFiles(record)) : null;
      if (preview && !preview.characters.length) {
        parts.setFolderStatus(`Nothing usable found in ${preview.root}.${preview.warnings.length ? ` ${preview.warnings.slice(0, 3).join("; ")}` : ""}`, { error: true });
        return;
      }
      if (scene.sprites.size && !window.confirm("Change the local library? Characters not in the next library will not be available on the stage.")) {
        parts.setFolderStatus("");
        return;
      }
      try {
        await saveBrowserLibrary(record);
      } catch (error) {
        if (!preview || error?.name !== "QuotaExceededError") throw error;
        useTransientLibrary(preview);
        const message = "Browser storage is full or this library is too large to save. You can use it in this tab, but you'll need to choose it again after reloading.";
        parts.setFolderStatus(message);
        statusEl.textContent = message;
        return;
      }
      if (preview) {
        try { sessionStorage.setItem(LIBRARY_SWITCHED_KEY, `${preview.characters.length} local item(s)`); } catch {}
      }
      location.reload();
    } catch (error) {
      parts.setFolderStatus(`Could not open the local library: ${error.message}`, { error: true });
    } finally {
      setLibrarySwitchInProgress(false);
      if (!shared.localLibrary && !shared.folderNeedsPermission) pickerFolderReset.disabled = true;
    }
  }

  /** In: preview (a prepared browser library). Out: no return value.
   * Why: an unsaved library lives only in this document's Files, so the editor
   *   swaps libraries in place and restores the stage instead of reloading.
   * Side effects / errors: replaces shared LIBRARY/CHARACTERS, rebuilds the picker,
   *   re-adds sprites; scene auto-saves are blocked meanwhile (loadingScene). */
  function useTransientLibrary(preview) {
    ctx.scenes.saveCurrentSceneState();
    const current = ctx.scenes.getCurrentSceneRec();
    const state = current?.state ?? scene.captureStage();
    shared.loadingScene = true;
    try {
      previews.resetPickerPreviews();
      previews.thumbnailer.clear();
      previews.customThumbnailer.clear();
      scene.resetStage();
      shared.localLibrary = shared.LIBRARY = preview;
      libraryThisTabOnly = true;
      shared.folderNeedsPermission = null;
      shared.libraryRestoreError = null;
      setLocalAssetSource(preview.assets);
      shared.CHARACTERS = libraryCharacters(preview, browserMode);
      scene.setCharacters(shared.CHARACTERS);
      parts.buildPicker();
      scene.restoreSprites(state);
    } finally {
      shared.loadingScene = false;
    }
    ctx.scenes.saveCurrentSceneState();
    parts.renderLibraryBar();
    ctx.rebuildStageEmpty();
    if (!picker.classList.contains("hidden")) parts.openPicker("add");
  }

  /** In: none. Out: Promise<void>; reloads when access is granted.
   * Why: browsers forget folder permission between visits; asking needs a click. */
  async function reconnectLibraryFolder() {
    if (!shared.folderNeedsPermission || librarySwitchInProgress) return;
    try {
      const state = await folderPermission(shared.folderNeedsPermission.handle, { request: true });
      if (state === "granted") {
        location.reload();
        return;
      }
      const message = `Spinal Board was not allowed to read “${shared.folderNeedsPermission.name}”. Allow access, or choose another folder.`;
      statusEl.textContent = message;
      parts.setFolderStatus(message, { error: true });
    } catch (error) {
      const message = `Could not reconnect the library (${error.message}). Choose the folder again.`;
      statusEl.textContent = message;
      parts.setFolderStatus(message, { error: true });
    }
  }

  /** In: dir ("" = the server's default folder), { allowEmpty }.
   * Out: Promise<void>; reloads the page on success.
   * Why: preview first, explain an empty result, confirm when the stage would
   *   lose characters, then switch, remember and reload. */
  async function switchLibrary(dir, { allowEmpty = false } = {}) {
    if (librarySwitchInProgress) return;
    setLibrarySwitchInProgress(true);
    parts.setFolderStatus(dir ? "Scanning folder…" : "");
    try {
      const res = await fetch(`api/content/preview?dir=${encodeURIComponent(dir)}`, { cache: "no-store" });
      const preview = await res.json().catch(() => null);
      if (!res.ok || !preview) throw new Error(`HTTP ${res.status}`);
      if (!preview.ok) {
        parts.setFolderStatus(`Cannot use “${dir}”: ${preview.error}`, { error: true });
        return;
      }
      if (preview.dir === shared.LIBRARY.root) {
        parts.setFolderStatus(`Already using ${preview.dir}`);
        return;
      }
      if (!preview.items && !allowEmpty) {
        const why = preview.warnings.length ? `\nSkipped: ${preview.warnings.slice(0, 3).join("; ")}` : "";
        parts.setFolderStatus(
          `Nothing usable found in ${preview.dir}.\nSpinal Board needs Spine skeletons (.skel or .json + .atlas + textures), Live2D models, images or videos.${why}`,
          { error: true }
        );
        return;
      }
      const tabs = preview.tabs.length;
      const summary = `${preview.items} item${preview.items === 1 ? "" : "s"}${tabs > 1 ? ` in ${tabs} tabs` : ""}`;
      if (
        scene.sprites.size &&
        !window.confirm(
          `Use this library folder?\n\n${preview.dir}\n(${summary})\n\nCharacters on the stage that are not in this folder will be removed from the scene.`
        )
      ) {
        parts.setFolderStatus("");
        return;
      }
      const apply = await fetch("api/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dir: preview.dir }),
      });
      const data = await apply.json().catch(() => null);
      if (!apply.ok || !data?.ok) {
        parts.setFolderStatus(`Cannot use that folder: ${data?.error || `HTTP ${apply.status}`}`, { error: true });
        return;
      }
      try {
        if (dir) localStorage.setItem(CONTENT_FOLDER_KEY, data.dir);
        else localStorage.removeItem(CONTENT_FOLDER_KEY);
        sessionStorage.setItem(LIBRARY_SWITCHED_KEY, summary);
      } catch {}
      location.reload();
    } catch (err) {
      parts.setFolderStatus(`Failed: ${err.message}`, { error: true });
    } finally {
      setLibrarySwitchInProgress(false);
    }
  }

  return {
    chooseLibraryFolder,
    switchBrowserLibrary,
    switchLibrary,
    reconnectLibraryFolder,
    isLibrarySwitchInProgress: () => librarySwitchInProgress,
    isLibraryThisTabOnly: () => libraryThisTabOnly,
  };
}
