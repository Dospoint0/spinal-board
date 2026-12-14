/**
 * export-controls.js: entry of the editor's export-controls sub-module; the
 * Export and Open folder buttons, which package the current scene through the
 * dev server (POST api/export) or, without a server, src/export/browser-export.js.
 *
 * INDEX
 *   createExportControls   bind the export buttons; return what main.js calls
 *   bgBlobInfo             file extension and video flag of a background blob
 *   companionWarning       format paths of omitted companions for the status line
 *   exportCurrentScene     package the current scene (inside createExportControls)
 *   openExportedFolder     ask the server to reveal an export (inside createExportControls)
 *   wireControls           connect the Export and Open folder buttons (inside createExportControls)
 */
import { blobToDataUrl } from "../blob-data-url.js";

/** In: blob, the scene's background Blob (or null).
 * Out: { video, ext } for the packaged background file.
 * Why: the package names the background file by its type. */
function bgBlobInfo(blob) {
  const type = String(blob?.type || "").toLowerCase();
  if (type.startsWith("video/")) {
    return { video: true, ext: type.includes("mp4") ? "mp4" : "webm" };
  }
  if (type.includes("jpeg")) return { video: false, ext: "jpg" };
  if (type.includes("webp")) return { video: false, ext: "webp" };
  if (type.includes("gif")) return { video: false, ext: "gif" };
  return { video: false, ext: "png" };
}

/** In: export report with optional omitted companion records.
 * Out: a status-line suffix, or an empty string if none were omitted.
 * Why: an otherwise successful package can still be missing optional user edits. */
function companionWarning(report) {
  if (!report.omittedCompanions?.length) return "";
  // PLACEHOLDER: not designed (B-041 export warning wording).
  return ` — Omitted companion files: ${report.omittedCompanions.map(({ path }) => path).join(", ")}`;
}

/** In: deps {
 *     scene: SceneController; charactersById; browserMode: true without a library server;
 *     getCharacters(), getLocalLibrary(): current library state (main.js);
 *     getCurrentSceneRec(): the current scene record (../scenes/);
 *     elements: { exportBtn, openFolderBtn, statusEl } }
 * Out: { wireControls }
 * Why: everything comes in explicitly, so this sub-module never imports main.js. */
export function createExportControls(deps) {
  const { scene, charactersById, browserMode, getCharacters, getLocalLibrary, getCurrentSceneRec } = deps;
  const { exportBtn, openFolderBtn, statusEl } = deps.elements;
  let lastExportName = null;

  /** In: none (reads the current scene record and background).
   * Out: promise; no value. Reports progress and the result in the status line.
   * Why: the server writes the combined Wallpaper-Engine/Octos folder package
   *   (+ .zip; Lively writes its own LivelyInfo.json on import), then offers the
   *   open-folder step; without a server the browser downloads a zip instead. */
  async function exportCurrentScene() {
    const rec = getCurrentSceneRec();
    if (!rec) {
      statusEl.textContent = "Export failed: no scene to export.";
      return;
    }
    exportBtn.disabled = true;
    statusEl.textContent = "Exporting…";
    try {
      if (browserMode) {
        const missing = rec.state.sprites?.find((s) => !charactersById.has(s.characterId));
        if (missing) throw new Error(`Reconnect the library containing “${missing.characterId}” first.`);
        const { exportBrowserWallpaper } = await import("../../export/browser-export.js");
        const bgFile = scene.bgMode === "image" && scene.bgImageBlob
          ? { ...bgBlobInfo(scene.bgImageBlob), data: scene.bgImageBlob } : null;
        const report = await exportBrowserWallpaper({ name: rec.name, scene: rec.state, bgFile, characters: getCharacters(), assets: getLocalLibrary()?.assets });
        const url = URL.createObjectURL(report.blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = report.filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        statusEl.textContent = `Downloaded ${report.filename} (${report.sprites} sprite(s), ${report.files} files)${companionWarning(report)}`;
        return;
      }
      const payload = { name: rec.name, scene: rec.state };
      // Image/video background: the server cannot see the editor's blob, so the
      // bytes travel with the request (base64).
      if (scene.bgMode === "image" && scene.bgImageBlob) {
        const { ext, video } = bgBlobInfo(scene.bgImageBlob);
        const dataUrl = await blobToDataUrl(scene.bgImageBlob);
        payload.bgFile = { ext, video, data: dataUrl.slice(dataUrl.indexOf(",") + 1) };
      }
      const res = await fetch("api/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || !data.ok) {
        throw new Error((data && data.error) || `HTTP ${res.status}`);
      }
      lastExportName = data.name;
      openFolderBtn.disabled = false;
      const mb = ((data.bytes || 0) / (1024 * 1024)).toFixed(1);
      const zipNote = data.zip ? " (+ .zip for Octos)" : "";
      statusEl.textContent = `Exported "${rec.name}" (${data.sprites} sprite(s), ${data.files} files, ${mb} MB) → ${data.displayPath}${zipNote}${companionWarning(data)}`;
      // Open-folder step: show the result in the OS file manager (best effort).
      openExportedFolder(data.name);
    } catch (err) {
      statusEl.textContent = `Export failed: ${err.message}`;
    } finally {
      exportBtn.disabled = false;
    }
  }

  /** In: name of an exported package (or empty).
   * Out: promise; no value. Failures are only logged.
   * Why: revealing the folder is a convenience; the export already succeeded. */
  async function openExportedFolder(name) {
    if (!name) return;
    try {
      await fetch("api/export/open", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
    } catch (err) {
      console.warn("open folder failed:", err);
    }
  }

  /** In: none (uses deps.elements).
   * Out: no return value; wires Export and Open folder (hidden in browser mode).
   * Why: called from main.js's wireEvents at the old export spot. */
  function wireControls() {
    exportBtn.addEventListener("click", exportCurrentScene);
    if (browserMode) openFolderBtn.classList.add("hidden");
    openFolderBtn.addEventListener("click", () => {
      if (lastExportName) openExportedFolder(lastExportName);
    });
  }

  return { wireControls };
}
