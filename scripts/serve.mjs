#!/usr/bin/env node
/**
 * Minimal zero-dependency static file server for development.
 *
 * Usage:  node scripts/serve.mjs [port]
 * Default port: 8080
 *
 * Serves the project root. Use any normal local HTTP server if you prefer
 * (e.g. `npx serve`); the app has no server-side requirements.
 *
 * Content layout: the content library lives under <content-root> (default
 * ./content). Every DIRECT FOLDER under it is a picker tab — the scanner and
 * the static alias below derive from whatever folders exist, so a new folder
 * dropped in appears as a new tab with no server changes. Each top-level
 * folder is served under its own URL prefix (/assets, /custom_assets, /live2d,
 * … — anything a user adds works the same). Set LWPG_CONTENT to point the
 * content root elsewhere (e.g. a sibling library folder). Hidden folders
 * (names starting with ".") are ignored.
 *
 * The content root can also be switched at RUNTIME from the editor's picker:
 * GET /api/content returns the current root, POST /api/content { dir } points
 * the root at another folder (an empty dir resets to the default/LWPG_CONTENT).
 * The renderer remembers the choice and re-applies it on the next load, so
 * this server holds only the session value.
 *
 * INDEX
 *   resolveEnvDir / defaultContentDir / resolveLibraryDir / initialContentDir   content root resolution
 *   readSettings / writeSettings                                                persisted content setting
 *   libraryRel / mountManifestEntry / resolveInsideLibrary / isLibraryRoot     library URL mapping
 *   resolveAudioDir / nextAudioName                                            audio upload paths
 *   readBody / isLoopbackHost / isFromLocalEditor                              existing request helpers
 *   hasSameHostOrigin / hasValidWriteToken / sendWriteError / sendWriteJson    write-route authorization/JSON
 *   readSaveBody / handleWriteRoute                                            save grant/save/undo routes
 *   cleanupSaveService / handleShutdown                                        backup cleanup on close/signals/exit
 */
import { createServer } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { readFile, stat, writeFile, unlink } from "node:fs/promises";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, extname, join, normalize, isAbsolute, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { scanContentRoot } from "./scan-assets.mjs";
import { buildPackage, exportRootDir, openInFileManager } from "./export-package.mjs";
import { createAssetSaveService, AssetSaveError } from "./asset-save.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PORT = Number(process.argv[2] ?? process.env.PORT ?? 8080);

/**
 * Resolve a LWPG_* override to an absolute dir. path.join does NOT reset on an
 * absolute second segment, so absolute values (e.g. the packaged app pointing
 * content/exports at Documents\SpinalBoard\…) must be honoured verbatim.
 */
function resolveEnvDir(name, fallback) {
  const v = process.env[name];
  return v && v.trim() ? (isAbsolute(v) ? v : join(ROOT, v)) : join(ROOT, fallback);
}

/** Content root: default ./content, overridable with LWPG_CONTENT. */
function defaultContentDir() {
  return resolveEnvDir("LWPG_CONTENT", "content");
}

/**
 * Optional settings file (the desktop app passes one in its user-data
 * folder) remembering the library chosen at runtime, so the choice survives
 * restarts even when the editor's localStorage does not.
 */
const SETTINGS_FILE = process.env.LWPG_SETTINGS || "";

function readSettings() {
  if (!SETTINGS_FILE) return {};
  try {
    return JSON.parse(readFileSync(SETTINGS_FILE, "utf8")) || {};
  } catch {
    return {};
  }
}

function writeSettings(patch) {
  if (!SETTINGS_FILE) return;
  try {
    mkdirSync(dirname(SETTINGS_FILE), { recursive: true });
    writeFileSync(SETTINGS_FILE, JSON.stringify({ ...readSettings(), ...patch }, null, 2));
  } catch (err) {
    console.warn(`cannot save settings: ${err.message}`);
  }
}

/**
 * Resolve a requested library folder to an absolute directory.
 * - Empty/whitespace -> the default (reset).
 * - Absolute path -> used verbatim; a FILE (a dropped .skel, say) means the
 *   folder holding it.
 * - Relative path  -> resolved against the repo root (mirrors LWPG_CONTENT).
 * Leading/trailing quotes (pasted from Explorer's "Copy as path") are
 * stripped. Returns null when nothing usable exists there.
 */
