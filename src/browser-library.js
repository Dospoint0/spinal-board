import { createLibraryScanner } from "./library-scan.js";
import { normalizeAssetPath } from "./asset-source.js";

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

export const readBrowserLibrary = () => libraryTransaction("readonly", (store) => store.get("selected"));
export const saveBrowserLibrary = (record) => libraryTransaction("readwrite", (store) =>
  record ? store.put(record, "selected") : store.delete("selected"));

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
    }
  }
  return { ...result, root: record.name, assets: { get: (path) => entries.get(normalizeAssetPath(path)), paths: () => entries.keys() } };
}
