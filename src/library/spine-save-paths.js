/** spine-save-paths.js: plan the exact referenced files for saving an edited Spine variant. */
import { atlasPageNames } from "./atlas-page-names.js";

/** In: one provider-relative skeleton and atlas entry and the decoded atlas text.
 * Out: { skeleton, atlas, textures, companion } or null when an exact plan cannot be made.
 * Why: a save copies one variant and its texture pages, never unreferenced siblings.
 * Path names are not URL-decoded; the host must still check canonical containment and existence. */
export function spineSavePaths(variant, atlasText) {
  const { skel, atlas, companion } = variant ?? {};
  const skeleton = cleanPath(skel);
  const atlasPath = cleanPath(atlas);
  if (!skeleton || !atlasPath || /\.spinal\.json$/i.test(skeleton)
    || !/\.(?:skel|json)$/i.test(skeleton) || !/\.atlas$/i.test(atlasPath)) return null;
  const companionPath = skeleton.replace(/\.(?:skel|json)$/i, ".spinal.json");
  if (companion !== undefined && cleanPath(companion) !== companionPath) return null;
  const atlasFolder = atlasPath.split("/").slice(0, -1);
  const pages = atlasPageNames(atlasText);
  if (!pages.length) return null;

  const textures = [];
  const primary = new Set([skeleton, atlasPath, companionPath].map(collisionKey));
  if (primary.size !== 3) return null;
  const byKey = new Map();
  for (const page of pages) {
    const path = resolvePage(atlasFolder, page);
    if (!path) return null;
    const key = collisionKey(path);
    if (primary.has(key) || (byKey.has(key) && byKey.get(key) !== path)) return null;
    if (!byKey.has(key)) {
      byKey.set(key, path);
      textures.push(path);
    }
  }
  return distinctTree([skeleton, atlasPath, companionPath, ...textures])
    ? { skeleton, atlas: atlasPath, textures, companion: companionPath } : null;
}

/** In: provider relative asset name. Out: unchanged canonical logical path or null.
 * Why: a save plan must not reinterpret a caller-controlled skeleton, atlas or destination name. */
function cleanPath(path) {
  if (!plainPath(path) || path.split("/").some((part) => !portableSegment(part))) return null;
  return path;
}

/** In: atlas parent segments and a raw page name. Out: relative path or null outside the provider root.
 * Why: Spine can share texture pages with a neighboring folder, but never outside the granted root. */
function resolvePage(parent, page) {
  if (!plainPath(page)) return null;
  const path = [...parent];
  for (const part of page.split("/")) {
    if (!part) return null;
    if (part === ".") continue;
    if (part === "..") {
      if (!path.length) return null;
      path.pop();
    } else {
      if (!portableSegment(part)) return null;
      path.push(part);
    }
  }
  return path.join("/") || null;
}

/** In: an untrusted path string. Out: boolean for a relative, portable path syntax.
 * Why: absolute, device and native separator interpretations are not portable across hosts. */
function plainPath(path) {
  return typeof path === "string" && path.length > 0 && !path.startsWith("/") && !/[\\:\x00-\x1f\x7f]/.test(path);
}

/** In: path segment. Out: whether Windows and POSIX can use it without renaming or aliasing a device.
 * Why: outputs must be safe to unpack or move to the desktop app on either platform. */
function portableSegment(part) {
  return !!part && !/[<>"|?*]|[ .]$/u.test(part)
    && !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])$/iu.test(part.split(".")[0].trimEnd());
}

/** In: a portable relative path. Out: normalized comparison key, not a file locator.
 * Why: do not produce outputs that could alias after transfer to a case-insensitive filesystem. */
function collisionKey(path) {
  return path.normalize("NFC").toUpperCase();
}

/** In: all planned relative file paths. Out: true if neither their files nor their directories alias.
 * Why: portable archives must not turn a file into a directory or conflate two folder spellings. */
function distinctTree(paths) {
  const entries = new Map();
  for (const path of paths) {
    const parts = path.split("/");
    for (let i = 1; i <= parts.length; i++) {
      const full = parts.slice(0, i).join("/");
      const key = collisionKey(full);
      const file = i === parts.length;
      const known = entries.get(key);
      if (known && (known.full !== full || known.file !== file)) return false;
      entries.set(key, { full, file });
    }
  }
  return true;
}
