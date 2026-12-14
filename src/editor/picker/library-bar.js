/**
 * library-bar.js: show which library is loaded: the picker's library bar, its
 * status line, the path entry and the empty-library message.
 *
 * INDEX
 *   createLibraryBar      the library bar's display functions
 *     setFolderStatus     show a message under the library bar ("" hides it)
 *     renderLibraryBar    fill the bar from the loaded library
 *     browserLibraryNote  one line on where the static editor keeps the chosen library
 *     reconnectActions    "Allow access" / "Choose another folder" buttons
 *     buildLibraryEmpty   the picker body for a library with nothing in it
 *     showPathEntry       open the typed-path row with the current folder filled in
 *   escapeHtml            escape text placed inside the empty-library markup
 */
import { supportsFolderAccess } from "../../library/browser-library.js";

/** Plain-language summary of what the scanner looks for. */
const LIBRARY_HELP = `Spinal Board looks for Spine skeletons (<code>.skel</code> or <code>.json</code> with a matching <code>.atlas</code> and its <code>.png</code> textures — Spine 3.7 to 4.1), Live2D models, images, GIFs and videos.`;

/** In: text. Out: the text with HTML special characters escaped.
 * Why: folder names are user data inserted into innerHTML. */
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/** In: ctx { shared (LIBRARY, localLibrary, folderNeedsPermission), browserMode,
 *   desktopBridge, elements }, and parts (chooseLibraryFolder,
 *   reconnectLibraryFolder, isLibraryThisTabOnly; looked up when called).
 * Out: { setFolderStatus, renderLibraryBar, reconnectActions, buildLibraryEmpty,
 *   showPathEntry }.
 * Why: what the user sees about the library stays apart from how it is switched. */
