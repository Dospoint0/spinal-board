/**
 * asset-source.js: resolve desktop/export URLs and browser-selected local files.
 *
 * INDEX
 *   setLocalAssetSource   replace the local file map and revoke cached URLs
 *   assetUrl              resolve a path or throw for a missing local file
 *   normalizeAssetPath    normalize separators and relative segments
 */
import { RuntimeLoadError } from "./load-error.js";

let source = null;
const urls = new Map();

export function setLocalAssetSource(assets) {
  for (const url of urls.values()) URL.revokeObjectURL(url);
  urls.clear();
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
  }
  return urls.get(key);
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
