/**
 * asset-configurer-view.js: host the shared viewer as the editor's Asset view (in place).
 *
 * INDEX
 *   createConfigurerView     create the editor host without mounting a viewer yet
 *     openConfigurer         switch to the Asset view on a scene sprite's source asset
 *     closeConfigurer        switch back to the Scene view
 *     isOpen                 whether the Asset view owns editor input
 *     syncAvailability       enable the view switch's Asset button only with a selected sprite
 *     handleToggleKey        Shift+E switches view, backtick maximizes a panel
 *     handleEscapeKey        Escape with nothing nested open: back to the Scene view (B-092)
 *     handleHelpKey          "?" toggles the configurer's shortcut help; Escape closes it first (B-076)
 *     placeViewer            internal: move the viewer's menus, save controls and bar into the editor's areas
 *     setView                internal: mark #app, lock scene controls, press the switch
 *     wireControls           connect the view switch, the entry button and the drop guard
 *   isToggleKey              internal: whether a keydown is Shift+E without other modifiers
 *   isHelpKey                internal: whether a keydown is "?" without Ctrl, Meta or Alt
 *   keepsEscape              internal: whether the focused field uses Escape itself
 *
 * NOTES
 *   DECISIONS 2026-12-16 (Q1-Q2): the configurer is an alternate view, not a dialog. The
 *   viewer's preview fills the stage area (#asset-view-stage; the scene stays mounted under
 *   it), its menus fill the right panel (#asset-panel), and its bar (zoom, rotation,
 *   background, status) sits in the bottom strip (#asset-view-strip). `#app[data-view]`
 *   is "scene" or "asset". Save controls use the top bar (#asset-save-slot). The Asset view
 *   hides the Scene stage, panel content, Guides and zoom and locks Scene controls.
 *   Keys reach main.js onKeyDown, which hands them here while the view is open; the
 *   configurer's own Escape consumers (part box, pickers, step menu, help) stop the event
 *   first, so one Escape closes one thing ("one at a time", DECISIONS 2026-12-15).
 */
import { createAssetWorkspace } from "./asset-workspace.js";
import { isTypingTarget } from "./typing-target.js";

/** In: the viewer factory, resolveTarget(spriteId), getActiveSprite(), saveAdapter, optional
 *   help { toggle(), close() -> wasOpen } (the configurer-view shortcut help, B-076), elements
 *   { app, previewHost, panelHost, stripHost, sceneBtn, assetBtn, openBtn, panelTitle, sceneControls[] }.
 * Out: { openConfigurer, closeConfigurer, isOpen, syncAvailability, handleToggleKey,
 *   handleEscapeKey, wireControls }.
 * Why: a single viewer preserves drafts across openings; edits reach the scene only through
 *   the per-sprite callbacks resolveTarget puts in the options (B-052). */
