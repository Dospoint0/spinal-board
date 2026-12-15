/**
 * Spinal Board — Electron main process (Windows desktop shell).
 *
 * V1 architecture (locked): bundle the existing zero-dependency Node dev
 * server inside Electron and drive the editor from a BrowserWindow.
 *
 *   - The server (scripts/serve.mjs) runs as a child process launched with
 *     ELECTRON_RUN_AS_NODE=1 + process.execPath — i.e. Electron's OWN Node,
 *     so its fs reads transparently from app.asar (dist/, vendor/spine-*,
 *     index.html, …). No separate Node install is needed.
 *   - content/ + exports/ never live inside the install dir: the packaged app
 *     defaults them to Documents\SpinalBoard\{content,exports} (created on
 *     first run). An existing library can be repointed via the LWPG_CONTENT /
 *     LWPG_EXPORTS env vars (also honoured in dev).
 *   - Port: 8080 by default, next free port if busy.
 *   - Single instance; window closes the app, which stops the server child.
 *
 * Audio upload, scene save, library switching and export all go through the
 * HTTP endpoints. The preload (electron/preload.cjs) adds only what a browser
 * page cannot do: a native folder dialog and the real path of a file or
 * folder dropped onto the window, plus the save-folder grant bridge and the
 * per-launch write token for the trusted editor page. The chosen library is
 * remembered by the server in <userData>/settings.json; the remembered save
 * folder is stored in <userData>/save-folder.json.
 *
 * INDEX
 *   resolveUserDirs / probePort / waitForServer / startServer   app folders and server child
 *   isTrustedMainFrame / localOrigin / localWriteHeaders        trusted IPC and write-route headers
 *   postToLocalServer / registerSaveGrant                        grant requests to local server
 *   saveFolderStorePath / clearRememberedSaveFolder / rememberSaveFolder / readRememberedSaveFolder
 *   IPC handlers: library:pick-folder; save:pick-folder; save:remembered-folder; save:write-token
 *   createWindow / shutdown                                     window lifecycle and child stop
 */
const { app, BrowserWindow, dialog, ipcMain, shell } = require("electron");
const { spawn } = require("node:child_process");
const crypto = require("node:crypto");
const http = require("node:http");
const net = require("node:net");
const fs = require("node:fs");
const path = require("node:path");

const APP_NAME = "Spinal Board";
const PREFERRED_PORT = Number(process.env.LWPG_PORT || 8080);
const MAX_PORT_TRIES = 50; // scan 8080..8129 before giving up
const ROOT = path.join(__dirname, "..");
const SERVER_ENTRY = path.join(ROOT, "scripts", "serve.mjs");
const WRITE_TOKEN = crypto.randomBytes(32).toString("hex");

// Keep the dev shell (`electron .`, unpackaged) away from the installed app:
// both otherwise resolve the same userData dir (%APPDATA%\spinal-board) from
// the package.json `name`, which would make them fight over the single-
// instance lock and share localStorage/IndexedDB. Dev gets its own folder.
if (!app.isPackaged) {
  app.setPath("userData", path.join(app.getPath("appData"), "spinal-board-dev"));
}
// Tests run the shell against a throwaway profile.
if (process.env.LWPG_USER_DATA) app.setPath("userData", path.resolve(process.env.LWPG_USER_DATA));

let mainWindow = null;
let serverChild = null;
let serverPort = null;
let quitting = false;

/* ------------------------------------------------------------------ *
 * Content / export directories
 * ------------------------------------------------------------------ */

/**
 * Resolve where content/exports point. Packaged: Documents\SpinalBoard\…
 * (created on first run, seeded with a README). Dev: LWPG_* env when set,
 * otherwise leave unset so serve.mjs keeps its repo defaults.
 */
