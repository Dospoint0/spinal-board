/**
 * Spinal Board — preload bridge (desktop app only).
 *
 * Exposes the few native abilities the editor cannot get from the browser
 * sandbox, as window.spinalBoard:
 *
 *   isDesktop            true (the editor checks this to show native controls)
 *   pickFolder(start?)   native "choose folder" dialog -> absolute path | null
 *   pathForFile(file)    absolute path of a File from a drag-and-drop | ""
 *   pickSaveFolder(start?) native save-folder dialog -> grant { id, path, name } | null
 *   rememberedSaveFolder() re-grant the remembered save folder -> grant { id, path, name } | null
 *   getWriteToken()      per-launch write token for trusted local save requests -> string | null
 *
 * Everything else (library switch, asset saves, export, audio) still goes through the
 * local HTTP API, so the browser build keeps working unchanged.
 */
const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("spinalBoard", {
  isDesktop: true,
  pickFolder: (startDir) => ipcRenderer.invoke("library:pick-folder", typeof startDir === "string" ? startDir : ""),
  pickSaveFolder: (startDir) => ipcRenderer.invoke("save:pick-folder", typeof startDir === "string" ? startDir : ""),
  rememberedSaveFolder: () => ipcRenderer.invoke("save:remembered-folder"),
  getWriteToken: () => ipcRenderer.invoke("save:write-token"),
  pathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file) || "";
    } catch {
      return "";
    }
  },
});
