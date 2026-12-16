/**
 * asset-source.js: resolve desktop/export URLs and browser-selected local files.
 *
 * INDEX
 *   setLocalAssetSource   replace the local file map and revoke cached URLs
 *   assetUrl              resolve a path or throw for a missing local file
 *   freshAssetUrl         internal (runtime only): like assetUrl, but never a cached copy (B-063)
 *   normalizeAssetPath    normalize separators and relative segments
 */
import { RuntimeLoadError } from "./load-error.js";

let source = null;
const urls = new Map();
const urlBlobs = new Map(); // key -> the File / Blob its cached URL reads
let freshSeq = 0;

export function setLocalAssetSource(assets) {
  for (const url of urls.values()) URL.revokeObjectURL(url);
  urls.clear();
  urlBlobs.clear();
  source = assets;
}

/**
 * In:   logical asset path or URL.
 * Out:  original URL or a cached blob URL; throws a typed error for a missing local file.
 * Why:  the static editor cannot fetch browser-selected library files by HTTP.
 */
export function assetUrl(path) {
  if (!source || !path?.startsWith("library/")) return path;
  const key = normalizeAssetPath(path.slice("library/".length));
  if (!urls.has(key)) {
    const blob = source.get(key);
    if (!blob) throw new RuntimeLoadError({ errorCode: "libraryFileMissing", path });
    urls.set(key, URL.createObjectURL(blob));
    urlBlobs.set(key, blob);
  }
  return urls.get(key);
}

/**
 * In:   logical asset path or URL.
 * Out:  a URL that reads the file's current bytes: a blob URL of the File now in the local file map,
 *       or the URL with a cache-busting query (blob: and data: URLs are returned as they are).
 * Why:  B-063: after an in-place save the browser's image cache, or a blob URL of the replaced
 *       File snapshot, still holds the pre-save bytes.
 * Side effects / errors: revokes a cached blob URL whose File the map no longer holds; throws like assetUrl.
 */
export function freshAssetUrl(path) {
  if (source && path?.startsWith("library/")) {
    const key = normalizeAssetPath(path.slice("library/".length));
    // Keep a URL made from the current File: sibling reloads may be reading it right now.
    if (urls.has(key) && urlBlobs.get(key) !== source.get(key)) {
      URL.revokeObjectURL(urls.get(key));
      urls.delete(key);
      urlBlobs.delete(key);
    }
    return assetUrl(path);
  }
  if (typeof path !== "string" || /^(?:blob|data):/i.test(path)) return path;
  return `${path}${path.includes("?") ? "&" : "?"}fresh=${Date.now().toString(36)}-${++freshSeq}`;
}

export function normalizeAssetPath(input) {
  const parts = [];
  for (const part of String(input).replaceAll("\\", "/").split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!parts.length) return null;
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  return parts.join("/");
}
