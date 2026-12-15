/**
 * browser-save.js: safe file writes through browser folder handles and private backups.
 *
 * INDEX
 *   supportsBrowserSaveFolder   whether showDirectoryPicker is available
 *   pickSaveFolder              choose a separate destination directory
 *   requestSaveFolderPermission ask to read/write a remembered directory handle
 *   rememberedSaveFolder        load the separate folder handle from browser storage
 *   rememberSaveFolder          store the separate folder handle
 *   sweepBrowserSaveBackups     remove leftover private backups at editor start
 *   installBrowserSaveCleanup   best-effort cleanup when leaving the page
 *   browserSaveFiles            plan exact file bytes for one draft and mode
 *   saveBrowserAsset            conflict-safe write with per-session undo stack
 *   undoBrowserAsset            restore/delete files from the last browser save
 *   getBrowserSaveZipFiles      detached files for the ZIP fallback
 */
import { encodeCompanionBytes } from "../runtime/companion-encode.js";
import { supportsFolderAccess } from "./browser-library.js";
import { sha256Hex } from "./content-hash.js";
import { spineSavePaths } from "./spine-save-paths.js";

const DB = "spinal-board-browser-save";
const VERSION = 1;
const STORES = ["backups", "destinations"];
const lastWritten = new WeakMap();
const histories = new Map();
let cleanupInstalled = false;
let backupSeq = 0;

/** In: none. Out: whether File System Access folder writing is available.
 * Why: browsers without it fall back to a downloadable ZIP of the edited files. */
export function supportsBrowserSaveFolder() {
  return supportsFolderAccess();
}

/** In: none. Out: Promise<FileSystemDirectoryHandle | null>.
 * Why: separate-folder saves need a user-granted destination directory. */
export async function pickSaveFolder() {
  if (!supportsBrowserSaveFolder()) return null;
  try {
    return await window.showDirectoryPicker({ id: "spinal-board-save", mode: "readwrite" });
  } catch (error) {
    if (error?.name === "AbortError") return null;
    throw error;
  }
}

/** In: directory handle and whether to prompt for permission.
 * Out: Promise<"granted"|"prompt"|"denied">.
 * Why: a remembered handle can be reused only after the user grants write access again. */
export async function requestSaveFolderPermission(handle, { request = false } = {}) {
  const options = { mode: "readwrite" };
  if (request && typeof handle.requestPermission === "function") return handle.requestPermission(options);
  if (typeof handle.queryPermission === "function") return handle.queryPermission(options);
  return "granted";
}

/** In: none. Out: Promise<FileSystemDirectoryHandle | null> from browser-private storage.
 * Why: the chosen separate folder is remembered, and can still be changed. */
export async function rememberedSaveFolder() {
  const value = await withStore("readonly", "destinations", (store) => store.get("separate"));
  return value?.handle ?? null;
}

/** In: directory handle or null. Out: Promise<void>.
 * Why: remember the separate folder selection in IndexedDB without copying files. */
export async function rememberSaveFolder(handle) {
  await withStore("readwrite", "destinations", (store) =>
    handle ? store.put({ handle }, "separate") : store.delete("separate"));
}

/** In: none. Out: Promise<void>; removes all private browser backups.
 * Why: backups are session-only and must not linger after leaving the editor. */
export async function sweepBrowserSaveBackups() {
  await withStore("readwrite", "backups", (store) => store.clear());
}

/** In: none. Out: none.
 * Why: attempt cleanup on unload; a later editor start sweeps anything still present. */
export function installBrowserSaveCleanup() {
  if (cleanupInstalled) return;
  cleanupInstalled = true;
  window.addEventListener("pagehide", () => { sweepBrowserSaveBackups().catch(() => {}); });
}

/** In: save payload, mode ("inplace"|"separate") and current browser assets map.
 * Out: Promise<{ targetPath, files: Map<string, Blob> }> with detached exact bytes.
 * Why: browser folder writes and the ZIP fallback share one dependency plan. */
export async function browserSaveFiles({ payload, mode, assets }) {
  if (payload.kind === "png") {
    const path = relativeAssetPath(payload.url);
    if (!path || !/\.png$/i.test(path) || !payload.blob) throw new Error("Invalid PNG save target");
    return { targetPath: path, files: new Map([[path, payload.blob]]) };
  }
  if (payload.kind !== "spine") throw new Error("Unsupported asset kind");
  const { skel, atlas } = payload.asset || {};
  const skeleton = relativeAssetPath(skel);
  const atlasPath = relativeAssetPath(atlas);
  const existingCompanion = payload.asset?.companion ? relativeAssetPath(payload.asset.companion) : undefined;
  if (!skeleton || !atlasPath || (payload.asset?.companion && !existingCompanion)) {
    throw new Error("Invalid Spine save target");
  }
  const atlasFile = await assets?.get?.(atlasPath);
  if (!atlasFile) throw new Error("The atlas file is not available in the current browser library");
  const atlasText = await atlasFile.slice(0, 2 * 1024 * 1024).text();
  const plan = spineSavePaths({ skel: skeleton, atlas: atlasPath, companion: existingCompanion }, atlasText);
  if (!plan) throw new Error("The atlas does not identify a safe exact file set");
  const companionBytes = encodeCompanionBytes(payload.companion);
  if (!companionBytes) throw new Error("The companion draft is invalid");
  const files = new Map();
  if (mode === "separate") {
    for (const path of [plan.skeleton, plan.atlas, ...plan.textures]) {
      const blob = await assets?.get?.(path);
      if (!blob) throw new Error(`Missing required dependency: ${path}`);
      files.set(path, blob);
    }
  } else {
    // In-place companion saves validate all exact dependencies before touching files.
    for (const path of [plan.skeleton, plan.atlas, ...plan.textures]) {
      if (!(await assets?.get?.(path))) throw new Error(`Missing required dependency: ${path}`);
    }
  }
  files.set(plan.companion, new Blob([companionBytes], { type: "application/json" }));
  return { targetPath: plan.companion, files };
}

