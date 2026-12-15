/**
 * browser-library.js: browser folder libraries (File System Access handles or
 * file copies in IndexedDB) and their scan into a manifest.
 *
 * INDEX
 *   libraryTransaction     run one IndexedDB request on the library store
 *   readBrowserLibrary / saveBrowserLibrary   load / store the selected library
 *   chromiumMajor          Chromium major version, or null
 *   supportsFolderAccess   whether folders can be remembered by handle
 *   pickFolderLibrary      open the system folder dialog
 *   folderPermission       query or request read permission
 *   readFolderLibrary      list a remembered folder's files
 *   libraryFiles           files of a saved record of either kind
 *   droppedLibrary / folderSelection / droppedSelection   turn drops and inputs into records
 *   prepareBrowserLibrary  scan a record into manifest entries and an asset map
 */
import { createLibraryScanner } from "./library-scan.js";
import { normalizeAssetPath } from "../runtime/asset-source.js";

const DB = "spinal-board-browser-library";
const STORE = "library";

async function libraryTransaction(mode, operation) {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = operation(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error || new Error("Browser storage transaction was aborted"));
    });
  } finally {
    db.close();
  }
}

/**
 * The saved library is one of:
 *   { name, handle }   a folder the browser lets us re-read (File System
 *                      Access API: Chrome, Edge and other Chromium browsers).
 *                      Only the permission handle is stored; no file copies.
 *   { name, entries }  a copy of every selected file (other browsers).
 */
export const readBrowserLibrary = () => libraryTransaction("readonly", (store) => store.get("selected"));
export async function saveBrowserLibrary(record) {
  if (record?.entries) {
    // Avoid starting a potentially huge copy when the files alone exceed the
    // site's estimated total quota. The estimate can be absent or imprecise;
    // the transaction remains the authority for all other cases.
    let estimate;
    try { estimate = await navigator.storage?.estimate?.(); } catch {}
    if (estimate?.quota != null && record.entries.reduce((size, [, file]) => size + file.size, 0) > estimate.quota) {
      throw new DOMException("The folder is larger than the browser's storage quota", "QuotaExceededError");
    }
  }
  return libraryTransaction("readwrite", (store) => record ? store.put(record, "selected") : store.delete("selected"));
}

/**
 * Chromium 153 crashes the whole browser when an incognito window reads a
 * saved folder handle back from IndexedDB (https://issues.chromium.org/issues/562119515,
 * fixed in 154). Incognito can't be detected, so 153 copies files instead.
 */
function chromiumMajor() {
  const brand = navigator.userAgentData?.brands?.find((b) => b.brand === "Chromium");
  if (brand) return Number(brand.version);
  const match = /Chrom(?:e|ium)\/(\d+)\./.exec(navigator.userAgent);
  return match ? Number(match[1]) : null;
}

/** True where folders can be remembered instead of copied. */
export const supportsFolderAccess = () => typeof window.showDirectoryPicker === "function" && chromiumMajor() !== 153;

/** Open the system folder dialog. Resolves to a library record, or undefined if cancelled. */
export async function pickFolderLibrary() {
  try {
    const handle = await window.showDirectoryPicker({ id: "spinal-board-library", mode: "read" });
    return { name: handle.name, handle };
  } catch (error) {
    if (error?.name === "AbortError") return undefined;
    throw error;
  }
}

/** Read permission for a remembered folder: "granted", "prompt" or "denied".
 *  With `request`, asks the user (needs a click or key press). */
export async function folderPermission(handle, { request = false } = {}) {
  const options = { mode: "read" };
  if (request && typeof handle.requestPermission === "function") return handle.requestPermission(options);
  if (typeof handle.queryPermission === "function") return handle.queryPermission(options);
  return "granted";
}

/** List a remembered folder as { name, entries } without copying anything:
 *  each File is a live reference to the file on disk. Hidden entries skipped. */
export async function readFolderLibrary(record) {
  const entries = [];
  async function walk(dir, prefix) {
    const pending = [];
    for await (const [name, child] of dir.entries()) {
      if (name.startsWith(".")) continue;
      if (child.kind === "file") pending.push(child.getFile().then((file) => entries.push([prefix + name, file])));
      else pending.push(walk(child, `${prefix}${name}/`));
    }
    await Promise.all(pending);
  }
  await walk(record.handle, "");
  return { name: record.name, handle: record.handle, entries };
}

/** Files for a saved record, whichever kind it is. */
export const libraryFiles = (record) => (record?.handle ? readFolderLibrary(record) : record);

/**
 * Turn a drop into a library selection. Must be called synchronously inside
 * the drop event (the dropped items are unreadable afterwards). A single
 * dropped folder is remembered by handle where supported; anything else is
 * copied as before. Returns a function resolving to the record.
 */