export function createLibraryBar(ctx, parts) {
  const { shared, browserMode, desktopBridge } = ctx;
  const {
    pickerFolderStatus, pickerLibraryPath, pickerLibraryWarn, pickerWarnings,
    pickerFolderBtn, pickerPathBtn, pickerFolderReset, pickerFolderRow, pickerFolderInput,
  } = ctx.elements;

  /** In: message ("" hides the line), { error } to style it as an error.
   * Out: no return value.
   * Why: one status line reports scans, refusals and failures. */
  function setFolderStatus(message, { error = false } = {}) {
    pickerFolderStatus.textContent = message;
    pickerFolderStatus.classList.toggle("error", !!error);
    pickerFolderStatus.classList.toggle("hidden", !message);
  }

  /** In: none (reads the loaded library). Out: no return value.
   * Why: the bar names the folder being read and enables only the actions this
   *   build supports (desktop, server or static browser editor). */
  function renderLibraryBar() {
    const { LIBRARY, folderNeedsPermission } = shared;
    // LRM marks keep the path's slashes in place inside the RTL (end-visible) box.
    pickerLibraryPath.textContent = LIBRARY.root
      ? `\u200e${LIBRARY.root}${parts.isLibraryThisTabOnly() ? " (this tab only)" : ""}\u200e`
      : folderNeedsPermission
        ? `${folderNeedsPermission.name} (needs permission)`
        : (browserMode ? "No local folder selected" : "Built-in list (no library server)");
    pickerLibraryPath.title = LIBRARY.root ?? folderNeedsPermission?.name ?? "";
    const n = LIBRARY.warnings.length;
    pickerLibraryWarn.classList.toggle("hidden", !n);
    pickerLibraryWarn.textContent = `⚠ ${n} skipped`;
    pickerWarnings.textContent = LIBRARY.warnings.join("\n");
    // Without the desktop bridge "Choose folder…" is the path entry itself.
    pickerPathBtn.classList.toggle("hidden", !desktopBridge);
    for (const b of [pickerFolderBtn, pickerPathBtn, pickerFolderReset]) b.disabled = !browserMode && !LIBRARY.live;
    if (browserMode) {
      pickerFolderReset.textContent = "Clear local library";
      pickerFolderReset.disabled = !shared.localLibrary && !folderNeedsPermission;
    }
  }

  /** In: none. Out: one sentence for the empty-library tip.
   * Why: what is stored depends on whether the browser can remember folders. */
  function browserLibraryNote() {
    return supportsFolderAccess()
      ? "Your files stay where they are. The browser only remembers which folder you chose."
      : "This browser saves a copy if it fits in site storage. Otherwise, the folder is available only in this tab until you reload.";
  }

  /** In: actions container element. Out: no return value; appends two buttons.
   * Why: a remembered folder that needs permission again is offered the same
   *   way on the stage and in the picker. */
  function reconnectActions(actions) {
    const allow = document.createElement("button");
    allow.type = "button";
    allow.className = "primary";
    allow.textContent = `Allow access to “${shared.folderNeedsPermission.name}”`;
    allow.addEventListener("click", parts.reconnectLibraryFolder);
    const other = document.createElement("button");
    other.type = "button";
    other.textContent = "Choose another folder…";
    other.addEventListener("click", parts.chooseLibraryFolder);
    actions.append(allow, other);
  }

  /** In: none (reads the loaded library). Out: a new element for the picker body.
   * Why: an empty library explains what the scanner looks for and how to pick a folder. */
  function buildLibraryEmpty() {
    const { LIBRARY, folderNeedsPermission } = shared;
    const box = document.createElement("div");
    box.className = "library-empty";
    if (folderNeedsPermission) {
      box.innerHTML = `
      <h2>Reconnect your library</h2>
      <p>Your browser needs your OK to read <code>${escapeHtml(folderNeedsPermission.name)}</code> again.</p>`;
      const actions = document.createElement("div");
      actions.className = "stage-empty-actions";
      actions.style.justifyContent = "flex-start";
      reconnectActions(actions);
      box.appendChild(actions);
      return box;
    }
    const where = LIBRARY.root
      ? `<p class="library-empty-path">Looking in <code>${escapeHtml(LIBRARY.root)}</code></p>`
      : "";
    box.innerHTML = `
    <h2>No characters found in this library</h2>
    ${where}
    <p>${LIBRARY_HELP}</p>
    <p>Pick the folder you downloaded or extracted — any of these layouts work:</p>
    <ul>
      <li>a folder of character folders, e.g. <code>BD2 Spines\\char000101\\char000101.skel</code></li>
      <li>a single character folder, or a folder with loose <code>.skel</code> + <code>.atlas</code> files</li>
      <li>a library of tabs, e.g. <code>content\\characters\\…</code> and <code>content\\media\\…</code></li>
    </ul>`;
    const actions = document.createElement("div");
    actions.className = "stage-empty-actions";
    actions.style.justifyContent = "flex-start";
    const choose = document.createElement("button");
    choose.type = "button";
    choose.className = "primary";
    choose.textContent = "Choose library folder…";
    choose.disabled = !browserMode && !LIBRARY.live;
    choose.addEventListener("click", parts.chooseLibraryFolder);
    actions.appendChild(choose);
    box.appendChild(actions);
    const tip = document.createElement("p");
    tip.style.marginTop = "12px";
    tip.textContent = browserMode ? `Choose or drop a folder. ${browserLibraryNote()}` : desktopBridge
      ? "Tip: you can also drag a folder onto this window."
      : "Tip: paste the folder's full path — in Windows Explorer, Shift + right-click the folder → “Copy as path”.";
    box.appendChild(tip);
    if (LIBRARY.warnings.length) {
      const warn = document.createElement("pre");
      warn.className = "picker-warnings";
      warn.style.border = "none";
      warn.style.padding = "0";
      warn.textContent = `Skipped:\n${LIBRARY.warnings.slice(0, 20).join("\n")}${LIBRARY.warnings.length > 20 ? `\n… and ${LIBRARY.warnings.length - 20} more` : ""}`;
      box.appendChild(warn);
    }
    return box;
  }

  /** In: none. Out: no return value; shows and focuses the path row.
   * Why: without a native folder dialog the user types or pastes a path. */
  function showPathEntry() {
    pickerFolderRow.classList.remove("hidden");
    if (!pickerFolderInput.value) pickerFolderInput.value = shared.LIBRARY.root || "";
    pickerFolderInput.focus();
    pickerFolderInput.select();
  }

  return { setFolderStatus, renderLibraryBar, reconnectActions, buildLibraryEmpty, showPathEntry };
}