function resolveUserDirs() {
  const dirs = {};
  if (!app.isPackaged) {
    if (process.env.LWPG_CONTENT) dirs.content = path.resolve(process.env.LWPG_CONTENT);
    if (process.env.LWPG_EXPORTS) dirs.exports = path.resolve(process.env.LWPG_EXPORTS);
    return dirs; // dev: repo content/ + exports/ stay the defaults
  }

  const base = path.join(app.getPath("documents"), "SpinalBoard");
  dirs.content = process.env.LWPG_CONTENT
    ? path.resolve(process.env.LWPG_CONTENT)
    : path.join(base, "content");
  dirs.exports = process.env.LWPG_EXPORTS
    ? path.resolve(process.env.LWPG_EXPORTS)
    : path.join(base, "exports");

  for (const d of [dirs.content, dirs.exports]) {
    fs.mkdirSync(d, { recursive: true });
  }
  const readme = path.join(dirs.content, "README.md");
  if (!fs.existsSync(readme)) {
    fs.writeFileSync(
      readme,
      [
        "# Spinal Board — content library",
        "",
        "Drop your own assets here — Spine skeletons, Live2D models, images,",
        "GIFs, videos and audio. Every DIRECT folder under this one becomes a",
        "picker tab in the editor (e.g. put a folder named `characters` here).",
        "",
        "You can also use any other folder as your library: in the editor,",
        "click \"Choose folder…\" (Add character → Library bar) or drag the",
        "folder onto the window. The choice is remembered for the next launch.",
        "Nothing here is ever distributed: exports copy only the files a scene",
        "references. See the app's",
        "documentation for the full folder rules.",
        "",
      ].join("\n")
    );
  }
  return dirs;
}

/* ------------------------------------------------------------------ *
 * Port + server child
 * ------------------------------------------------------------------ */

/** Find the first free port at or above `preferred` (binds 127.0.0.1). */
function probePort(preferred) {
  return new Promise((resolve) => {
    const tryPort = (port) => {
      if (port > preferred + MAX_PORT_TRIES) return resolve(null);
      const srv = net.createServer();
      srv.once("error", () => {
        srv.close(() => tryPort(port + 1));
      });
      srv.listen(port, "127.0.0.1", () => {
        const chosen = srv.address().port;
        srv.close(() => resolve(chosen));
      });
    };
    tryPort(preferred);
  });
}

/** Poll GET / until the local server answers (or the timeout elapses). */
function waitForServer(port, timeoutMs) {
  return new Promise((resolve) => {
    const deadline = Date.now() + timeoutMs;
    const attempt = () => {
      const req = http.get({ host: "127.0.0.1", port, path: "/", timeout: 1500 }, (res) => {
        res.resume();
        resolve(true);
      });
      req.on("timeout", () => req.destroy());
      req.on("error", () => {
        if (Date.now() > deadline) resolve(false);
        else setTimeout(attempt, 200);
      });
    };
    attempt();
  });
}

function startServer(port, dirs) {
  const env = {
    ...process.env,
    ELECTRON_RUN_AS_NODE: "1",
    PORT: String(port),
  };
  if (dirs.content) env.LWPG_CONTENT = dirs.content;
  if (dirs.exports) env.LWPG_EXPORTS = dirs.exports;
  env.LWPG_SETTINGS = path.join(app.getPath("userData"), "settings.json");
  env.LWPG_WRITE_TOKEN = WRITE_TOKEN;

  const child = spawn(process.execPath, [SERVER_ENTRY, String(port)], {
    env,
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  child.stdout?.on("data", (d) => process.stdout.write(`[server] ${d}`));
  child.stderr?.on("data", (d) => process.stderr.write(`[server] ${d}`));
  child.on("exit", (code) => {
    if (quitting) return;
    console.error(`[spinal-board] server process exited unexpectedly (code ${code})`);
    dialog.showErrorBox(APP_NAME, "The internal server stopped unexpectedly. The app will close.");
    app.quit();
  });
  return child;
}

/* ------------------------------------------------------------------ *
 * IPC (see electron/preload.cjs)
 * ------------------------------------------------------------------ */

/** Native folder dialog for choosing the content library. */
ipcMain.handle("library:pick-folder", async (event, startDir) => {
  if (!isTrustedMainFrame(event)) return null;
  const defaultPath =
    typeof startDir === "string" && startDir && fs.existsSync(startDir) ? startDir : app.getPath("documents");
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Choose your library folder",
    buttonLabel: "Use this folder",
    defaultPath,
    properties: ["openDirectory", "dontAddToRecent"],
  });
  return result.canceled || !result.filePaths.length ? null : result.filePaths[0];
});

/* ------------------------------------------------------------------ *
 * Safe asset saving: grants, remembered folder and write token
 * ------------------------------------------------------------------ */