function resolveLibraryDir(value) {
  const raw = String(value ?? "").trim().replace(/^["']|["']$/g, "");
  if (!raw) return defaultContentDir();
  const resolved = isAbsolute(raw) ? normalize(raw) : normalize(join(ROOT, raw));
  try {
    const info = statSync(resolved);
    if (info.isDirectory()) return resolved;
    if (info.isFile()) return dirname(resolved);
  } catch {
    /* missing */
  }
  return null;
}

/** The remembered library when it still exists, else the default. */
function initialContentDir() {
  const saved = readSettings().contentDir;
  return (saved && resolveLibraryDir(saved)) || defaultContentDir();
}
let CONTENT_DIR = initialContentDir();
const WRITE_TOKEN = process.env.LWPG_WRITE_TOKEN || "";
const WRITE_TOKEN_BYTES = Buffer.from(WRITE_TOKEN, "utf8");
const MAX_SAVE_BODY_BYTES = 64 * 1024 * 1024;
const WRITE_ROUTES = new Set(["/api/save/grants", "/api/save", "/api/save/undo"]);
const saveService = createAssetSaveService({ contentDir: CONTENT_DIR });
/** Test runs set this so exports never pop up the host file manager (xdg-open → Thunar etc.). */
const NO_FILE_MANAGER = process.env.LWPG_NO_FILE_MANAGER === "1";

/**
 * Library files are served under this URL prefix (/library/<path>), so a
 * library folder can never shadow an app file (a folder named "src" or
 * "dist" used to). Manifest URLs are root-relative; the manifest endpoint
 * prefixes them and the endpoints taking URLs back accept either form.
 */
const LIBRARY_PREFIX = "library/";

/** Root-relative form of a client URL ("library/a/b.wav" -> "a/b.wav"). */
function libraryRel(url) {
  const clean = String(url ?? "").replace(/^\/+/, "");
  return clean.startsWith(LIBRARY_PREFIX) ? clean.slice(LIBRARY_PREFIX.length) : clean;
}

/** In: one scanned manifest entry (root-relative URLs).
 *  Out: a copy with every URL field (incl. a variant's `companion`) under /library/.
 *  Why: library files are served only below the mount (see LIBRARY_PREFIX). */
function mountManifestEntry(c) {
  const m = (u) => (u == null ? u : LIBRARY_PREFIX + u);
  const out = { ...c };
  if (out.url != null) out.url = m(out.url);
  if (out.audioDir != null) out.audioDir = m(out.audioDir);
  if (Array.isArray(out.audio)) out.audio = out.audio.map(m);
  if (out.variants) {
    out.variants = Object.fromEntries(
      Object.entries(out.variants).map(([k, v]) => [k, { ...v, skel: m(v.skel), atlas: m(v.atlas), ...(v.companion != null && { companion: m(v.companion) }) }])
    );
  }
  return out;
}

/**
 * Resolve a root-relative path to an absolute path inside the library, or
 * null when it would escape it.
 */
function resolveInsideLibrary(rel) {
  const root = normalize(CONTENT_DIR).replace(/[\\/]+$/, "");
  const target = normalize(join(root, rel));
  return target === root || target.startsWith(root + sep) ? target : null;
}

/** True when `name` is a direct, non-hidden content-root folder (legacy
 *  /<tab>/… URLs from scenes saved by earlier releases). */
function isLibraryRoot(name) {
  if (!name || name.startsWith(".")) return false;
  try {
    return statSync(join(CONTENT_DIR, name)).isDirectory();
  } catch {
    return false;
  }
}

const AUDIO_EXTS = [".wav", ".mp3", ".ogg", ".m4a"];
const MAX_AUDIO_BYTES = 30 * 1024 * 1024;
const BASE_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9_\-]*$/;

/** Resolve an asset folder URL ("library/characters/c010", or the
 *  root-relative form) to an existing folder inside the library, or null. */
function resolveAudioDir(urlFolder) {
  const dir = resolveInsideLibrary(libraryRel(urlFolder).replace(/\/+$/, ""));
  try {
    return dir && statSync(dir).isDirectory() ? dir : null;
  } catch {
    return null;
  }
}

/** Read the raw request body (capped). */
function readBody(req, cap = MAX_AUDIO_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > cap) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

/** Find the next free audio file name: base.ext, base_01.ext, base_02.ext… */
async function nextAudioName(fsDir, base, ext) {
  const candidate = join(fsDir, `${base}${ext}`);
  try {
    await stat(candidate);
  } catch {
    return { fsPath: candidate, name: `${base}${ext}` };
  }
  for (let n = 1; n < 1000; n++) {
    const name = `${base}_${String(n).padStart(2, "0")}${ext}`;
    try {
      await stat(join(fsDir, name));
    } catch {
      return { fsPath: join(fsDir, name), name };
    }
  }
  throw new Error("no free audio name found");
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".webm": "video/webm",
  ".mp4": "video/mp4",
  ".svg": "image/svg+xml",
  ".skel": "application/octet-stream",
  ".atlas": "text/plain; charset=utf-8",
  ".moc3": "application/octet-stream",
  ".model3.json": "application/json; charset=utf-8",
  ".motion3.json": "application/json; charset=utf-8",
  ".physics3.json": "application/json; charset=utf-8",
  ".pose3.json": "application/json; charset=utf-8",
  ".exp3.json": "application/json; charset=utf-8",
  ".userdata3.json": "application/json; charset=utf-8",
  ".cdi3.json": "application/json; charset=utf-8",
  ".wav": "audio/wav",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".m4a": "audio/mp4",
  ".map": "application/json",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

/** Hostnames this loopback-only server answers to (DNS-rebinding guard). */
const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);

/**
 * Reject requests that did not come from the editor itself: a foreign Host
 * header (DNS rebinding) or, for state-changing methods, a cross-site
 * Origin (any web page can fire a POST at 127.0.0.1).
 */
function isFromLocalEditor(req) {
  if (!isLoopbackHost(req)) return false;
  if (req.method === "GET" || req.method === "HEAD") return true;
  const origin = req.headers.origin;
  if (!origin || origin === "null") return !origin;
  try {
    return new URL(origin).host === String(req.headers.host || "");
  } catch {
    return false;
  }
}

/** In: a request. Out: true when its Host header names a loopback host.
 *  Why: every API and write route must stay unreachable through DNS rebinding. */
function isLoopbackHost(req) {
  const host = String(req.headers.host || "");
  const hostname = host.startsWith("[") ? host.slice(0, host.indexOf("]") + 1) : host.split(":")[0];
  return LOCAL_HOSTS.has(hostname.toLowerCase());
}

/** In: a request. Out: true when Origin is present, not "null", and matches Host exactly.
 *  Why: save routes must reject missing/cross-origin callers even though other local POSTs allow them. */
function hasSameHostOrigin(req) {
  if (!isLoopbackHost(req)) return false;
  const host = String(req.headers.host || "");
  const origin = req.headers.origin;
  if (!host || typeof origin !== "string" || !origin || origin === "null") return false;
  try {
    const parsed = new URL(origin);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    return parsed.host === host;
  } catch {
    return false;
  }
}

/** In: a request with the write-token header. Out: true when it matches WRITE_TOKEN in constant time.
 *  Why: only the trusted editor/main process may write files; an empty configured token disables writes. */
function hasValidWriteToken(req) {
  if (!WRITE_TOKEN) return false;
  const raw = req.headers["x-spinal-write-token"];
  if (typeof raw !== "string") return false;
  const given = Buffer.from(raw, "utf8");
  if (given.length !== WRITE_TOKEN_BYTES.length) return false;
  try {
    return timingSafeEqual(given, WRITE_TOKEN_BYTES);
  } catch {
    return false;
  }
}

/** In: response, HTTP status, code, message. Out: none. Why: write routes always answer structured JSON
 *  without filesystem paths, contents or raw error strings. */
function sendWriteError(res, status, code, message) {
  if (res.headersSent) return;
  const payload = { ok: false, status, code, message, error: { status, code, message } };
  const headers = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
  if (status === 413) headers.Connection = "close";
  res.writeHead(status, headers).end(JSON.stringify(payload));
}

/** In: response, HTTP status, JSON value. Out: none. Why: save responses share JSON/no-store headers. */
function sendWriteJson(res, status, value) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(value));
}

