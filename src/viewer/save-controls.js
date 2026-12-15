/**
 * save-controls.js: placeholder UI connecting an asset draft to a host save adapter.
 *
 * INDEX
 *   createSaveControls   render destination, save, undo and status controls
 *     assetChanged       reset per-asset feedback and undo state
 *     refresh            update warning, mode and destination visibility
 *     save / undo        hand a validated payload to the host adapter
 *     currentKey         address the current asset/mode/destination undo history
 */

/** In: { host, configurer, adapter } where adapter supplies modes, destination and save/undo calls.
 * Out: { element, assetChanged, refresh, dispose }.
 * Why: the standalone and editor hosts share one save UX while each owns authorization and storage. */
export function createSaveControls({ host, configurer, adapter }) {
  // PLACEHOLDER: not designed (native select, buttons, warning and status text).
  const element = document.createElement("div");
  element.dataset.viewerSave = "";
  const mode = document.createElement("select");
  mode.dataset.viewerSaveMode = "";
  const modeLabel = document.createElement("label");
  modeLabel.append("Save destination ", mode);
  const warning = document.createElement("p");
  warning.dataset.viewerSaveWarning = "";
  warning.textContent = "Saving to a file changes the source asset for every use. This cannot be undone outside the editor's save history.";
  const destinationButton = document.createElement("button");
  destinationButton.type = "button";
  destinationButton.dataset.viewerSaveDestination = "";
  destinationButton.textContent = "Choose folder…";
  const destinationLabel = document.createElement("span");
  destinationLabel.dataset.viewerSaveFolder = "";
  const saveButton = document.createElement("button");
  saveButton.type = "button";
  saveButton.dataset.viewerSaveBtn = "";
  saveButton.textContent = "Save to file";
  const undoButton = document.createElement("button");
  undoButton.type = "button";
  undoButton.dataset.viewerUndo = "";
  undoButton.textContent = "Undo last save";
  const status = document.createElement("output");
  status.dataset.viewerSaveStatus = "";
  element.append(modeLabel, warning, destinationButton, destinationLabel, saveButton, undoButton, status);
  host.append(element);

  let destination = null;
  let busy = false;
  let assetKey = "";
  const keys = new Map();

  for (const [value, label] of [["inplace", "In place"], ["separate", "Separate folder"], ["zip", "Download ZIP"]]) {
    if (adapter.modes?.includes(value)) mode.append(new Option(label, value));
  }
  if (adapter.modes?.includes("inplace")) mode.value = "inplace";
  else if (adapter.modes?.includes("separate")) mode.value = "separate";
  else if (adapter.modes?.includes("zip")) mode.value = "zip";
  mode.addEventListener("change", refresh);
  destinationButton.addEventListener("click", () => void pickDestination());
  saveButton.addEventListener("click", () => void save());
  undoButton.addEventListener("click", () => void undo());
  void rememberDestination();
  refresh();

  /** In: none. Out: promise restoring the remembered separate folder if available.
   * Why: a picked destination stays selected across opens and sessions where the host supports it. */
  async function rememberDestination() {
    if (!adapter.rememberedDestination) return;
    try {
      const remembered = await adapter.rememberedDestination();
      if (remembered) {
        destination = remembered;
        refresh();
      }
    } catch {
      // A stale remembered folder is ignored; the user can choose another one.
    }
  }

  /** In: none. Out: promise of a destination from the host, or null when cancelled.
   * Why: the folder picker must run from a user gesture and may need read/write permission. */
  async function pickDestination({ allowBusy = false } = {}) {
    if ((busy && !allowBusy) || !adapter.pickDestination) return null;
    try {
      const picked = await adapter.pickDestination();
      if (picked) destination = picked;
      refresh();
      return picked;
    } catch (error) {
      status.value = `Cannot choose folder: ${error.message}`;
      return null;
    }
  }

  /** In: none. Out: the current asset/mode/destination undo key, or null.
   * Why: undo is scoped to the asset and destination that produced the last save. */
  function currentKey() {
    if (mode.value === "inplace") return keys.get(`${assetKey}|inplace`) ?? null;
    if (mode.value === "separate") return destination ? keys.get(`${assetKey}|separate|${destination.key}`) ?? null : null;
    return null;
  }

  /** In: none; reads the current destination and mode. Out: none; refreshes controls.
   * Why: availability depends on the active asset and whether a separate folder is chosen. */
  function refresh() {
    const state = configurer.inspect();
    const png = state.kind === "image";
    warning.hidden = !png;
    const separate = mode.value === "separate";
    destinationButton.hidden = !separate;
    destinationLabel.hidden = !separate;
    destinationLabel.textContent = destination?.label ?? "No folder chosen";
    saveButton.disabled = busy || !state.kind;
    undoButton.disabled = busy || !currentKey();
    mode.disabled = busy;
    destinationButton.disabled = busy;
  }

  /** In: none. Out: none; saves the active payload through the adapter.
   * Why: the host owns authorization, destination checks, backups and on-disk writes. */
  async function save() {
    if (busy) return;
    busy = true;
    status.value = "Saving…";
    refresh();
    try {
      const payload = await configurer.getSaveData();
      if (!payload) {
        status.value = "No changes to save";
        return;
      }
      if (mode.value === "zip") {
        const result = await adapter.saveZip(payload);
        status.value = result.message || "Downloaded edited files as ZIP";
        return;
      }
      if (mode.value === "separate" && !destination) {
        const picked = await pickDestination({ allowBusy: true });
        if (!picked) {
          status.value = "Choose a separate folder first";
          return;
        }
      }
      const result = await adapter.save({ payload, mode: mode.value, destination });
      // Only in-place writes replace the source file whose baseline guards conflicts.
      if (mode.value === "inplace") await configurer.markSaved(payload.id, result.targetHash ?? null);
      if (result.key) {
        const destinationPart = mode.value === "separate" ? `|${destination?.key ?? ""}` : "";
        keys.set(`${assetKey}|${mode.value}${destinationPart}`, result.key);
      }
      status.value = result.message || "Saved";
    } catch (error) {
      status.value = `Save failed: ${error.message}`;
    } finally {
      busy = false;
      refresh();
    }
  }

  /** In: none. Out: none; restores the previous bytes through the adapter.
   * Why: undo must also reset the active draft's conflict baseline to the restored file. */
  async function undo() {
    const key = currentKey();
    if (busy || !key) return;
    busy = true;
    status.value = "Undoing…";
    refresh();
    try {
      const result = await adapter.undo({ key, destination });
      if (mode.value === "inplace") configurer.setActiveBaseline(result.targetHash ?? null);
      if (result.canUndo === false) {
        const destinationPart = mode.value === "separate" ? `|${destination?.key ?? ""}` : "";
        keys.delete(`${assetKey}|${mode.value}${destinationPart}`);
      }
      status.value = result.message || "Undone";
    } catch (error) {
      status.value = `Undo failed: ${error.message}`;
    } finally {
      busy = false;
      refresh();
    }
  }

  /** In: none. Out: none; called by the configurer when another asset is shown.
   * Why: old feedback and undo keys must not be applied to a newly opened asset. */
  function assetChanged() {
    const state = configurer.inspect();
    assetKey = `${state.characterId ?? ""}|${state.variantId ?? ""}|${state.kind ?? ""}`;
    status.value = "";
    refresh();
  }

  /** In: none. Out: none; removes the controls.
   * Why: disposing a configurer must not leave a dangling save UI in the host. */
  function dispose() {
    element.remove();
  }

  return { element, assetChanged, refresh, dispose };
}