/**
 * In: IPC event. Out: true only when it comes from mainWindow's main frame.
 * Why: save-folder grants and the write token must not be reachable from other windows or frames.
 */
function isTrustedMainFrame(event) {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  const contents = mainWindow.webContents;
  if (!contents || event.sender !== contents) return false;
  if (event.senderFrame && event.senderFrame !== contents.mainFrame) return false;
  return true;
}

/**
 * In: none. Out: origin string of the local editor server.
 * Why: write routes require an Origin header matching the loopback host exactly.
 */
function localOrigin() {
  return `http://127.0.0.1:${serverPort}`;
}

/**
 * In: none. Out: request headers authorizing a local write API call.
 * Why: Electron main shares the server's launch token and same-host Origin contract with the editor.
 */
function localWriteHeaders() {
  return {
    "Content-Type": "application/json",
    Origin: localOrigin(),
    "x-spinal-write-token": WRITE_TOKEN,
  };
}

/**
 * In: API pathname and JSON-serializable payload.
 * Out: promise of { status, body } from the local server.
 * Why: Electron main registers user-granted save folders through the same trusted HTTP boundary.
 */
function postToLocalServer(pathname, payload) {
  return new Promise((resolve, reject) => {
    if (!serverPort) {
      reject(new Error("local server is not ready"));
      return;
    }
    const body = Buffer.from(JSON.stringify(payload ?? {}), "utf8");
    const headers = { ...localWriteHeaders(), "Content-Length": body.length };
    const req = http.request(
      { host: "127.0.0.1", port: serverPort, path: pathname, method: "POST", headers },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          let parsed = null;
          try {
            parsed = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          } catch {
            parsed = null;
          }
          resolve({ status: res.statusCode || 0, body: parsed });
        });
      }
    );
    req.on("error", reject);
    req.end(body);
  });
}

/**
 * In: absolute folder path chosen by the user.
 * Out: promise of grant { id, path, name } or null.
 * Why: only the server's realpath-canonicalized grant may authorize separate-folder writes.
 */
async function registerSaveGrant(folderPath) {
  try {
    const res = await postToLocalServer("/api/save/grants", { path: folderPath });
    const body = res.body;
    if (res.status < 200 || res.status >= 300 || !body || typeof body.id !== "string"
      || typeof body.path !== "string") return null;
    return {
      id: body.id,
      path: body.path,
      name: typeof body.name === "string" && body.name ? body.name : path.basename(body.path),
    };
  } catch (err) {
    console.warn(`[spinal-board] cannot register save folder: ${err.message}`);
    return null;
  }
}

/** In: none. Out: path of the save-folder persistence file. Why: remember the chosen separate folder. */
function saveFolderStorePath() {
  return path.join(app.getPath("userData"), "save-folder.json");
}

/** In: none. Out: none. Why: clear an invalid remembered save folder without failing startup. */
function clearRememberedSaveFolder() {
  try {
    fs.unlinkSync(saveFolderStorePath());
  } catch {
    /* best effort */
  }
}

/** In: canonical folder path. Out: none. Why: persist the user's separate save destination across launches. */
function rememberSaveFolder(folderPath) {
  try {
    const file = saveFolderStorePath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ path: folderPath }, null, 2));
  } catch (err) {
    console.warn(`[spinal-board] cannot remember save folder: ${err.message}`);
  }
}

/** In: none. Out: canonical remembered folder path, or null (clearing an invalid store).
 *  Why: rememberedSaveFolder must only re-grant a folder that is still an existing directory. */
function readRememberedSaveFolder() {
  let raw;
  try {
    raw = fs.readFileSync(saveFolderStorePath(), "utf8");
  } catch (err) {
    if (err && err.code !== "ENOENT") clearRememberedSaveFolder();
    return null;
  }
  let stored;
  try {
    const parsed = JSON.parse(raw);
    stored = typeof parsed === "string"
      ? parsed
      : parsed && (parsed.path || parsed.folder || parsed.saveFolder);
  } catch {
    clearRememberedSaveFolder();
    return null;
  }
  if (typeof stored !== "string" || !stored) {
    clearRememberedSaveFolder();
    return null;
  }
  try {
    const resolved = path.resolve(stored);
    const info = fs.statSync(resolved);
    if (!info.isDirectory()) {
      clearRememberedSaveFolder();
      return null;
    }
    return fs.realpathSync(resolved);
  } catch {
    clearRememberedSaveFolder();
    return null;
  }
}