/** In: payload from the shared configurer, mode and root directory handle.
 * Out: Promise<{ key, targetPath, targetHash, written, unchanged }>.
 * Why: writes are backed up privately, verified against external changes, and undoable. */
export async function saveBrowserAsset({ payload, mode, rootHandle, assets }) {
  if (!rootHandle) throw new Error("Choose a destination folder first");
  const { targetPath, files } = await browserSaveFiles({ payload, mode, assets });
  const key = makeKey(rootHandle, mode, targetPath, payload);
  const written = [];
  const unchanged = [];
  const entries = [];
  let targetHash = null;
  let targetPreviousHash = null;
  try {
    for (const [path, blob] of files) {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const desiredHash = await sha256Hex(bytes);
      if (path === targetPath) {
        targetHash = desiredHash;
        targetPreviousHash = null;
      }
      const existing = await readFile(rootHandle, path);
      const existingHash = existing ? await sha256Hex(new Uint8Array(await existing.file.arrayBuffer())) : null;
      if (path === targetPath) targetPreviousHash = existingHash;
      const priorWrittenHash = lastWrittenFor(rootHandle).get(path);
      if (existingHash === desiredHash) {
        unchanged.push(path);
        recordLastWritten(rootHandle, path, desiredHash);
        continue;
      }
      if (!canWritePath({ mode, path, targetPath, existingHash, priorWrittenHash, baseHash: payload.baseHash })) {
        throw new Error(`File changed outside the editor: ${path}`);
      }
      let backupId = null;
      if (existing) {
        backupId = `backup-${Date.now()}-${++backupSeq}`;
        await putBackup({ id: backupId, path, blob: existing.file });
      }
      try {
        await writeFile(rootHandle, path, blob);
      } catch (error) {
        if (existing) await writeBlobSafely(rootHandle, path, existing.file).catch(() => {});
        if (backupId) await deleteBackup(backupId).catch(() => {});
        throw error;
      }
      entries.push({ path, priorBlob: existing ? existing.file : null, backupId,
        priorHash: existingHash, postHash: desiredHash, priorTargetHash: path === targetPath ? existingHash : undefined });
      recordLastWritten(rootHandle, path, desiredHash);
      written.push(path);
    }
    const entry = { key, targetPath, targetHash: targetHash ?? payload.baseHash ?? null,
      previousTargetHash: targetPreviousHash, files: entries };
    const stack = histories.get(key) || [];
    stack.push(entry);
    histories.set(key, stack);
    return { key, targetPath, targetHash: entry.targetHash, written, unchanged };
  } catch (error) {
    await rollbackEntries(rootHandle, entries).catch(() => {});
    throw error;
  }
}

/** In: key returned by saveBrowserAsset. Out: Promise<{ key, targetPath, targetHash, canUndo }>.
 * Why: restores or removes only files whose bytes still match the save being undone. */
export async function undoBrowserAsset({ key, rootHandle }) {
  const stack = histories.get(key);
  if (!stack?.length) throw new Error("Nothing to undo for this asset");
  const entry = stack[stack.length - 1];
  const root = rootHandle;
  for (const file of entry.files) {
    const current = await readFile(root, file.path);
    const currentHash = current ? await sha256Hex(new Uint8Array(await current.file.arrayBuffer())) : null;
    if (currentHash !== file.postHash) throw new Error(`File changed outside the editor: ${file.path}`);
  }
  for (const file of [...entry.files].reverse()) {
    if (file.backupId) await writeBlobSafely(root, file.path, await getBackup(file.backupId));
    else await removeFile(root, file.path);
    if (file.priorHash == null) lastWrittenFor(root).delete(file.path);
    else recordLastWritten(root, file.path, file.priorHash);
    if (file.backupId) await deleteBackup(file.backupId).catch(() => {});
  }
  stack.pop();
  if (!stack.length) histories.delete(key);
  return { key, targetPath: entry.targetPath, targetHash: entry.previousTargetHash ?? null, canUndo: stack.length > 0 };
}

/** In: payload and mode; Out: Promise<Map<string, Blob>> for a ZIP fallback.
 * Why: browsers without folder write access still save edited files as a download. */
export async function getBrowserSaveZipFiles({ payload, assets }) {
  const { files } = await browserSaveFiles({ payload, mode: "separate", assets });
  return files;
}

