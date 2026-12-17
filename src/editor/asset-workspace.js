/**
 * asset-workspace.js: panel controls for the editor's Asset view.
 *
 * INDEX
 *   createAssetWorkspace     bind the panel controls once per viewer
 *     togglePanel            collapse a side or bring it back from a temporary layout
 *     syncPanels             reflect the current layout in accessible panel controls
 *     exitMaximize           return to the previous layout
 *     toggleFocus            hide both sides without losing individual collapse settings
 *     handleKey              toggle the panel under the pointer
 *     enter / leave          attach and release per-asset reading state
 *   addSplitter              resize one panel by dragging or reset it by double-clicking
 *     resize                 apply a bounded width to the active drag
 */
import { isTypingTarget } from "./typing-target.js";
import { rememberAssetPosition } from "./asset-position.js";

/** In: editor root, mounted viewer and settings panel.
 * Out: session controls for opening, closing and keyboard handling.
 * Why: keep the Scene layout independent from the Asset view.
 * Side effects: installs panel buttons and splitters. */
export function createAssetWorkspace(app, viewer, settings) {
  const left = viewer.element.querySelector("[data-viewer-side]");
  const focus = app.querySelector("#asset-focus");
  const positions = new Map();
  let remember = null;

  addSplitter(app, left, "left", 180);
  addSplitter(app, settings, "right", 280);
  focus.addEventListener("click", toggleFocus);
  for (const side of ["left", "right"]) {
    const button = app.querySelector(`#asset-toggle-${side}`);
    button.addEventListener("click", () => togglePanel(side));
  }

  /** In: panel name. Out: none, updates panel visibility.
   * Why: a hidden side can be brought back even from focus mode. */
  function togglePanel(side) {
    const hidden = `asset-${side}-hidden`;
    const reveal = app.classList.contains("asset-focus") || !!app.dataset.assetMax;
    exitMaximize();
    if (app.classList.contains("asset-focus")) toggleFocus();
    app.classList.toggle(hidden, !reveal && !app.classList.contains(hidden));
    syncPanels();
  }

  /** In: none. Out: none. Why: temporary layouts override the saved panel preferences.
   * Side effects: updates both buttons when focus or maximization changes. */
  function syncPanels() {
    for (const side of ["left", "right"]) {
      const button = app.querySelector(`#asset-toggle-${side}`);
      const visible = app.dataset.assetMax ? app.dataset.assetMax === side :
        !app.classList.contains("asset-focus") && !app.classList.contains(`asset-${side}-hidden`);
      button.setAttribute("aria-expanded", String(visible && !button.disabled));
    }
  }

  /** In: none. Out: none, restores the layout underneath the maximized panel.
   * Why: temporary enlargement must not overwrite either panel width. */
  function exitMaximize() {
    delete app.dataset.assetMax;
  }

  /** In: none. Out: none, toggles panel visibility and button state.
   * Why: focus mode preserves the separate left and right preferences. */
  function toggleFocus() {
    exitMaximize();
    focus.setAttribute("aria-pressed", String(app.classList.toggle("asset-focus")));
    syncPanels();
  }

  /** In: keydown while configuring. Out: true when the shortcut was consumed.
   * Why: keyboard focus may be elsewhere than the hovered panel.
   * Side effects: toggles maximization and prevents the default action. */
  function handleKey(event) {
    if (event.key !== "`" || event.ctrlKey || event.altKey || event.metaKey ||
        event.shiftKey || event.defaultPrevented || isTypingTarget(event.target)) return false;
    if (event.repeat) return true;
    if (app.dataset.assetMax) exitMaximize();
    else if (settings.matches(":hover")) app.dataset.assetMax = "right";
    else if (left.matches(":hover")) app.dataset.assetMax = "left";
    else if (viewer.stage.matches(":hover")) app.dataset.assetMax = "preview";
    else return false;
    syncPanels();
    event.preventDefault();
    return true;
  }

  /** In: resolved target after showCharacter. Out: none, syncs controls.
   * Why: media has no Animations column. */
  function enter(target) {
    const empty = !left.childElementCount;
    app.classList.toggle("asset-no-left", empty);
    app.querySelector("#asset-toggle-left").disabled = empty;
    syncPanels();
    remember = rememberAssetPosition(app, viewer, target, positions);
  }

  /** In: none. Out: none, saves position and stops observing the preview.
   * Why: the lists disappear on unload and may be reused for another model. */
  function leave() {
    remember?.();
    remember = null;
    exitMaximize();
  }

  return { enter, leave, handleKey };
}

/** In: editor root, panel, edge name and minimum width in pixels.
 * Out: none, inserts a pointer handle alongside the scrolling content.
 * Why: capture keeps the drag active outside the divider, even over the canvas. */
function addSplitter(app, panel, side, minimum) {
  // PLACEHOLDER: not designed (divider controls).
  const handle = document.createElement("div");
  handle.id = `asset-resize-${side}`;
  handle.title = "Drag to resize, double-click to reset";
  const property = `--asset-${side}-width`;
  if (side === "left") panel.after(handle);
  else panel.querySelector("#asset-panel").prepend(handle);
  let drag = null;
  handle.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    handle.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, x: event.clientX, width: panel.getBoundingClientRect().width };
    event.preventDefault();
  });
  handle.addEventListener("pointermove", resize);
  handle.addEventListener("lostpointercapture", () => { drag = null; });
  handle.addEventListener("dblclick", () => app.style.removeProperty(property));

  /** In: captured pointer move. Out: none, sets the session width.
   * Why: opposite edges grow in opposite directions and must leave room for the preview. */
  function resize(event) {
    if (drag?.id !== event.pointerId) return;
    const delta = (event.clientX - drag.x) * (side === "left" ? 1 : -1);
    const width = Math.max(minimum, Math.min(drag.width + delta, innerWidth * 0.45));
    app.style.setProperty(property, `${width}px`);
  }
}
