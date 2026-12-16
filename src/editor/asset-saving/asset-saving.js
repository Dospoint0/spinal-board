/**
 * asset-saving.js: host save adapter for the shared asset configurer.
 *
 * INDEX
 *   createAssetSaving   choose server/browser save modes and implement save/undo/zip
 *     desktopAdapter    token-protected local server writer with native folder grants
 *     browserAdapter    File System Access folder writer with ZIP fallback
 *     rescanLibrary     internal: re-read the folder library after an in-place write (B-063)
 *     refreshCompanions internal: copy rescanned `companion` URLs onto the kept variants (B-071)
 *     serverRequest     authenticated JSON request to the local writer
 *     downloadBlob      browser download helper for the ZIP fallback
 */
import { setLocalAssetSource } from "../../runtime/asset-source.js";
import { storedZip } from "../../export/browser-export-zip.js";
import { prepareBrowserLibrary, readFolderLibrary } from "../../library/browser-library.js";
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
} from "../../library/browser-save.js";

/** In: { browserMode, desktopBridge, getLocalLibrary(), setLocalLibrary(library) }.
 * Out: { adapter, initialize } for the shared configurer save controls.
 * Why: the editor owns which writer can safely reach the current library, while the viewer only asks for a save. */
export function createAssetSaving({ browserMode, desktopBridge, getLocalLibrary, setLocalLibrary }) {
  let adapter = null;
  const server = desktopBridge?.isDesktop && typeof desktopBridge.getWriteToken === "function"
    ? desktopAdapter(desktopBridge) : null;
  if (server) adapter = server;
  else adapter = browserAdapter({ browserMode, getLocalLibrary, setLocalLibrary });

  /** In: none. Out: none; performs browser cleanup and remembers the separate folder.
   * Why: initialize runs once during boot after the save adapter exists. */
  function initialize() {
    if (server) return;
    installBrowserSaveCleanup();
    sweepBrowserSaveBackups().catch(() => {});
  }

  return { adapter, initialize };
}

/** In: Electron preload bridge. Out: adapter using `/api/save*` with the trusted token. */
function desktopAdapter(bridge) {
  return {
    modes: ["inplace", "separate"],

    /** In: none. Out: promise of the remembered separate folder grant or null. */
    async rememberedDestination() {
      const grant = await bridge.rememberedSaveFolder?.();
      return grant ? destinationOf(grant) : null;
    },

    /** In: none. Out: promise of a newly granted native folder, or null when cancelled. */
    async pickDestination() {
      const grant = await bridge.pickSaveFolder?.();
      return grant ? destinationOf(grant) : null;
    },

    /** In: viewer payload, mode and optional separate destination. Out: server save result. */
    async save({ payload, mode, destination }) {
      const body = await serverPayload(payload, mode, destination);
      return serverRequest(bridge, "/api/save", body);
    },

    /** In: save key. Out: server undo result. */
    async undo({ key }) {
      return serverRequest(bridge, "/api/save/undo", { key });
    },
  };
}

/** In: browser mode, library getter and setter. Out: adapter using folder handles, with ZIP fallback. */
function browserAdapter({ browserMode, getLocalLibrary, setLocalLibrary }) {
  const folderApi = supportsBrowserSaveFolder();
  const libraryHandle = () => getLocalLibrary?.()?.handle ?? null;
  const serverMode = !browserMode;
  const serverAssets = {
    async get(path) {
      try {
        const response = await fetch(`/library/${path.split("/").map(encodeURIComponent).join("/")}`);
        return response.ok ? await response.blob() : null;
      } catch {
        return null;
      }
    },
  };
  const assets = () => getLocalLibrary?.()?.assets ?? (serverMode ? serverAssets : null);

  async function getDestinationHandle(destination, request = false) {
    const handle = destination?.handle;
    if (!handle) throw new Error("Choose a destination folder first");
    const permission = await requestSaveFolderPermission(handle, { request });
    if (permission !== "granted") throw new Error("Folder write permission was not granted");
    return handle;
  }

  async function destinationOf(handle) {
    if (!handle) return null;
    return { key: handle.name, label: handle.name, handle };
  }

  const modes = [];
  if (browserMode && libraryHandle()) modes.push("inplace");
  if ((browserMode || serverMode) && folderApi) modes.push("separate");
  if (assets()) modes.push("zip");

  return {
    modes,

    async rememberedDestination() {
      if (!folderApi || (!browserMode && !serverMode)) return null;
      const handle = await rememberedSaveFolder();
      if (!handle) return null;
      const permission = await requestSaveFolderPermission(handle);
      return destinationOf(handle);
    },

    async pickDestination() {
      const handle = await pickSaveFolder();
      if (!handle) return null;
      await rememberSaveFolder(handle);
      return destinationOf(handle);
    },

    async save({ payload, mode, destination }) {
      const rootHandle = mode === "separate"
        ? await getDestinationHandle(destination, true)
        : libraryHandle();
      if (!rootHandle) throw new Error("In-place saving needs a folder library opened with File System Access");
      if (mode === "inplace") await getDestinationHandle({ handle: rootHandle }, true);
      const result = await saveBrowserAsset({ payload, mode, rootHandle, assets: assets() });
      if (mode === "inplace") await rescanLibrary(getLocalLibrary, setLocalLibrary);
      return { ...result, message: "Saved" };
    },

    async undo({ key, destination }) {
      const mode = String(key).split("|")[0];
      const rootHandle = mode === "separate"
        ? await getDestinationHandle(destination, true)
        : libraryHandle();
      if (!rootHandle) throw new Error("The destination folder is unavailable");
      const result = await undoBrowserAsset({ key, rootHandle });
      if (mode === "inplace") await rescanLibrary(getLocalLibrary, setLocalLibrary);
      return { ...result, message: "Undone" };
    },

    async saveZip(payload) {
      const files = await getBrowserSaveZipFiles({ payload, assets: assets() });
      const blob = await storedZip(files);
      const filename = `${(payload.characterId || "asset").split("/").pop()}-edited.zip`;
      downloadBlob(blob, filename);
      return { message: "Downloaded edited files as ZIP" };
    },
  };
}

