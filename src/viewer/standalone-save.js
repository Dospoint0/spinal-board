/** standalone-save.js: browser-only folder/ZIP save adapter for viewer.html. */
import { storedZip } from "../export/browser-export-zip.js";
import {
  getBrowserSaveZipFiles,
  installBrowserSaveCleanup,
  pickSaveFolder,
  rememberSaveFolder,
  rememberedSaveFolder,
  requestSaveFolderPermission,
  saveBrowserAsset,
  supportsBrowserSaveFolder,
  sweepBrowserSaveBackups,
  undoBrowserAsset,
} from "../library/browser-save.js";

/** In: getLibrary() returning the last opened browser library ({assets, handle}).
 * Out: { adapter, initialize } for the shared configurer.
 * Why: standalone is browser-only: it writes a chosen separate folder or downloads a ZIP. */
export function createStandaloneSaving({ getLibrary }) {
  const folderApi = supportsBrowserSaveFolder();
  const adapter = {
    modes: folderApi ? ["separate", "zip"] : ["zip"],

    /** In: none. Out: promise of the remembered folder handle or null. */
    async rememberedDestination() {
      if (!folderApi) return null;
      const handle = await rememberedSaveFolder();
      if (!handle) return null;
      await requestSaveFolderPermission(handle);
      return { key: handle.name, label: handle.name, handle };
    },

    /** In: none. Out: promise of a newly chosen folder destination or null. */
    async pickDestination() {
      if (!folderApi) return null;
      const handle = await pickSaveFolder();
      if (!handle) return null;
      await rememberSaveFolder(handle);
      return { key: handle.name, label: handle.name, handle };
    },

    /** In: viewer payload, mode and separate destination. Out: browser save result. */
    async save({ payload, mode, destination }) {
      if (mode !== "separate") throw new Error("Choose another save destination");
      const handle = destination?.handle;
      if (!handle) throw new Error("Choose a destination folder first");
      const permission = await requestSaveFolderPermission(handle, { request: true });
      if (permission !== "granted") throw new Error("Folder write permission was not granted");
      const assets = getLibrary()?.assets;
      if (!assets) throw new Error("No open asset library to save from");
      return saveBrowserAsset({ payload, mode: "separate", rootHandle: handle, assets });
    },

    /** In: save key and destination. Out: browser undo result. */
    async undo({ key, destination }) {
      const handle = destination?.handle;
      if (!handle) throw new Error("The destination folder is unavailable");
      const permission = await requestSaveFolderPermission(handle, { request: true });
      if (permission !== "granted") throw new Error("Folder write permission was not granted");
      return undoBrowserAsset({ key, rootHandle: handle });
    },

    /** In: viewer payload. Out: starts a browser download of the exact edited files. */
    async saveZip(payload) {
      const assets = getLibrary()?.assets;
      if (!assets) throw new Error("No open asset library to save from");
      const files = await getBrowserSaveZipFiles({ payload, assets });
      const blob = await storedZip(files);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${(payload.characterId || "asset").split("/").pop()}-edited.zip`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      return { message: "Downloaded edited files as ZIP" };
    },
  };

  /** In: none. Out: none; sweeps private backups and installs unload cleanup. */
  function initialize() {
    installBrowserSaveCleanup();
    sweepBrowserSaveBackups().catch(() => {});
  }

  return { adapter, initialize };
}
