/**
 * Spinal Board — preload bridge (desktop app only).
 *
 * Exposes the few native abilities the editor cannot get from the browser
 * sandbox, as window.spinalBoard:
 *
 *   isDesktop            true (the editor checks this to show native controls)
 *   pickFolder(start?)   native "choose folder" dialog -> absolute path | null
 *   pathForFile(file)    absolute path of a File from a drag-and-drop | ""
 *
 * Everything else (library switch, export, audio) still goes through the
 * local HTTP API, so the browser build keeps working unchanged.
 */
const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("spinalBoard", {
  isDesktop: true,
  pickFolder: (startDir) => ipcRenderer.invoke("library:pick-folder", typeof startDir === "string" ? startDir : ""),
  pathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file) || "";
    } catch {
      return "";
    }
  },
});
