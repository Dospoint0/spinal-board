/**
 * picker.js: entry of the editor's picker sub-module; builds the library picker
 * and library switching from main.js's dependencies.
 *
 * INDEX
 *   createPicker   compose previews, picker view, library bar and switching; return what main.js calls
 *   wireControls   connect the picker's and library bar's controls (inside createPicker)
 *
 * NOTES
 *   The parts call each other through `parts`, an object filled right after
 *   they are created; they only look functions up in it when called.
 */
import { createPickerPreviews } from "./previews.js";
import { createPickerView } from "./picker-view.js";
import { createLibraryBar } from "./library-bar.js";
import { createLibrarySwitch } from "./library-switch.js";
import { initFolderDrop } from "./folder-drop.js";

const PICKER_ZOOM_KEY = "spinalBoard.pickerThumbnailSize";

/** In: deps {
 *     scene: SceneController; charactersById: its live id -> character Map;
 *     browserMode: true for the static editor without a library server;
 *     shared: accessor object with get/set LIBRARY, CHARACTERS, localLibrary,
 *       folderNeedsPermission, libraryRestoreError, loadingScene (owned by main.js);
 *     scenes: { saveCurrentSceneState(), getCurrentSceneRec() };
 *     changeActiveSpriteCharacter(id), toggleSprite(id): what a card click does;
 *     rebuildStageEmpty(): redraw the empty-stage guide after a library change;
 *     elements: { picker, pickerSearch, pickerZoom, pickerTabs, pickerBreadcrumbs,
 *       pickerSubtabs, pickerGrids, pickerGrid, pickerEmpty, pickerStatus, pickerClose,
 *       pickerFolderBtn, pickerPathBtn, pickerFolderRow, pickerFolderInput,
 *       pickerFolderApply, pickerFolderReset, pickerFolderStatus, pickerLibraryPath,
 *       pickerLibraryWarn, pickerWarnings, dropOverlay, status } }
 * Out: { openPicker, closePicker, refreshPickerCells, fitPickerStrips, buildPicker,
 *   chooseLibraryFolder, reconnectActions, thumbnailer, wireControls }
 * Why: everything comes in explicitly, so this sub-module never imports main.js. */
export function createPicker(deps) {
  // Native abilities offered by the desktop app's preload (electron/preload.cjs);
  // absent in the browser build.
  const desktopBridge = window.spinalBoard?.isDesktop ? window.spinalBoard : null;
  const gridCells = new Map(); // id -> card plus its folder and search data
  const previews = createPickerPreviews({ charactersById: deps.charactersById, gridCells, elements: deps.elements });
  const ctx = { ...deps, desktopBridge, gridCells, previews };
  const parts = {};
  Object.assign(parts, createLibraryBar(ctx, parts), createLibrarySwitch(ctx, parts), createPickerView(ctx, parts));
  const {
    picker, pickerClose, pickerSearch, pickerGrids, pickerZoom, pickerTabs, pickerBreadcrumbs,
    pickerSubtabs, pickerFolderBtn, pickerPathBtn, pickerFolderRow, pickerFolderInput,
    pickerFolderApply, pickerFolderReset, pickerLibraryWarn, pickerWarnings,
  } = deps.elements;

  /** In: none (uses deps.elements).
   * Out: no return value; adds the picker's and library bar's listeners, restores
   *   the card size, fills the library bar and enables folder drop.
   * Why: called from main.js's wireEvents at the same point as before, so
   *   listener order is unchanged. */
  function wireControls() {
    pickerClose.addEventListener("click", parts.closePicker);
    picker.addEventListener("click", (ev) => {
      if (ev.target === picker) parts.closePicker();
    });
    pickerSearch.addEventListener("input", parts.applyPickerView);
    pickerGrids.addEventListener("scroll", previews.schedulePickerPreviews, { passive: true });
    let thumbnailSize = pickerZoom.value;
    try {
      const stored = localStorage.getItem(PICKER_ZOOM_KEY);
      if (/^\d+$/.test(stored)) thumbnailSize = stored;
    } catch {}
    parts.setPickerThumbnailSize(thumbnailSize);
    pickerZoom.addEventListener("input", () => {
      parts.setPickerThumbnailSize(pickerZoom.value);
      try {
        localStorage.setItem(PICKER_ZOOM_KEY, pickerZoom.value);
      } catch {}
    });

    // Library bar: choose/paste/reset the library folder.
    pickerFolderBtn.addEventListener("click", parts.chooseLibraryFolder);
    pickerPathBtn.addEventListener("click", () => {
      if (pickerFolderRow.classList.contains("hidden")) parts.showPathEntry();
      else pickerFolderRow.classList.add("hidden");
    });
    const applyTypedPath = () => {
      const dir = pickerFolderInput.value.trim();
      if (!dir) parts.setFolderStatus("Enter the folder's path (or press Default).", { error: true });
      else parts.switchLibrary(dir);
    };
    pickerFolderApply.addEventListener("click", applyTypedPath);
    pickerFolderReset.addEventListener("click", () => deps.browserMode ? parts.switchBrowserLibrary(() => null) : parts.switchLibrary("", { allowEmpty: true }));
    pickerFolderInput.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        applyTypedPath();
      }
    });
    pickerLibraryWarn.addEventListener("click", () => pickerWarnings.classList.toggle("hidden"));
    parts.renderLibraryBar();
    initFolderDrop(ctx, parts);
    // Scroll long folder strips / breadcrumb paths horizontally with the wheel.
    for (const strip of [pickerTabs, pickerBreadcrumbs, pickerSubtabs]) {
      strip.addEventListener(
        "wheel",
        (ev) => {
          if (ev.deltaY && strip.scrollWidth > strip.clientWidth) {
            strip.scrollLeft += ev.deltaY;
            ev.preventDefault();
          }
        },
        { passive: false }
      );
    }
  }

  return {
    openPicker: parts.openPicker,
    closePicker: parts.closePicker,
    refreshPickerCells: parts.refreshPickerCells,
    fitPickerStrips: parts.fitPickerStrips,
    buildPicker: parts.buildPicker,
    chooseLibraryFolder: parts.chooseLibraryFolder,
    reconnectActions: parts.reconnectActions,
    thumbnailer: previews.thumbnailer,
    wireControls,
  };
}