/** In: request and maximum byte count. Out: promise of the parsed JSON object.
 *  Why: write payloads (PNG base64) can be large, so cap memory and report 413/400 structurally. */
function readSaveBody(req, cap) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    const fail = (status, code, message) => {
      if (settled) return;
      settled = true;
      reject(new AssetSaveError(status, code, message));
    };
    req.on("data", (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > cap) {
        fail(413, "payload_too_large", "Request body is too large.");
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (settled) return;
      settled = true;
      let parsed;
      try {
        parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        reject(new AssetSaveError(400, "invalid_json", "Request body must be valid JSON."));
        return;
      }
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        reject(new AssetSaveError(400, "invalid_payload", "Request body must be a JSON object."));
        return;
      }
      resolve(parsed);
    });
    req.on("error", () => fail(400, "invalid_request", "Request body could not be read."));
  });
}

/** In: request, response, write-route pathname. Out: none; authorizes and dispatches POST grant/save/undo.
 *  Why: file writes require the launch token plus an exact same-host Origin before touching disk. */
async function handleWriteRoute(req, res, pathname) {
  if (!WRITE_TOKEN) {
    sendWriteError(res, 403, "write_disabled", "Saving is disabled because the server has no write token.");
    return;
  }
  if (!hasSameHostOrigin(req)) {
    sendWriteError(res, 403, "forbidden_origin", "Write requests must come from this host's editor origin.");
    return;
  }
  if (!hasValidWriteToken(req)) {
    sendWriteError(res, 403, "unauthorized", "A valid write token is required.");
    return;
  }
  try {
    const payload = await readSaveBody(req, MAX_SAVE_BODY_BYTES);
    if (pathname === "/api/save/grants") {
      const grant = saveService.grantFolder(payload.path);
      sendWriteJson(res, 200, { id: grant.id, path: grant.path, name: grant.name });
      return;
    }
    if (pathname === "/api/save") {
      sendWriteJson(res, 200, await saveService.save(payload));
      return;
    }
    sendWriteJson(res, 200, await saveService.undo(payload));
  } catch (err) {
    if (err instanceof AssetSaveError) {
      sendWriteError(res, err.status, err.code, err.message);
      return;
    }
    console.warn(`save route failed: ${err && err.message ? err.message : "unknown error"}`);
    sendWriteError(res, 500, "save_failed", "The save request failed.");
  }
}