/** In: library getter and setter (the editor's mounted browser folder library).
 * Out: Promise<void>; the editor and the runtime asset source now hold the folder's current files.
 * Why: B-063 (owner, Option C): a folder library holds File snapshots, which Chrome makes unreadable
 *   once the file is written; the stage re-reads the saved file only after this rescan. The manifest
 *   (character objects) is kept, so sprites and configurer drafts keep their identity; only variant
 *   `companion` URLs are refreshed in place (B-071).
 * Side effects / errors: replaces the asset source (revokes its cached blob URLs); throws if the folder cannot be read. */
async function rescanLibrary(getLocalLibrary, setLocalLibrary) {
  const current = getLocalLibrary?.();
  if (!current?.handle || !setLocalLibrary) return;
  const fresh = await prepareBrowserLibrary(await readFolderLibrary({ name: current.root, handle: current.handle }));
  refreshCompanions(current.characters, fresh.characters);
  const next = { ...current, assets: fresh.assets };
  setLocalLibrary(next);
  setLocalAssetSource(next.assets);
}

/** In: the mounted library's characters and a fresh scan of the same folder.
 * Out: none; each kept Spine variant's `companion` URL now matches the folder (set, changed or removed).
 * Why: B-071: an in-place save can create (and its undo delete) a `.spinal.json`; later loads of that
 *   variant read `companion` from the kept character objects, which must stay the same objects (B-063).
 *   Only variants whose skeleton and atlas URLs are unchanged are touched. */
function refreshCompanions(characters, freshCharacters) {
  const freshById = new Map((freshCharacters || []).map((character) => [character.id, character]));
  for (const character of characters || []) {
    const freshVariants = freshById.get(character.id)?.variants;
    if (!freshVariants) continue;
    for (const [key, variant] of Object.entries(character.variants || {})) {
      const scanned = freshVariants[key];
      if (!scanned || scanned.skel !== variant.skel || scanned.atlas !== variant.atlas) continue;
      if (scanned.companion != null) variant.companion = scanned.companion;
      else delete variant.companion;
    }
  }
}

/** In: viewer payload, mode and destination; Out: JSON body accepted by `/api/save`. */
async function serverPayload(payload, mode, destination) {
  const base = {
    mode,
    ...(mode === "separate" && destination?.id ? { grantId: destination.id } : {}),
    baseHash: payload.baseHash,
  };
  if (payload.kind === "spine") {
    return { ...base, kind: "spine", asset: payload.asset, companion: payload.companion };
  }
  if (payload.kind === "png") {
    return { ...base, kind: "png", url: payload.url, pngData: await blobBase64(payload.blob) };
  }
  throw new Error("Unsupported asset kind");
}

/** In: Electron bridge, API path and body. Out: promise of JSON result or throws server error. */
async function serverRequest(bridge, path, body) {
  const token = await bridge.getWriteToken?.();
  if (!token) throw new Error("The desktop writer is not authorized");
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-spinal-write-token": token },
    body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.ok) throw new Error(data?.message || data?.error || `HTTP ${response.status}`);
  return data;
}

/** In: native folder grant. Out: save-controls destination. */
function destinationOf(grant) {
  return { key: grant.id, label: grant.path || grant.name || grant.id, id: grant.id, grant };
}

/** In: Blob. Out: base64 string without a data URL prefix. */
async function blobBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/** In: Blob and download filename. Out: none; starts a browser download. */
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