/**
 * In: IPC event and optional start directory. Out: promise of grant { id, path, name } or null.
 * Why: the native folder picker is the only way the user grants a separate save destination.
 */
ipcMain.handle("save:pick-folder", async (event, startDir) => {
  if (!isTrustedMainFrame(event)) return null;
  const remembered = readRememberedSaveFolder();
  let defaultPath = app.getPath("documents");
  if (typeof startDir === "string" && startDir && fs.existsSync(startDir)) defaultPath = startDir;
  else if (remembered) defaultPath = remembered;
  const result = await dialog.showOpenDialog(mainWindow, {
    title: "Choose save folder",
    buttonLabel: "Use this folder",
    defaultPath,
    properties: ["openDirectory", "createDirectory", "dontAddToRecent"],
  });
  if (result.canceled || !result.filePaths.length) return null;
  const grant = await registerSaveGrant(result.filePaths[0]);
  if (!grant) return null;
  rememberSaveFolder(grant.path);
  return { id: grant.id, path: grant.path, name: grant.name };
});

/**
 * In: IPC event. Out: promise of grant { id, path, name } or null.
 * Why: the editor re-acquires the remembered separate folder when it reopens.
 */
ipcMain.handle("save:remembered-folder", async (event) => {
  if (!isTrustedMainFrame(event)) return null;
  const folder = readRememberedSaveFolder();
  if (!folder) return null;
  const grant = await registerSaveGrant(folder);
  if (!grant) {
    clearRememberedSaveFolder();
    return null;
  }
  if (grant.path !== folder) rememberSaveFolder(grant.path);
  return { id: grant.id, path: grant.path, name: grant.name };
});

/**
 * In: IPC event. Out: per-launch write token for trusted main-window callers, else null.
 * Why: only the editor page may attach the server's file-write credential to save requests.
 */
ipcMain.handle("save:write-token", async (event) => {
  if (!isTrustedMainFrame(event)) return null;
  return WRITE_TOKEN;
});

/* ------------------------------------------------------------------ *
 * Window + lifecycle
 * ------------------------------------------------------------------ */

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    title: APP_NAME,
    autoHideMenuBar: true,
    backgroundColor: "#141414",
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, "preload.cjs"),
    },
  });
  mainWindow.once("ready-to-show", () => mainWindow?.show());

  // The window only ever shows the local editor. Links to anything else open
  // in the user's browser instead of inside the app (where they would also
  // get the preload bridge).
  const isAppUrl = (url) => {
    try {
      const u = new URL(url);
      return u.hostname === "127.0.0.1" && Number(u.port) === serverPort;
    } catch {
      return false;
    }
  };
  const openOutside = (url) => {
    if (/^https?:/i.test(url)) shell.openExternal(url).catch(() => {});
  };
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!isAppUrl(url)) openOutside(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (ev, url) => {
    if (isAppUrl(url)) return;
    ev.preventDefault();
    openOutside(url);
  });
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
  mainWindow.loadURL(`http://127.0.0.1:${serverPort}/`);
}

function shutdown() {
  quitting = true;
  if (serverChild) {
    try {
      serverChild.kill();
    } catch {
      /* ignore */
    }
    serverChild = null;
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    const dirs = resolveUserDirs();

    serverPort = await probePort(PREFERRED_PORT);
    if (!serverPort) {
      dialog.showErrorBox(
        APP_NAME,
        `No free port found in range ${PREFERRED_PORT}–${PREFERRED_PORT + MAX_PORT_TRIES - 1}.`
      );
      app.quit();
      return;
    }

    serverChild = startServer(serverPort, dirs);
    const ready = await waitForServer(serverPort, 15000);
    if (!ready) {
      dialog.showErrorBox(
        APP_NAME,
        "The internal server did not start in time. The app will close."
      );
      app.quit();
      return;
    }

    createWindow();
  });

  app.on("window-all-closed", () => {
    app.quit();
  });

  app.on("before-quit", () => shutdown());
  app.on("will-quit", () => shutdown());
  app.on("activate", () => {
    // macOS convention (not a V1 target, but harmless): re-create the window.
    if (BrowserWindow.getAllWindows().length === 0 && serverPort) createWindow();
  });
}