export function createConfigurerView({ createAssetConfigurer, resolveTarget, getActiveSprite, saveAdapter = null, help = null, elements }) {
  const { app, previewHost, panelHost, stripHost, sceneBtn, assetBtn, openBtn, panelTitle, sceneControls = [] } = elements;
  const sceneTitle = panelTitle.textContent;
  let viewer = null;
  let workspace = null;
  let opener = null;
  let open = false;

  /** In: scene sprite ID and the control that opened the view.
   * Out: none; switches to the Asset view and loads the preview if the asset is available.
   * Why: every entry point (row Edit, Configure asset, the switch, Shift+E) targets an asset
   *   without activating its scene sprite. */
  function openConfigurer(spriteId, trigger) {
    if (open) return;
    const target = resolveTarget(spriteId);
    if (!target) return;
    opener = trigger;
    if (!viewer) {
      viewer = createAssetConfigurer({ host: previewHost, saveAdapter });
      placeViewer(viewer);
      workspace = createAssetWorkspace(app, viewer, panelHost.closest("#settings-panel"));
    }
    setView(true);
    viewer.showCharacter(target.character, target.options);
    workspace.enter(target);
    assetBtn.focus({ preventScroll: true });
  }

  /** In: none. Out: none; back to the Scene view, preview unloaded, drafts kept, focus returned.
   * Why: the scene stayed mounted under the Asset view, so only the preview is released. */
  function closeConfigurer() {
    if (!open) return;
    workspace.leave();
    setView(false);
    viewer?.showCharacter(null);
    help?.close();
    const back = opener?.isConnected && opener.getClientRects().length ? opener : sceneBtn;
    back.focus({ preventScroll: true });
    opener = null;
  }

  /** In: none. Out: whether the Asset view is showing.
   * Why: main.js routes keys and guards scene tools (perspective) by it. */
  function isOpen() {
    return open;
  }

  /** In: none. Out: none; the switch's Asset button is disabled without a selected sprite.
   * Why: like Configure asset, the switch opens the selected sprite; main.js calls this when
   *   the selection changes. */
  function syncAvailability() {
    assetBtn.disabled = !open && !getActiveSprite();
  }

  /** In: a viewer from createAssetConfigurer. Out: none; its save controls, bar and menus sit in the editor's areas.
   * Why: Q2: the bar goes to the bottom strip and the menus to the right panel; the viewer
   *   returns these elements for hosts to place, and its listeners live on the elements. */
  function placeViewer(view) {
    const save = view.bar.querySelector("[data-viewer-save]");
    if (save) app.querySelector("#asset-save-slot").append(save);
    stripHost.append(view.bar);
    panelHost.append(view.tools);
  }

  /** In: whether the Asset view shows. Out: none; updates #app, the switch and scene controls.
   * Why: style.css swaps the areas from #app[data-view]; inert keeps scene-changing controls
   *   (Scenes, Add, Edit, Clear, Preview, Export, ...) from editing the scene under the view. */
  function setView(on) {
    open = on;
    app.dataset.view = on ? "asset" : "scene";
    previewHost.hidden = !on;
    panelHost.classList.toggle("hidden", !on);
    stripHost.hidden = !on;
    sceneBtn.setAttribute("aria-pressed", String(!on));
    assetBtn.setAttribute("aria-pressed", String(on));
    for (const control of sceneControls) control.inert = on;
    // PLACEHOLDER: not designed (wording).
    panelTitle.textContent = on ? "Asset settings" : sceneTitle;
    syncAvailability();
  }

  /** In: a keydown event. Out: true when Shift+E or the panel shortcut was handled.
   * Why: B-077 (owner): Shift+E opens the Asset view on the selected sprite like the
   *   "Configure asset" button (nothing selected or button disabled: no-op), and closes it
   *   again. Side effects: preventDefault on a consumed key; opens or closes. */
  function handleToggleKey(ev) {
    if (open && workspace.handleKey(ev)) return true;
    if (!isToggleKey(ev) || isTypingTarget(ev.target)) return false;
    ev.preventDefault();
    if (open) closeConfigurer();
    else if (!openBtn.disabled) openConfigurer(getActiveSprite()?.id, openBtn);
    return true;
  }

  /** In: a keydown event that reached onKeyDown while the view is open.
   * Out: true when it was Escape (acted on or left to the focused field).
   * Why: B-092 (owner: "an alternate view, not a menu"): Escape goes back to the Scene view.
   *   Nested things consumed their Escape before it got here; a search field with text keeps
   *   it to clear itself, as with the former dialog. */
  function handleEscapeKey(ev) {
    if (ev.key !== "Escape") return false;
    if (keepsEscape(ev.target)) return true;
    ev.preventDefault();
    closeConfigurer();
    return true;
  }

  /** In: a keydown event (window, capture phase). Out: none; with the view open, "?" outside a
   *   text field toggles the help and Escape with the help showing closes only the help.
   * Why: B-076: "?" shows the configurer's shortcuts; the open help takes the first Escape, so
   *   neither a configurer Escape handler nor the view's own Escape runs. Side effects: a
   *   consumed key is prevented and stopped. */
  function handleHelpKey(ev) {
    if (!help || !open) return;
    if (ev.key === "Escape") {
      if (!help.close()) return;
    } else if (!isHelpKey(ev) || isTypingTarget(ev.target)) return;
    else help.toggle();
    ev.preventDefault();
    ev.stopPropagation();
  }

  /** In: none. Out: none; wires the view switch, the entry button and the drop guard.
   * Why: "?" and the help's Escape are caught on window in the capture phase, before any
   *   configurer key handler; drops anywhere in the editor must not switch the library while
   *   the Asset view shows (the former modal dialog stopped them). */
  function wireControls() {
    window.addEventListener("keydown", handleHelpKey, true);
    openBtn.addEventListener("click", () => openConfigurer(getActiveSprite()?.id, openBtn));
    assetBtn.addEventListener("click", () => openConfigurer(getActiveSprite()?.id, openBtn));
    sceneBtn.addEventListener("click", closeConfigurer);
    for (const type of ["dragenter", "dragover", "dragleave", "drop"]) {
      app.addEventListener(type, (ev) => {
        if (!open) return;
        ev.stopPropagation();
        if (type === "drop") ev.preventDefault(); // Do not navigate the editor to a dropped file.
      }, true);
    }
    setView(false);
  }

  return { openConfigurer, closeConfigurer, isOpen, syncAvailability, handleToggleKey, handleEscapeKey, wireControls };
}

/** In: a keydown event. Out: true for Shift+E with no Ctrl, Meta or Alt.
 * Why: plain E (also Caps Lock "E" without Shift) toggles edit mode, so the Shift key,
 *   not the letter's case, picks the configurer shortcut. */
function isToggleKey(ev) {
  return (ev.key === "e" || ev.key === "E") && ev.shiftKey && !ev.ctrlKey && !ev.metaKey && !ev.altKey;
}

/** In: a keydown event. Out: true for "?" with no Ctrl, Meta or Alt (Shift is how "?" is typed).
 * Why: same key and modifier rule as the editor's "?" in main.js onKeyDown. */
function isHelpKey(ev) {
  return ev.key === "?" && !ev.ctrlKey && !ev.metaKey && !ev.altKey;
}

/** In: the keydown target. Out: true for a search field with text.
 * Why: the browser clears a search field on Escape; that press must not also leave the view. */
function keepsEscape(target) {
  return target instanceof HTMLInputElement && target.type === "search" && target.value !== "";
}