/** In: untrusted logical asset URL. Out: safe provider-relative path or null.
 * Why: handles must only traverse paths inside the chosen directory. */
function relativeAssetPath(url) {
  if (typeof url !== "string" || !url) return null;
  let path = url.replace(/^\/+/, "");
  if (path.startsWith("library/")) path = path.slice("library/".length);
  if (!path || path.includes("\\") || path.includes(":") || /[\x00-\x1f\x7f]/.test(path)) return null;
  const parts = path.split("/");
  if (parts.some((part) => !part || part === "." || part === "..")) return null;
  return parts.join("/");
}

/** In: save context. Out: whether overwriting this path is allowed.
 * Why: in-place edits must match the loaded baseline or our own previous write. */
function canWritePath({ mode, path, targetPath, existingHash, priorWrittenHash, baseHash }) {
  if (existingHash === priorWrittenHash) return true;
  if (mode === "inplace" && path === targetPath) return existingHash === baseHash;
  return existingHash === null;
}

/** In: root handle, mode, target path and payload. Out: stable history key.
 * Why: repeated saves and undo must address the same asset/destination in this session. */
function makeKey(rootHandle, mode, targetPath, payload) {
  return `${mode}|${rootHandle?.name ?? ""}|${targetPath}|${payload.url ?? payload.asset?.skel ?? ""}`;
}

/** In: root handle. Out: this session's per-path last-written map.
 * Why: a remembered folder may be updated without treating our own save as a conflict. */
function lastWrittenFor(handle) {
  let map = lastWritten.get(handle);
  if (!map) lastWritten.set(handle, map = new Map());
  return map;
}

/** In: root handle, path and hash. Out: none. */
function recordLastWritten(handle, path, hash) {
  lastWrittenFor(handle).set(path, hash);
}

/** In: root handle and relative path. Out: { handle, file } or null. */
async function readFile(root, path) {
  try {
    const dir = await parentDirectory(root, path, false);
    const handle = await dir.getFileHandle(path.split("/").pop());
    return { handle, file: await handle.getFile() };
  } catch (error) {
    if (error?.name === "NotFoundError") return null;
    throw error;
  }
}

/** In: root handle, path and blob. Out: Promise<void> writing inside the selected root. */
async function writeFile(root, path, blob) {
  const dir = await parentDirectory(root, path, true);
  const handle = await dir.getFileHandle(path.split("/").pop(), { create: true });
  const writable = await handle.createWritable();
  try {
    await writable.write(blob);
  } finally {
    await writable.close();
  }
}

/** In: root handle, path and prior blob. Out: Promise<void> restoring a backup. */
async function writeBlobSafely(root, path, blob) {
  await writeFile(root, path, blob);
}

/** In: root handle and path. Out: Promise<void> removing a file if it exists. */
async function removeFile(root, path) {
  try {
    const dir = await parentDirectory(root, path, false);
    await dir.removeEntry(path.split("/").pop());
  } catch (error) {
    if (error?.name !== "NotFoundError") throw error;
  }
}

/** In: root handle, path and create flag. Out: parent directory handle.
 * Why: every segment must be navigated as a directory inside the user-granted root. */
async function parentDirectory(root, path, create) {
  const parts = path.split("/");
  let dir = root;
  for (const part of parts.slice(0, -1)) {
    if (!part || part === "." || part === "..") throw new Error("Unsafe save path");
    dir = await dir.getDirectoryHandle(part, { create });
  }
  return dir;
}

/** In: root handle, entries. Out: Promise<void> rolling back a partial write. */
async function rollbackEntries(root, entries) {
  for (const entry of [...entries].reverse()) {
    if (entry.priorBlob) await writeBlobSafely(root, entry.path, entry.priorBlob);
    else await removeFile(root, entry.path);
    if (entry.backupId) await deleteBackup(entry.backupId);
  }
}

/** In: IndexedDB mode/store and operation. Out: promise of request result.
 * Why: private backups and remembered destinations live only in browser-private storage. */
function withStore(mode, storeName, operation) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of STORES) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name);
    };
    request.onerror = () => reject(request.error || new Error("Browser save storage is unavailable"));
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction(storeName, mode);
      const req = operation(tx.objectStore(storeName));
      tx.oncomplete = () => { db.close(); resolve(req?.result); };
      tx.onerror = () => { db.close(); reject(tx.error || new Error("Browser save storage failed")); };
      tx.onabort = () => { db.close(); reject(tx.error || new Error("Browser save storage aborted")); };
    };
  });
}

/** In: backup record. Out: Promise<void>. */
function putBackup(record) {
  return withStore("readwrite", "backups", (store) => store.put(record, record.id));
}

/** In: backup id. Out: Promise<Blob> or reject when missing. */
async function getBackup(id) {
  const record = await withStore("readonly", "backups", (store) => store.get(id));
  if (!record) throw new Error("Backup is unavailable");
  return record.blob;
}

/** In: backup id. Out: Promise<void>. */
function deleteBackup(id) {
  return withStore("readwrite", "backups", (store) => store.delete(id));
}
