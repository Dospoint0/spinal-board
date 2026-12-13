/**
 * picker-view.js: the picker window: folder tabs, search, card visibility, open and close.
 *
 * INDEX
 *   createPickerView         picker window state (mode, open folder) and its functions
 *     buildPicker            rebuild tabs and cards for the current library
 *     onPickerCellClick      route a card click by the picker mode
 *     renderPickerFolders    draw tabs, breadcrumbs and folder chips for the open folder
 *     showPickerFolder       open one folder (clears the search)
 *     applyPickerView        show the cards of the open folder or search, update the status line
 *     fitPickerStrips        switch an over-full tab strip to one scrolling line
 *     setPickerThumbnailSize apply the card size slider value
 *     openPicker             show the picker in "add" or "change" mode
 *     closePicker            hide the picker and stop preview work
 *     refreshPickerCells     mark cards on stage, or the active sprite's character
 */
import { indexPickerFolders, sortedPickerFolders, folderWithin } from "./folder-tree.js";
import { buildPickerCards, makeFolderButton } from "./picker-cards.js";

/** In: ctx { scene, charactersById, shared (CHARACTERS), gridCells, previews,
 *   changeActiveSpriteCharacter(id), toggleSprite(id), elements }, and parts
 *   (the other picker parts' functions: buildLibraryEmpty, setFolderStatus,
 *   isLibrarySwitchInProgress; looked up when called).
 * Out: { buildPicker, applyPickerView, showPickerFolder, fitPickerStrips,
 *   setPickerThumbnailSize, openPicker, closePicker, refreshPickerCells }.
 * Why: one place owns which folder is open and whether a pick adds or replaces. */
