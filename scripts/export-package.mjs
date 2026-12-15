#!/usr/bin/env node
/**
 * export-package.mjs — builds ONE self-contained interactive wallpaper folder
 * usable by Wallpaper Engine and Octos out of the box, and by Lively via its
 * own import (Lively writes its LivelyInfo.json itself when a wallpaper folder
 * is added, so none is generated here).
 *
 * The output package is fully offline and static:
 *   - index.html is the canonical entry (the scene — sprites, layers,
 *     background, audio volume — is baked into it as inline JSON): no
 *     localStorage, IndexedDB, dynamic manifest or network in the result;
 *   - only the referenced content files are copied (never the whole library),
 *     with their tab-relative URLs remapped into the package:
 *       assets/…   all non-audio asset files (skeletons, atlases, textures,
 *                  media, whole Live2D model folders)
 *       audio/…    per-asset audio files
 *   - the wallpaper runtime is the esbuild template bundle (prefer
 *     dist/template-static/wallpaper.js) with vendored Spine runtimes selected
 *     from the packaged sprite registry;
 *   - cubism/ ships EMPTY with instructions (the licensed Cubism runtime is
 *     user-provided, never distributed) — Live2D sprites degrade gracefully;
 *   - one folder, the managers' metadata, all pointing at index.html:
 *       project.json — Wallpaper Engine (type "web", file "index.html")
 *       octos.json   — Octos (entry "index.html")
 *     plus a ready <name>.zip of the folder (Octos installs from .zip).
 *
 * The dev server exposes this as POST /api/export (see serve.mjs); the module
 * is also usable standalone.
 *
 * INDEX
 *   envDir                 resolve a path override or use a repo-relative fallback
 *   exportRootDir          resolve the configured export root
 *   isAudioPath            check an asset path's extension
 *   sanitizeSceneName      make a scene name safe as a folder name
 *   remapUrl               map a library URL into assets/ or audio/
 *   isDir                  check if a filesystem path is a directory
 *   atlasPages             read texture page names from a Spine atlas
 *   copyTree               copy a directory tree, skipping hidden entries
 *   selectSpineRuntimes    select runtime basenames from the packaged registry
 *   readCompanionFile      read and validate the exact bytes that can ship
 *   buildPackage           build and archive an offline wallpaper folder
 *     queueCompanion       copy a usable companion or record why it was omitted
 *     queueCopy            copy one file and deduplicate its destination
 *     queueFolderFiles     copy top-level files beside a library asset
 *     planCharacter       register a sprite's character and copy its assets
 *     treeBytes            total the non-hidden files in a directory tree
 *   createZipOfDir         archive a folder's contents with the platform tool
 *     q                    quote a path for PowerShell
 *   runTool                run an archive command and collect output
 *   countFiles             count files recursively in the export
 *   escapeHtml             escape HTML text for the title
 *   openInFileManager      request a folder open with the host file manager
 */