const server = createServer(async (req, res) => {
  try {
    let url;
    let pathname;
    try {
      url = new URL(req.url, `http://${req.headers.host || "127.0.0.1"}`);
      pathname = decodeURIComponent(url.pathname);
    } catch {
      res.writeHead(400, { "Content-Type": "text/plain" }).end("Bad Request");
      return;
    }
    if (pathname === "/") pathname = "/index.html";
    if (req.method === "POST" && WRITE_ROUTES.has(pathname)) {
      await handleWriteRoute(req, res, pathname);
      return;
    }
    if (!isFromLocalEditor(req)) {
      res.writeHead(403, { "Content-Type": "text/plain" }).end("Forbidden");
      return;
    }

    // Custom audio upload: writes the request body into the asset's folder
    // with the asset's base name, appending _01, _02… when the name is taken.
    if (pathname === "/api/audio" && req.method === "POST") {
      const folder = resolveAudioDir(url.searchParams.get("folder") || "");
      const base = String(url.searchParams.get("base") || "");
      const ext = String(url.searchParams.get("ext") || "").toLowerCase();
      if (!folder || !BASE_NAME_RE.test(base) || !AUDIO_EXTS.includes(ext)) {
        res.writeHead(400, { "Content-Type": "application/json" }).end(
          JSON.stringify({ error: "invalid folder/base/ext" })
        );
        return;
      }
      const body = await readBody(req);
      if (!body.length) {
        res.writeHead(400, { "Content-Type": "application/json" }).end(
          JSON.stringify({ error: "empty body" })
        );
        return;
      }
      const { fsPath, name } = await nextAudioName(folder, base, ext);
      await writeFile(fsPath, body);
      const folderRel = libraryRel(url.searchParams.get("folder")).replace(/\/+$/, "");
      const rel = LIBRARY_PREFIX + (folderRel ? `${folderRel}/${name}` : name);
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ path: rel, name }));
      return;
    }

    // Custom audio delete: removes a file from an asset folder.
    if (pathname === "/api/audio" && req.method === "DELETE") {
      const target = libraryRel(url.searchParams.get("path"));
      const folder = resolveAudioDir(target.split("/").slice(0, -1).join("/"));
      const name = target.split("/").pop() || "";
      if (!folder || !AUDIO_EXTS.includes(extname(name).toLowerCase())) {
        res.writeHead(400, { "Content-Type": "application/json" }).end(
          JSON.stringify({ error: "invalid path" })
        );
        return;
      }
      const fsPath = normalize(join(folder, name));
      if (!fsPath.startsWith(folder + sep)) {
        res.writeHead(400, { "Content-Type": "application/json" }).end(
          JSON.stringify({ error: "invalid path" })
        );
        return;
      }
      try {
        await unlink(fsPath);
        res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ ok: true }));
      } catch {
        res.writeHead(404, { "Content-Type": "application/json" }).end(
          JSON.stringify({ error: "not found" })
        );
      }
      return;
    }

    // Dynamic character manifest: scan the content root's top-level folders
    // (the picker tabs) on every request so newly added folders appear
    // without regenerating anything.
    if (pathname === "/api/manifest") {
      const { characters, warnings } = scanContentRoot(CONTENT_DIR);
      res.writeHead(200, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify({ characters: characters.map(mountManifestEntry), warnings, root: CONTENT_DIR }));
      return;
    }

    // Library preview: what a folder would give WITHOUT switching to it, so
    // the editor can show "found N characters" (or explain why nothing was
    // found) before committing.
    if (pathname === "/api/content/preview" && req.method === "GET") {
      const dir = resolveLibraryDir(url.searchParams.get("dir"));
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      if (!dir) {
        res.end(JSON.stringify({ ok: false, error: "That folder does not exist." }));
        return;
      }
      const { characters, warnings } = scanContentRoot(dir);
      const tabs = [...new Set(characters.map((c) => c.tab))];
      res.end(JSON.stringify({ ok: true, dir, items: characters.length, tabs, warnings }));
      return;
    }

    // Content root: report the current library folder (GET) or point it at
    // another folder (POST { dir }; empty/absent resets to the default). This
    // is what the picker's content-folder control drives.
    if (pathname === "/api/content") {
      if (req.method === "GET") {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ dir: CONTENT_DIR, defaultDir: defaultContentDir() }));
        return;
      }
      if (req.method === "POST") {
        try {
          const body = await readBody(req, 8 * 1024);
          const payload = JSON.parse(body.toString("utf8") || "{}");
          const target = resolveLibraryDir(payload.dir);
          if (!target) {
            res.writeHead(400, { "Content-Type": "application/json" }).end(
              JSON.stringify({ error: `not a folder: ${String(payload.dir ?? "").trim() || "(empty)"}` })
            );
            return;
          }
          try {
            saveService.setContentDir(target);
          } catch (err) {
            res.writeHead(400, { "Content-Type": "application/json" }).end(
              JSON.stringify({ error: err.message })
            );
            return;
          }
          CONTENT_DIR = target;
          writeSettings({ contentDir: target === defaultContentDir() ? null : target });
          res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
          res.end(JSON.stringify({ ok: true, dir: CONTENT_DIR, defaultDir: defaultContentDir() }));
        } catch (err) {
          res.writeHead(400, { "Content-Type": "application/json" }).end(
            JSON.stringify({ error: `cannot change content folder: ${err.message}` })
          );
        }
        return;
      }
    }

    // Export: POST { name, scene, bgFile? } — writes a complete, self-
    // contained interactive wallpaper folder usable by Wallpaper Engine and
    // Octos (+ a ready .zip for Octos) under the export root (exports/ by
    // default; override with LWPG_EXPORTS). The package is copied from the
    // CURRENT content root (a runtime-switched library exports as-is).
    if (pathname === "/api/export" && req.method === "POST") {
      const MAX_EXPORT_BYTES = 120 * 1024 * 1024;
      try {
        const body = await readBody(req, MAX_EXPORT_BYTES);
        const payload = JSON.parse(body.toString("utf8"));
        const scene = payload.scene;
        const name = String(payload.name || "scene");
        if (!scene || !Array.isArray(scene.sprites)) {
          res.writeHead(400, { "Content-Type": "application/json" }).end(
            JSON.stringify({ error: "a scene with a sprites array is required" })
          );
          return;
        }
        let bgFile = null;
        if (payload.bgFile && typeof payload.bgFile.data === "string") {
          bgFile = {
            ext: String(payload.bgFile.ext || "png").replace(/^\./, ""),
            video: !!payload.bgFile.video,
            data: Buffer.from(payload.bgFile.data, "base64"),
          };
        }
        const report = await buildPackage({ name, scene, bgFile, contentDir: CONTENT_DIR });
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(
          JSON.stringify({
            ok: true,
            ...report,
            displayPath: report.path,
          })
        );
      } catch (err) {
        res.writeHead(400, { "Content-Type": "application/json" }).end(
          JSON.stringify({ error: `export failed: ${err.message}` })
        );
      }
      return;
    }

    // Open an exported package's folder in the OS file manager (best effort).
    if (pathname === "/api/export/open" && req.method === "POST") {
      const body = await readBody(req, 64 * 1024);
      try {
        const payload = JSON.parse(body.toString("utf8"));
        const name = String(payload.name || "");
        const base = normalize(exportRootDir());
        const target = normalize(join(base, name));
        if (!name || !target.startsWith(base + sep)) {
          res.writeHead(400, { "Content-Type": "application/json" }).end(
            JSON.stringify({ error: "invalid export name" })
          );
          return;
        }
        if (!existsSync(target)) {
          res.writeHead(404, { "Content-Type": "application/json" }).end(
            JSON.stringify({ error: "export folder not found" })
          );
          return;
        }
        if (!NO_FILE_MANAGER) openInFileManager(target);
        res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ ok: true }));
      } catch (err) {
        res.writeHead(400, { "Content-Type": "application/json" }).end(
          JSON.stringify({ error: err.message })
        );
      }
      return;
    }

    // Static files. /library/… is the content library; /cubism/… the
    // user-supplied Cubism runtime; everything else the app itself. Legacy
    // /<tab>/… URLs (scenes saved by earlier releases) still resolve into the
    // library when no app file of that name exists.
    let fsPath;
    if (pathname.startsWith(`/${LIBRARY_PREFIX}`)) {
      fsPath = resolveInsideLibrary(pathname.slice(LIBRARY_PREFIX.length + 1));
      if (!fsPath) {
        res.writeHead(403).end("Forbidden");
        return;
      }
    } else if (pathname === "/cubism" || pathname.startsWith("/cubism/")) {
      // Referenced via the relative cubism/ path (matching the exported
      // package layout); in the repo it lives under vendor/cubism.
      fsPath = normalize(join(ROOT, "vendor", "cubism", pathname.slice("/cubism/".length)));
      const cubismRoot = join(ROOT, "vendor", "cubism");
      if (fsPath !== cubismRoot && !fsPath.startsWith(cubismRoot + sep)) {
        res.writeHead(403).end("Forbidden");
        return;
      }
    } else {
      fsPath = normalize(join(ROOT, pathname));
      if (!fsPath.startsWith(ROOT) && !fsPath.startsWith(ROOT.replace(/\/$/, ""))) {
        res.writeHead(403).end("Forbidden");
        return;
      }
      const firstSlash = pathname.indexOf("/", 1);
      const prefix = pathname.slice(1, firstSlash === -1 ? undefined : firstSlash);
      if (!existsSync(fsPath) && isLibraryRoot(prefix)) {
        fsPath = resolveInsideLibrary(pathname.slice(1));
        if (!fsPath) {
          res.writeHead(403).end("Forbidden");
          return;
        }
      }
    }

    let target = fsPath;
    try {
      const info = await stat(target);
      if (info.isDirectory()) target = join(target, "index.html");
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain" }).end(`404 Not Found: ${pathname}`);
      return;
    }

    const data = await readFile(target);
    res.writeHead(200, {
      "Content-Type": MIME[extname(target).toLowerCase()] ?? "application/octet-stream",
      "Cache-Control": "no-store",
    });
    res.end(data);
  } catch (err) {
    res.writeHead(500, { "Content-Type": "text/plain" });
    res.end(`500 Internal Server Error: ${err.message}`);
  }
});

// Loopback only: the API can read any folder the user points it at, so it
// must never be reachable from the network.
server.listen(PORT, "127.0.0.1", () => {
  console.log(`Spinal Board dev server: http://127.0.0.1:${PORT}/`);
  console.log(`Content root: ${CONTENT_DIR}`);
});

let saveCleanupDone = false;
/** In: none. Out: none. Why: delete private backups once on server close, signal or process exit. */
function cleanupSaveService() {
  if (saveCleanupDone) return;
  saveCleanupDone = true;
  try {
    saveService.close();
  } catch {
    /* best effort */
  }
}

/** In: none. Out: none. Why: stop the server, delete private backups and exit on termination signals. */
function handleShutdown() {
  cleanupSaveService();
  try {
    server.close();
    server.closeAllConnections?.();
  } catch {
    /* best effort */
  }
  process.exit(0);
}

server.on("close", cleanupSaveService);
process.on("exit", cleanupSaveService);
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGUSR1", "SIGUSR2"]) {
  try {
    process.once(signal, handleShutdown);
  } catch {
    /* signal not supported on this platform */
  }
}
