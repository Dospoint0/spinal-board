// Desktop and exported wallpapers use normal URLs. The static editor supplies
// selected local files at the same logical paths, without an HTTP request.
let source = null;
const urls = new Map();

export function setLocalAssetSource(assets) {
  for (const url of urls.values()) URL.revokeObjectURL(url);
  urls.clear();
  source = assets;
}

export function assetUrl(path) {
  if (!source || !path?.startsWith("library/")) return path;
  const key = normalizeAssetPath(path.slice("library/".length));
  if (!urls.has(key)) {
    const blob = source.get(key);
    if (!blob) throw new Error(`Missing library file: ${path}`);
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