import {
  closeSync,
  constants,
  copyFileSync,
  existsSync,
  fstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { spawn } from "node:child_process";
import { extname, join, normalize, dirname, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { scanContentRoot } from "./scan-assets.mjs";
import { bundledWallpaperAsset } from "../src/library/bundled-library.js";
import { bubbleFontFiles, EXPORT_FONT_DIR } from "../src/runtime/bubble-config.js";
import { COMPANION_LIMITS, readCompanionBytes } from "../src/runtime/companion-format.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));

/**
 * Resolve an LWPG_* path override. path.join does NOT reset when the second
 * segment is absolute (an absolute override silently became <ROOT>/<abs>);
 * honour absolute values verbatim instead, exactly as the packaged Electron
 * app needs when it points content/exports at Documents\SpinalBoard\….
 */
function envDir(name, fallback) {
  const v = process.env[name];
  return v && v.trim() ? (isAbsolute(v) ? v : join(ROOT, v)) : join(ROOT, fallback);
}

export const CONTENT_DIR = envDir("LWPG_CONTENT", "content");

/** Export root: env LWPG_EXPORTS, else <repo>/exports (git-ignored). */
export function exportRootDir() {
  return envDir("LWPG_EXPORTS", "exports");
}

const AUDIO_EXTS = new Set([".wav", ".mp3", ".ogg", ".m4a"]);
const URL_KINDS = new Set(["image", "video", "gif", "live2d"]);
const MEDIA_SPINE_RUNTIME = "spine-4.1.56";
const ALL_SPINE_RUNTIMES = [
  "spine-3.7.94",
  "spine-3.8.95",
  "spine-4.0.31",
  MEDIA_SPINE_RUNTIME,
  "spine-4.2.120",
];

export const isAudioPath = (p) =>
  AUDIO_EXTS.has(extname(String(p).split("?")[0]).toLowerCase());

/** A filesystem-safe, readable folder name for a scene. */
export function sanitizeSceneName(name) {
  let s = String(name || "scene")
    .trim()
    .replace(/[^A-Za-z0-9_. -]+/g, "-")
    .replace(/[ ]+/g, " ")
    .trim()
    .slice(0, 60);
  s = s.replace(/^[^A-Za-z0-9]+/, ""); // never start with a dot/dash
  return s || "scene";
}

/** Content-relative URL -> package-relative path (assets/… or audio/…). */
function remapUrl(url) {
  const clean = String(url || "").replace(/^\/+/, "");
  return isAudioPath(clean) ? `audio/${clean}` : `assets/${clean}`;
}

const isDir = (p) => statSync(p).isDirectory();

/**
 * Texture page file names listed in a Spine .atlas: a page header is a line
 * naming an image file (no "key: value" pair). Works for the 3.x and 4.x
 * atlas formats; returns [] when the file cannot be read.
 */
function atlasPages(atlasPath) {
  let text;
  try {
    text = readFileSync(atlasPath, "utf8");
  } catch {
    return [];
  }
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.includes(":") && /\.(png|jpe?g|webp|ktx2?|basis)$/i.test(l));
}

/** Copy a Live2D folder tree; hide dotfiles and leave Spine companions to validation. */
function copyTree(srcDir, destDir) {
  mkdirSync(destDir, { recursive: true });
  for (const f of readdirSync(srcDir)) {
    if (f.startsWith(".") || /\.spinal\.json$/i.test(f)) continue;
    const s = join(srcDir, f);
    if (isDir(s)) copyTree(s, join(destDir, f));
    else copyFileSync(s, join(destDir, f));
  }
}

/**
 * In: packaged character entries, after unresolvable sprites are dropped.
 * Out: basenames shared by runtime copies and HTML tags, or [] for no sprites.
 * Why: Spine loads by skeleton version; media and Live2D compositing use Spine 4.1.56.
 */
function selectSpineRuntimes(characters) {
  if (characters.some(({ kind }) => kind === "spine")) return ALL_SPINE_RUNTIMES;
  return characters.length ? [MEDIA_SPINE_RUNTIME] : [];
}

/**
 * In: absolute path of a companion from the library scan.
 * Out: { bytes, reason }; bytes is the usable file snapshot or null.
 * Why: bound reads and validate the very bytes that go into the package, even if the file changes.
 * Side effects / errors: reads a regular file; unreadable files return a reason code.
 */
function readCompanionFile(path) {
  try {
    const fd = openSync(path, constants.O_RDONLY | (constants.O_NONBLOCK ?? 0));
    try {
      const stat = fstatSync(fd);
      if (!stat.isFile()) return { bytes: null, reason: "companionReadFailed" };
      if (stat.size > COMPANION_LIMITS.maxBytes) return { bytes: null, reason: "companionTooLarge" };
      const buffer = Buffer.allocUnsafe(stat.size + 1);
      let size = 0;
      while (size < buffer.length) {
        const read = readSync(fd, buffer, size, buffer.length - size, null);
        if (!read) break;
        size += read;
      }
      if (size !== stat.size) return { bytes: null, reason: "companionReadFailed" };
      const bytes = buffer.subarray(0, size);
      const { reason } = readCompanionBytes(bytes);
      return { bytes: reason ? null : bytes, reason };
    } finally {
      closeSync(fd);
    }
  } catch {
    return { bytes: null, reason: "companionReadFailed" };
  }
}

/**
 * In: scene name, editor state, optional bgFile ({ ext, data: Buffer, video }), contentDir and exportDir.
 * Out: promise of { ok, name, folder, path, zip, files, bytes, zipBytes, sprites, omittedCompanions }.
 *      omittedCompanions holds { path, reason } records for excluded files.
 * Why: the server and Electron need one offline package that wallpaper managers can import.
 * Side effects / errors: replaces the named folder and ZIP; rejects on invalid scene or packaging errors.
 */
export async function buildPackage(opts) {
  const { name, scene, bgFile = null } = opts;
  const contentDir = opts.contentDir || CONTENT_DIR;
  const exportDir = opts.exportDir || exportRootDir();
  if (!scene || !Array.isArray(scene.sprites)) {
    throw new Error("export needs a scene state with a sprites array");
  }
  const { characters } = scanContentRoot(contentDir);
  const byId = new Map(characters.map((c) => [c.id, c]));

  const folderName = sanitizeSceneName(name);
  const folder = join(exportDir, folderName);
  rmSync(folder, { recursive: true, force: true });
  const dirs = ["assets", "audio", "runtime", "cubism"];
  for (const d of dirs) mkdirSync(join(folder, d), { recursive: true });

  const copied = new Map(); // absolute library source or fixed bundle path -> package dest path
  const registry = new Map(); // charId -> packaged entry
  const omittedCompanions = new Map();
  let bytes = 0;

  /** In: an optional content-relative companion path from the library scan.
   * Out: archive path or null; records omitted path and reason for the caller.
   * Why: a bad companion must not remove or prevent exporting a playable skeleton. */
  const queueCompanion = (path) => {
    if (!path || omittedCompanions.has(path)) return null;
    const absSrc = join(contentDir, path);
    if (copied.has(absSrc)) return copied.get(absSrc);
    const result = readCompanionFile(absSrc);
    if (result.reason) {
      omittedCompanions.set(path, { path, reason: result.reason });
      return null;
    }
    const rel = remapUrl(path);
    const dest = join(folder, rel);
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, result.bytes);
    bytes += result.bytes.length;
    copied.set(absSrc, rel);
    return rel;
  };

  const queueCopy = (absSrc, packagePath) => {
    if (!existsSync(absSrc)) return null;
    const key = packagePath ?? absSrc;
    if (copied.has(key)) return copied.get(key);
    const rel = packagePath ?? remapUrl(normalize(absSrc).slice(normalize(contentDir).length + 1).split("\\").join("/"));
    const dest = join(folder, rel);
    mkdirSync(dirname(dest), { recursive: true });
    copyFileSync(absSrc, dest);
    bytes += statSync(absSrc).size;
    copied.set(key, rel);
    return rel;
  };

  /** Copy top-level fallback files beside a Spine asset, excluding audio and unvalidated companions. */
  const queueFolderFiles = (relUrl) => {
    const fsDir = join(contentDir, dirname(relUrl));
    if (!existsSync(fsDir)) return [];
    const out = [];
    for (const f of readdirSync(fsDir)) {
      if (f.startsWith(".")) continue;
      const abs = join(fsDir, f);
      if (isDir(abs)) continue;
      if (isAudioPath(f) || /\.spinal\.json$/i.test(f)) continue;
      const dest = queueCopy(abs);
      if (dest) out.push(dest);
    }
    return out;
  };

  /**
   * In: one scene sprite.
   * Out: a packaged character entry or null if unresolved; a Spine variant keeps
   *   its `companion` URL when the library had one.
   * Why: deduplicate shared assets and bake the URLs the exported viewer will use.
   * Side effects / errors: copies assets and adds resolved entries to the registry.
   */
  const planCharacter = (sprite) => {
    const id = sprite.characterId;
    if (registry.has(id)) return registry.get(id);
    const bundled = bundledWallpaperAsset(id);
    if (bundled) {
      for (const { source, destination } of bundled.files) {
        if (!queueCopy(join(ROOT, source), destination)) {
          throw new Error(`Missing bundled wallpaper export resource ${source}`);
        }
      }
      const entry = { ...bundled.entry, audio: [] };
      registry.set(id, entry);
      return entry;
    }
    const char = byId.get(id);
    if (!char) return null;

    const kind = URL_KINDS.has(char.kind) ? char.kind : "spine";
    let entry;

    if (kind === "spine") {
      const variant =
        char.variants && sprite.variant && char.variants[sprite.variant]
          ? sprite.variant
          : char.variants
            ? Object.keys(char.variants).find((v) => v === "normal") ?? Object.keys(char.variants)[0]
            : "normal";
      const v = char.variants?.[variant];
      if (!v) return null;
      const skel = queueCopy(join(contentDir, v.skel));
      const atlas = queueCopy(join(contentDir, v.atlas));
      // Texture pages named by the atlas (a folder may hold many skeletons,
      // so copying the whole folder would drag them all along). Atlases
      // whose pages cannot be read fall back to every non-audio sibling.
      const pages = atlasPages(join(contentDir, v.atlas));
      const copiedPages = pages.map((p) => queueCopy(join(contentDir, dirname(v.atlas), p))).filter(Boolean);
      if (!copiedPages.length) queueFolderFiles(v.skel);
      const audio = (char.audio || [])
        .map((u) => queueCopy(join(contentDir, u)))
        .filter(Boolean);
      const companion = queueCompanion(v.companion);
      const packaged = companion ? { skel, atlas, companion } : { skel, atlas };
      entry = { id, name: char.name, kind: "spine", variant, variants: { [variant]: packaged }, audio };
    } else if (kind === "live2d") {
      // Whole model folder (moc3, textures, motions, pose/physics, …) — a
      // model needs all of it. Live2D is experimental/unsupported; the
      // exported wallpaper degrades to a placeholder until the user supplies
      // the Cubism runtime into cubism/.
      const fsModel = join(contentDir, char.url);
      const modelDir = dirname(fsModel);
      copyTree(modelDir, join(folder, `assets/${dirname(char.url)}`));
      bytes += treeBytes(modelDir);
      const url = queueCopy(fsModel);
      const audio = (char.audio || [])
        .map((u) => queueCopy(join(contentDir, u)))
        .filter(Boolean);
      entry = { id, name: char.name, kind: "live2d", live2dVersion: char.live2dVersion ?? 3, url, audio };
    } else {
      const url = queueCopy(join(contentDir, char.url));
      const audio = (char.audio || [])
        .map((u) => queueCopy(join(contentDir, u)))
        .filter(Boolean);
      entry = { id, name: char.name, kind, url, audio };
    }
    registry.set(id, entry);
    return entry;
  };

  function treeBytes(dir) {
    let n = 0;
    for (const f of readdirSync(dir)) {
      if (f.startsWith(".")) continue;
      const p = join(dir, f);
      if (isDir(p)) n += treeBytes(p);
      else n += statSync(p).size;
    }
    return n;
  }

  // ---- Sprites: plan copies, prune unresolvable ones, remap snippets ----
  const sprites = [];
  for (const sprite of scene.sprites || []) {
    if (!sprite || !sprite.characterId) continue;
    const entry = planCharacter(sprite);
    if (!entry) continue;
    const copy = { ...sprite };
    if (bundledWallpaperAsset(copy.characterId)) copy.variant = entry.variant;
    // audioSnippet.file is a content-relative URL; remap it into the package
    // (snippet playback falls back to it when the file is no longer on the
    // sprite's manifest audio list).
    if (copy.audioSnippet && copy.audioSnippet.file) {
      // The editor's URLs carry the server's /library/ mount; strip it.
      const f = String(copy.audioSnippet.file).replace(/^\/+/, "").replace(/^library\//, "");
      if (existsSync(join(contentDir, f))) {
        copy.audioSnippet = { ...copy.audioSnippet, file: queueCopy(join(contentDir, f)) };
      }
    }
    sprites.push(copy);
  }

  // ---- Speech-bubble typefaces (OFL; licence texts travel with them) ----
  const fontFiles = bubbleFontFiles(sprites);
  if (fontFiles.length) mkdirSync(join(folder, EXPORT_FONT_DIR), { recursive: true });
  for (const font of fontFiles) {
    for (const file of [font.file, font.license]) {
      const src = join(ROOT, "assets", "fonts", file);
      copyFileSync(src, join(folder, EXPORT_FONT_DIR, file));
      bytes += statSync(src).size;
    }
  }

  // ---- Background -------------------------------------------------------
  const bgState = { ...(scene.bg || { mode: "transparent", color: "#000000" }) };
  if (bgFile && bgFile.data && bgFile.data.length && bgState.mode === "image") {
    const rel = `assets/bg.${String(bgFile.ext || "png").replace(/^\./, "")}`;
    writeFileSync(join(folder, rel), bgFile.data);
    bytes += bgFile.data.length;
    bgState.file = rel;
    bgState.video = !!bgFile.video;
  } else if (bgState.mode === "image") {
    // Editor has an image/video bg but no bytes reached the server — degrade
    // to the colour so the export never references a missing file.
    bgState.mode = "transparent";
  }

  // ---- Packaged scene --------------------------------------------------
  const baked = {
    name: folderName,
    characters: [...registry.values()],
    state: {
      ...scene,
      bg: bgState,
      sprites,
    },
  };

  // ---- Runtime --------------------------------------------------------
  const spineRuntimes = selectSpineRuntimes(baked.characters);
  for (const runtime of spineRuntimes) {
    const src = join(ROOT, "vendor", runtime, "spine-webgl.global.js");
    copyFileSync(src, join(folder, "runtime", `${runtime}.js`));
    bytes += statSync(src).size;
    const license = join(ROOT, "vendor", runtime, "LICENSE");
    if (existsSync(license)) {
      copyFileSync(license, join(folder, "runtime", `${runtime}.LICENSE.txt`));
      bytes += statSync(license).size;
    }
  }

  // ---- index.html (canonical entry, scene baked inline) ------------------
  // index.html is the ONE entry the managers load (Wallpaper Engine via
  // project.json.file, Octos via octos.json.entry or its index.html auto-
  // detection; Lively auto-detects the same folder on import and writes its
  // own LivelyInfo.json, so this package ships no Lively metadata file).
  // Relative wallpaper.js / runtime/* script paths stay unchanged.
  const scriptTags = spineRuntimes
    .map((runtime) => `  <script src="runtime/${runtime}.js"></script>`)
    .join("\n");
  // Escape '<' for the HTML script context without changing the parsed scene.
  const bakedJson = JSON.stringify(baked).replace(/</g, "\\u003c");
  bytes += bakedJson.length;
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(folderName)}</title>
  <link rel="stylesheet" href="style.css" />
${scriptTags}
</head>
<body class="wallpaper">
  <!--
    Exported wallpaper: fully offline and static. The scene below is baked
    in — the runtime never touches localStorage, IndexedDB, a manifest
    endpoint or the network. Live2D sprites degrade to a placeholder unless
    you place your licensed Cubism runtime under cubism/ (see cubism/README.md).
  -->
  <main id="stage">
    <canvas id="stage-canvas"></canvas>
  </main>
  <script id="lwpg-scene" type="application/json">${bakedJson}</script>
  <script type="module" src="wallpaper.js"></script>
</body>
</html>
`;
  writeFileSync(join(folder, "index.html"), html);

  // ---- wallpaper.js: the STATIC template bundle --------------------------
  // Exported packages ship dist/template-static/wallpaper.js (baked-scene-only
  // runtime: no manifest import, no storage, no URL override). Fall back to
  // the dev template if the static build is missing (stale dist/).
  const staticBundle = join(ROOT, "dist", "template-static", "wallpaper.js");
  const templateBundle = join(ROOT, "dist", "template", "wallpaper.js");
  const chosen = existsSync(staticBundle) ? staticBundle : templateBundle;
  if (!existsSync(chosen)) {
    throw new Error("missing dist/template(-static)/wallpaper.js — run `npm run build` first");
  }
  const bundleBytes = statSync(chosen).size;
  copyFileSync(chosen, join(folder, "wallpaper.js"));
  bytes += bundleBytes;

  // ---- style.css --------------------------------------------------------
  writeFileSync(join(folder, "style.css"), EXPORT_CSS);

  // ---- project.json (Wallpaper Engine web wallpaper) --------------------
  const project = {
    title: folderName,
    type: "web",
    file: "index.html",
    description: "Interactive live wallpaper exported by Spinal Board",
    tags: ["live", "animated"],
    contentrating: "Everyone",
    visibility: "private",
    general: {
      properties: {
        schemecolor: {
          order: 0,
          text: "ui_browse_properties_scheme_color",
          type: "color",
          value: "0 0 0 255",
        },
        fps: { order: 1, text: "fps", type: "int", value: 30, min: 10, max: 60 },
      },
    },
  };
  writeFileSync(join(folder, "project.json"), JSON.stringify(project, null, 2));

  // ---- LivelyInfo.json: intentionally NOT written -------------------------
  // Lively writes its own LivelyInfo.json (Type "web", FileName "index.html")
  // when a wallpaper folder is imported/added, so shipping one here is
  // redundant and can conflict with the copy Lively manages. The exported
  // folder is a plain index.html wallpaper and works in Lively unchanged.

  // ---- octos.json (Octos mod metadata) -----------------------------------
  // Octos mods are a folder with an (optional) octos.json; entry points at the
  // same index.html. Fields kept minimal per the V1 contract.
  const octos = {
    name: folderName,
    description: "Interactive live wallpaper exported by Spinal Board (click/hold + audio).",
    entry: "index.html",
    author: "Spinal Board",
    version: "1.0.0",
  };
  writeFileSync(join(folder, "octos.json"), JSON.stringify(octos, null, 2));

  // ---- cubism/ (empty + instructions; never the runtime) ----------------
  writeFileSync(
    join(folder, "cubism", "README.md"),
    [
      "# Cubism runtime (Live2D)",
      "",
      "This folder is intentionally EMPTY. Live2D/Cubism rendering is an",
      "experimental, unsupported feature and the licensed Cubism runtime is",
      "NEVER distributed with exported wallpapers.",
      "",
      "If this wallpaper contains Live2D (Cubism 3/4/5) models and you want them",
      "to animate, copy your licensed Cubism SDK for Web runtime here so this",
      "folder mirrors what the runtime expects (relative to index.html):",
      "",
      "  cubism/Core/live2dcubismcore.min.js",
      "  cubism/Framework/live2d.min.js",
      "  cubism/Shaders/WebGL/*",
      "",
      "Without it, all other sprite kinds still render and Live2D sprites show a",
      "non-fatal placeholder. Cubism 2 (model.json/.moc) models are not",
      "supported at all and were excluded from this package.",
      "",
    ].join("\n")
  );

  // ---- <name>.zip (ready for Octos install) -------------------------------
  // V1 locked decision: PowerShell Compress-Archive on Windows (zero new
  // dependency). Dev/test on POSIX uses the system `zip` tool instead; the
  // archive contains the folder CONTENTS at its root (what the managers'
  // importers expect).
  const files = countFiles(folder);
  const zipPath = `${folder}.zip`;
  rmSync(zipPath, { force: true });
  await createZipOfDir(folder, zipPath);

  return {
    ok: true,
    name: folderName,
    folder,
    path: normalize(folder).split("\\").join("/"),
    zip: normalize(zipPath).split("\\").join("/"),
    files,
    bytes,
    zipBytes: statSync(zipPath).size,
    sprites: sprites.length,
    omittedCompanions: [...omittedCompanions.values()],
  };
}

/**
 * Zip a folder's contents into zipPath.
 * - Windows (the packaged app): PowerShell Compress-Archive — zero new deps.
 * - POSIX (dev/test): the system `zip` tool.
 * @returns {Promise<string>} zipPath
 */
async function createZipOfDir(dir, zipPath) {
  if (process.platform === "win32") {
    const q = (p) => String(p).replace(/'/g, "''");
    const command =
      `Compress-Archive -Path '${q(join(dir, "*"))}' ` +
      `-DestinationPath '${q(zipPath)}' -CompressionLevel Optimal -Force`;
    await runTool("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", command]);
    return zipPath;
  }
  try {
    await runTool("zip", ["-qr", zipPath, "."], { cwd: dir });
  } catch (err) {
    if (err && err.code === "ENOENT") {
      throw new Error(
        "no zip tool available: install `zip` (POSIX dev/test) or export on Windows " +
          "(PowerShell Compress-Archive)"
      );
    }
    throw err;
  }
  return zipPath;
}

/** Spawn a tool and resolve when it exits 0; reject (with output) otherwise. */
function runTool(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { ...opts, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let errOut = "";
    child.stdout.on("data", (d) => (out += d));
    child.stderr.on("data", (d) => (errOut += d));
    child.on("error", reject);
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} failed (exit ${code}): ${(errOut || out).trim()}`));
    });
  });
}

function countFiles(dir) {
  let n = 0;
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (isDir(p)) n += countFiles(p);
    else n++;
  }
  return n;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])
  );
}

/** Best-effort open of a folder in the OS file manager (async, fire & forget). */
export function openInFileManager(absPath) {
  const platform = process.platform;
  const cmd =
    platform === "darwin"
      ? ["open", [absPath]]
      : platform === "win32"
        ? ["explorer.exe", [absPath]] // no cmd.exe parsing of "&", "^", … in names
        : ["xdg-open", [absPath]];
  try {
    const child = spawn(cmd[0], cmd[1], { detached: true, stdio: "ignore" });
    child.unref();
    return true;
  } catch {
    return false;
  }
}

/** Minimal stylesheet for the exported wallpaper (no editor chrome). */
const EXPORT_CSS = `/* Spinal Board — exported wallpaper */
* { margin: 0; padding: 0; box-sizing: border-box; }
html, body {
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: #000;
}
body.wallpaper #stage {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
}
body.wallpaper #stage video.bg-video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
body.wallpaper #stage-canvas {
  display: block;
  width: 100%;
  height: 100%;
  cursor: default;
  user-select: none;
  touch-action: none;
}
`;
