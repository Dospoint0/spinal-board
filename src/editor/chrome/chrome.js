/**
 * chrome.js: entry of the editor's chrome sub-module; screen layouts and panel
 * tabs, preview, popover closing, the stage refit on resize, the status toast,
 * the top bar's overflow menu and the site controls (theme, sound, credits, disclaimer).
 *
 * INDEX
 *   createChrome        compose the chrome parts; return what main.js calls
 *   restorePanelState   restore layout tabs and start the status toast at boot (inside createChrome)
 *   initSiteControls    wire the sound toggle, credits, theme and disclaimer (inside createChrome)
 *   wireControls        panel buttons, outside-click closing, preview button, top-bar overflow (inside createChrome)
 *   wireStageResize     refit the stage and everything on it on resize (inside createChrome)
 */
import { createLayoutTabs } from "./layout-tabs.js";
import { createPreview } from "./preview.js";
import { createTopBarOverflow } from "./top-bar-overflow.js";
import { initStatusToast } from "./status-toast.js";
import { initCredits, initDisclaimer, initSoundToggle, initTheme } from "./site-chrome.js";

/** In: deps {
 *     scene: SceneController; other sub-modules' factory results: stageInteraction
 *     (../stage/), guideTools (../guide-tools/), inspector (../inspector/),
 *     picker (../picker/), sprites (../sprites/), viewZoom (../view-zoom/: applyView on preview);
 *     elements: { stage, statusEl, previewBtn, previewHint, panelToggle, panelOpen,
 *       popovers: the popover panels (scenes, shortcut help, top-bar overflow) closed by
 *       an outside click and on entering preview,
 *       topBarOverflow: { bar, wrap, button, panel, list } (see top-bar-overflow.js) } }
 * Out: { setPreview, toggleAllUiParts, closeTopBarOverflow, restorePanelState,
 *   initSiteControls, wireControls, wireStageResize }
 * Why: everything comes in explicitly, so this sub-module never imports main.js. */
export function createChrome(deps) {
  const ctx = { ...deps };
  const parts = {};
  Object.assign(parts, createLayoutTabs(ctx), createPreview(ctx), createTopBarOverflow(ctx));
  const { scene, guideTools, stageInteraction, picker } = deps;
  const { stage, statusEl, previewBtn, popovers, panelToggle, panelOpen } = deps.elements;

  /** In: none.
   * Out: no return value; applies the saved layout tabs, then starts the status toast.
   * Why: one boot step, run after the guides are restored and before the perspective tool. */
  function restorePanelState() {
    parts.restoreLayoutTabs();
    initStatusToast(statusEl);
  }

  /** In: none.
   * Out: no return value; wires the site controls in their boot order.
   * Why: main.js runs this right after ../sfx.js initSound; the credits dialog adds
   *   a document keydown listener, so the order stays fixed. */
  function initSiteControls() {
    initSoundToggle();
    initCredits();
    initTheme();
    initDisclaimer();
  }

  /** In: none (uses deps.elements).
   * Out: no return value; wires the panel close/open buttons, the document click that
   *   closes open popovers, the preview button and the top bar's overflow menu (B-067).
   * Why: called from main.js's wireEvents where the panel listeners were added, so the
   *   document click listener keeps its place. */
  function wireControls() {
    // Settings panel toggle (persisted).
    panelToggle.addEventListener("click", () => parts.setPanelCollapsed(true));
    panelOpen.addEventListener("click", () => parts.setPanelCollapsed(false));
    // Clicking outside an open popover (scenes, shortcut help) closes it; their
    // toggle buttons stop the click (the layers list is docked, B-039).
    document.addEventListener("click", (ev) => {
      for (const panel of popovers) {
        if (!panel.classList.contains("hidden") && !panel.contains(ev.target)) panel.classList.add("hidden");
      }
    });
    previewBtn.addEventListener("click", () => parts.setPreview(!document.body.classList.contains("preview")));
    parts.wireTopBarOverflow();
  }

  /** In: none.
   * Out: no return value; refits on window resize and stage resize, and once on the next frame.
   * Why: called last in wireEvents (same window listener order); sprites are refitted,
   *   not re-laid-out, and guides, overlays and picker strips follow. */
  function wireStageResize() {
    const resizeHandler = () => {
      scene.relayout();
      guideTools.getPerspective()?.onStageResize();
      guideTools.updateGuidesOverlay();
      stageInteraction.updateEditOverlays();
      picker.fitPickerStrips();
    };
    window.addEventListener("resize", resizeHandler);
    const stageObserver = new ResizeObserver(resizeHandler);
    stageObserver.observe(stage);
    requestAnimationFrame(resizeHandler);
  }

  return {
    setPreview: parts.setPreview,
    toggleAllUiParts: parts.toggleAllUiParts,
    closeTopBarOverflow: parts.closeTopBarOverflow,
    restorePanelState,
    initSiteControls,
    wireControls,
    wireStageResize,
  };
}