export function droppedLibrary(items, files) {
  const list = Array.from(items).filter((item) => item.kind === "file");
  const only = list.length === 1 ? list[0] : null;
  if (only && typeof only.getAsFileSystemHandle === "function" && only.webkitGetAsEntry?.()?.isDirectory) {
    const pending = only.getAsFileSystemHandle();
    return async () => {
      const handle = await pending;
      return handle?.kind === "directory" ? { name: handle.name, handle } : undefined;
    };
  }
  const pending = droppedSelection(items, files);
  return () => pending;
}

export function folderSelection(files) {
  const paths = Array.from(files, (file) => [file.webkitRelativePath || file.name, file]);
  const root = paths[0]?.[0]?.split("/")[0];
  const nested = root && paths.every(([path]) => path.startsWith(`${root}/`));
  return { name: nested ? root : "Local files", entries: paths.map(([path, file]) => [nested ? path.slice(root.length + 1) : path, file]) };
}

export async function droppedSelection(items, files) {
  const entries = Array.from(items, (item) => item.webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.length || entries.every((entry) => entry.isFile)) return folderSelection(files);
  const singleFolder = entries.length === 1 && entries[0].isDirectory;
  const result = { name: singleFolder ? entries[0].name : "Local files", entries: [] };
  async function walk(entry, prefix) {
    if (entry.name.startsWith(".")) return;
    if (entry.isFile) {
      const file = await new Promise((resolve, reject) => entry.file(resolve, reject));
      result.entries.push([prefix + entry.name, file]);
      return;
    }
    if (!entry.isDirectory) return;
    const reader = entry.createReader();
    for (;;) {
      const children = await new Promise((resolve, reject) => reader.readEntries(resolve, reject));
      if (!children.length) break;
      for (const child of children) await walk(child, prefix + (entry === entries[0] && singleFolder ? "" : `${entry.name}/`));
    }
  }
  for (const entry of entries) await walk(entry, "");
  return result;
}

/**
 * In:   library record { name, entries: [[path, File], ...] }.
 * Out:  scan result { characters, warnings, root, assets: { get, paths } } with
 *       every URL (incl. a variant's `companion`) mounted under `library/`.
 * Why:  the static editor scans in the browser and resolves `library/` URLs to
 *       the selected files through `setLocalAssetSource`.
 */
export async function prepareBrowserLibrary(record) {
  const entries = new Map();
  const folders = new Map([["", { files: new Set(), dirs: new Set() }]]);
  for (const [raw, file] of record.entries) {
    const path = normalizeAssetPath(raw);
    if (!path || path.split("/").some((part) => part.startsWith("."))) continue;
    entries.set(path, file);
    const parts = path.split("/");
    const name = parts.pop();
    let parent = "";
    for (const part of parts) {
      folders.get(parent).dirs.add(part);
      parent = [parent, part].filter(Boolean).join("/");
      if (!folders.has(parent)) folders.set(parent, { files: new Set(), dirs: new Set() });
    }
    folders.get(parent).files.add(name);
  }
  const heads = new Map();
  for (const [folder, { files }] of folders) {
    const names = new Set([...files].map((name) => name.toLowerCase()));
    if ([...names].some((name) => /\.skel(?:\.bytes)?$/.test(name))) continue;
    for (const name of files) {
      const stem = name.toLowerCase().replace(/\.json$/, "");
      if (stem === name.toLowerCase() || (!names.has(`${stem}.atlas`) && !names.has(`${stem}.atlas.txt`))) continue;
      const path = [folder, name].filter(Boolean).join("/");
      try { heads.set(path, await entries.get(path).slice(0, 1024).text()); } catch {}
    }
  }
  const scan = createLibraryScanner({
    list(path) {
      const info = folders.get(path);
      return { files: [...(info?.files || [])].sort(), dirs: [...(info?.dirs || [])].sort() };
    },
    fileHead: (path) => heads.get(path) || "",
    join: (...parts) => parts.filter(Boolean).join("/"),
  });
  const result = scan("", record.name);
  const mount = (path) => path == null ? path : `library/${path}`;
  for (const char of result.characters) {
    if (char.url != null) char.url = mount(char.url);
    if (char.audioDir != null) char.audioDir = mount(char.audioDir);
    if (char.audio) char.audio = char.audio.map(mount);
    for (const variant of Object.values(char.variants || {})) {
      variant.skel = mount(variant.skel);
      variant.atlas = mount(variant.atlas);
      if (variant.companion != null) variant.companion = mount(variant.companion);
    }
  }
  return { ...result, root: record.name, handle: record.handle ?? null,
    assets: { get: (path) => entries.get(normalizeAssetPath(path)), paths: () => entries.keys() } };
}