export function createPickerView(ctx, parts) {
  const { scene, charactersById, shared, gridCells, previews } = ctx;
  const {
    picker, pickerSearch, pickerZoom, pickerTabs, pickerBreadcrumbs, pickerSubtabs,
    pickerGrids, pickerGrid, pickerEmpty, pickerStatus, pickerFolderRow,
  } = ctx.elements;
  const pickerRoots = new Map();
  const assetFolders = new Map();
  // Prefer the user's library on open; bundled examples remain a separate tab.
  let activePickerFolder;
  /** "add" = multi-select add/remove; "change" = replace the active sprite. */
  let pickerMode = "add";

  /** In: none (reads shared.CHARACTERS). Out: no return value; replaces tabs and cards.
   * Why: runs at boot and after a library switch in this tab. */
  function buildPicker() {
    indexPickerFolders(shared.CHARACTERS, pickerRoots, assetFolders);
    activePickerFolder = sortedPickerFolders(pickerRoots).find((folder) => folder.name !== "examples") ?? pickerRoots.get("examples");
    gridCells.clear();
    pickerGrid.replaceChildren();
    pickerTabs.replaceChildren();
    if (!pickerRoots.size) {
      pickerGrids.appendChild(parts.buildLibraryEmpty());
      return;
    }
    for (const folder of sortedPickerFolders(pickerRoots)) {
      const button = makeFolderButton(folder, "picker-tab", () => showPickerFolder(folder));
      button.dataset.tab = folder.name;
      pickerTabs.appendChild(button);
    }
    pickerGrid.appendChild(buildPickerCards({
      characters: shared.CHARACTERS, assetFolders, gridCells, previews, onPick: onPickerCellClick,
    }));
  }

  /** In: asset id of the clicked card. Out: no return value.
   * Why: "change" mode replaces the active sprite's character; "add" toggles the asset. */
  function onPickerCellClick(id) {
    if (pickerMode === "change") ctx.changeActiveSpriteCharacter(id);
    else ctx.toggleSprite(id);
  }

  /** In: searching (true while the search box has terms).
   * Out: no return value; redraws tabs state, breadcrumbs and chips.
   * Why: folders act as filters: a folder shows every asset nested below it, and
   *   the chip row narrows the view to one subfolder. In a folder without
   *   subfolders the row keeps showing its siblings ("All" returns to the parent). */
  function renderPickerFolders(searching) {
    const path = [];
    for (let folder = activePickerFolder; folder; folder = folder.parent) path.unshift(folder);

    for (const button of pickerTabs.children) {
      const active = !searching && button.dataset.tab === path[0]?.name;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    }

    pickerBreadcrumbs.replaceChildren();
    pickerSubtabs.replaceChildren();
    const showPath = !searching && (path.length > 1 || activePickerFolder?.children.size > 0);
    pickerBreadcrumbs.classList.toggle("hidden", !showPath);
    pickerSubtabs.classList.add("hidden");
    if (!showPath) return;

    for (const folder of path) {
      if (folder === activePickerFolder) {
        const current = document.createElement("span");
        current.textContent = folder.label;
        current.title = folder.path;
        current.setAttribute("aria-current", "location");
        pickerBreadcrumbs.appendChild(current);
      } else {
        pickerBreadcrumbs.appendChild(makeFolderButton(folder, "picker-crumb", () => showPickerFolder(folder, true)));
      }
    }
    pickerBreadcrumbs.scrollLeft = pickerBreadcrumbs.scrollWidth;

    const filterBase = activePickerFolder.children.size ? activePickerFolder : activePickerFolder.parent;
    if (filterBase) {
      const all = makeFolderButton(filterBase, "picker-tab picker-folder picker-all", () => showPickerFolder(filterBase, true));
      all.textContent = "All";
      all.dataset.all = "";
      all.setAttribute("aria-label", `All of ${filterBase.label}`);
      all.title = `Everything in ${filterBase.path}`;
      pickerSubtabs.appendChild(all);
      for (const child of sortedPickerFolders(filterBase.children)) {
        const button = makeFolderButton(child, "picker-tab picker-folder", () => showPickerFolder(child, true));
        button.dataset.subtab = child.name;
        pickerSubtabs.appendChild(button);
      }
      for (const button of pickerSubtabs.children) {
        const active = button === all ? filterBase === activePickerFolder : button.dataset.subtab === activePickerFolder.name && filterBase !== activePickerFolder;
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", String(active));
      }
    }
    pickerSubtabs.classList.toggle("hidden", !pickerSubtabs.childElementCount);
  }

  /** In: folder node; moveFocus (true for chip and breadcrumb clicks).
   * Out: no return value; opens the folder and clears the search.
   * Why: after going up a level, focus returns to the chip of the folder just left. */
  function showPickerFolder(folder, moveFocus = false) {
    const previous = activePickerFolder;
    activePickerFolder = folder;
    pickerSearch.value = "";
    applyPickerView();
    if (moveFocus) {
      const chips = [...pickerSubtabs.children];
      const backTo = chips.find((child) => previous?.parent === folder && child.dataset.subtab === previous.name);
      (backTo ?? chips.find((child) => child.classList.contains("active")) ?? pickerSubtabs.firstElementChild ?? pickerGrids).focus();
    }
  }

  /** In: none (reads the search box, open folder and mode).
   * Out: no return value; shows matching cards and sets the status and empty text.
   * Why: search spans the whole library; otherwise the open folder filters. */
  function applyPickerView() {
    const terms = pickerSearch.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const searching = terms.length > 0;
    pickerGrid.classList.toggle("searching", searching);
    renderPickerFolders(searching);
    fitPickerStrips();
    previews.resetPickerPreviews();

    let count = 0;
    pickerGrids.scrollTop = 0;
    for (const [id, cell] of gridCells) {
      const visible = searching ? terms.every((term) => cell.searchText.includes(term)) : folderWithin(cell.folder, activePickerFolder);
      cell.root.style.display = visible ? "" : "none";
      if (!visible) continue;
      count++;
      if (cell.previews && cell.previews.get(id) === undefined) previews.observePreview(cell.root);
    }
    refreshPickerCells();
    pickerEmpty.hidden = !pickerRoots.size || count > 0;
    pickerEmpty.textContent = searching ? "No assets match your search." : "This folder has no assets.";

    if (!pickerRoots.size) {
      pickerStatus.textContent = "No assets found.";
    } else if (pickerMode === "change") {
      const active = scene.getActiveSprite();
      const activeName = charactersById.get(active?.characterId)?.name ?? "the current element";
      pickerStatus.textContent = `Pick a character to replace ${activeName}`;
    } else {
      const noun = searching ? "result" : "asset";
      pickerStatus.textContent = `${count} ${noun}${count === 1 ? "" : "s"}${searching ? " across the library" : ""}`;
    }
  }

  /** In: none. Out: no return value; toggles .scroll on the tab and chip strips.
   * Why: strips wrap onto up to two rows (CSS); when more would be needed the
   *   strip becomes ONE horizontally scrolling line so many folders never eat the
   *   panel's height. Re-run whenever the strips change or the window resizes. */
  function fitPickerStrips() {
    for (const el of [pickerTabs, pickerSubtabs]) {
      if (el.clientHeight <= 0) continue; // hidden — measured when shown
      const left = el.scrollLeft;
      el.classList.remove("scroll");
      el.classList.toggle("scroll", el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1);
      el.scrollLeft = left;
    }
  }

  /** In: card width in px (string or number). Out: no return value.
   * Why: the slider itself clamps the value, so it stays the single source of truth. */
  function setPickerThumbnailSize(value) {
    pickerZoom.value = value;
    pickerGrid.style.setProperty("--picker-card-size", `${pickerZoom.value}px`);
    pickerZoom.setAttribute("aria-valuetext", `${pickerZoom.value} pixels wide`);
    previews.schedulePickerPreviews();
  }

  /** In: mode, "add" (default) or "change". Out: no return value.
   * Why: every open starts fresh: empty search, collapsed path row, focus in search. */
  function openPicker(mode = "add") {
    pickerMode = mode === "change" ? "change" : "add";
    picker.classList.toggle("change-mode", pickerMode === "change");
    picker.classList.remove("hidden");
    pickerSearch.value = "";
    pickerFolderRow.classList.add("hidden"); // fresh open: collapsed path row
    if (!parts.isLibrarySwitchInProgress()) parts.setFolderStatus("");
    applyPickerView();
    pickerSearch.focus();
  }

  /** In: none. Out: no return value; hides the picker in "add" mode.
   * Why: preview rendering stops while nobody can see the cards. */
  function closePicker() {
    pickerMode = "add";
    picker.classList.remove("change-mode");
    picker.classList.add("hidden");
    previews.resetPickerPreviews();
  }

  /** In: none (reads the stage's sprites).
   * Out: no return value; toggles the ✓ badge, or in change mode the current-character mark.
   * Why: called whenever sprites are added, removed or changed. */
  function refreshPickerCells() {
    const onStage = new Set([...scene.sprites.values()].map((s) => s.characterId));
    const activeChar = pickerMode === "change" ? scene.getActiveSprite()?.characterId : null;
    for (const [id, cell] of gridCells) {
      cell.root.classList.toggle("on-stage", pickerMode !== "change" && onStage.has(id));
      cell.root.classList.toggle("current-char", pickerMode === "change" && id === activeChar);
    }
  }

  return {
    buildPicker, applyPickerView, showPickerFolder, fitPickerStrips,
    setPickerThumbnailSize, openPicker, closePicker, refreshPickerCells,
  };
}
