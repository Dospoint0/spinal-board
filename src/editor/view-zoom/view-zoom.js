/**
 * view-zoom.js: entry of the editor's view-zoom sub-module: the stage view
 * zoom (10%–800%). View only: it never changes the scene, its saved layout,
 * sprite positions or exports, and it is not saved anywhere.
 *
 * INDEX
 *   createViewZoom   compose the part; return what main.js calls
 *   setZoom          clamp and apply a zoom around an anchor, show it in the field (inside createViewZoom)
 *   fit              back to Fit = 100% (inside createViewZoom)
 *   applyView        re-apply the view: preview shows 100%, stage resizes (inside createViewZoom)
 *   renderField      show the zoom in percent in the zoom field (inside createViewZoom)
 *   stepZoom         next/previous level of ZOOM_STEPS (inside createViewZoom)
 *   handleZoomKey    Ctrl/Cmd + "+" / "-" / "0" from the shortcut router (inside createViewZoom)
 *   onWheel          Ctrl/Cmd + wheel: zoom around the pointer; never the page zoom (inside createViewZoom)
 *   wireControls     zoom field, Fit button, wheel listener, stage resize observer (inside createViewZoom)
 *
 * NOTES
 *   Fit = 100%: the stage always fills the view area (sprites lay out in
 *   fractions of it), so fitting the whole stage and 100% are the same view.
 *   Preview (F) always shows 100%; the zoom comes back when preview ends.
 */
import { createViewGeometry } from "./view-geometry.js";

const ZOOM_MIN = 0.1;
const ZOOM_MAX = 8;
/** Levels for Ctrl + "+" / "-" (factors). */
const ZOOM_STEPS = [0.1, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4, 6, 8];
/** Ctrl + wheel: zoom factor per wheel pixel (exponential, so pinch and notches feel even). */
const WHEEL_RATE = 0.0015;
/** Wheel deltaMode (pixel, line, page) -> pixels. */
const WHEEL_UNIT = [1, 40, 800];

/** In: deps { isPickerOpen(): whether the modal picker is open;
 *   elements: { stage, stageScroll, stageContent, stageCanvas, zoomInput, zoomFitBtn } }
 * Out: { clientToStage, fit, applyView, handleZoomKey, wireControls }
 * Why: everything comes in explicitly, so this sub-module never imports main.js; the
 *   stage and guide tools get clientToStage for every pointer -> stage conversion. */
export function createViewZoom(deps) {
  const { isPickerOpen } = deps;
  const { stage, stageScroll, zoomInput, zoomFitBtn } = deps.elements;
  const geometry = createViewGeometry(deps.elements);
  let zoom = 1;
  let previewScroll = null; // scroll position kept while preview shows 100%

  const inPreview = () => document.body.classList.contains("preview");

  /** In: next (zoom factor; clamped to 10%–800%; NaN only re-shows the current zoom),
   *   anchor ({ stage, view } from the geometry; default: the centre of the view).
   * Out: no return value; applies the zoom and shows it in the field.
   * Why: field, Fit, keys and wheel all end here; nothing in the scene changes. */
  function setZoom(next, anchor = geometry.centreAnchor()) {
    if (!Number.isFinite(next)) return renderField();
    zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, next));
    applyView(anchor);
    renderField();
  }

  /** In: none.
   * Out: no return value; zoom back to 100% (the whole stage fills the view).
   * Why: the Fit button, Ctrl+0 and loading a scene (zoom resets per scene). */
  function fit() {
    setZoom(1, null);
  }

  /** In: anchor (optional, see setZoom).
   * Out: no return value; sizes and transforms the stage box for the current zoom
   *   (100% while in preview, keeping the scroll position for afterwards).
   * Why: called on zoom changes, stage resizes and by ../chrome/ when preview turns on or off. */
  function applyView(anchor = null) {
    if (inPreview()) {
      previewScroll ??= { left: stageScroll.scrollLeft, top: stageScroll.scrollTop };
      geometry.applyView(1, null);
      return;
    }
    geometry.applyView(zoom, anchor);
    if (previewScroll && !anchor) {
      stageScroll.scrollLeft = previewScroll.left;
      stageScroll.scrollTop = previewScroll.top;
    }
    previewScroll = null;
  }

  /** In: none.
   * Out: no return value; shows the zoom in percent (rounded) in the field.
   * Why: every zoom path keeps the field in step; a blank or invalid entry is replaced. */
  function renderField() {
    zoomInput.value = String(Math.round(zoom * 100));
  }

  /** In: direction (+1 in, -1 out).
   * Out: no return value; zooms to the next level in ZOOM_STEPS.
   * Why: keyboard zoom moves through fixed, predictable levels. */
  function stepZoom(direction) {
    const eps = 1e-6;
    const next = direction > 0 ? ZOOM_STEPS.find((s) => s > zoom + eps) : [...ZOOM_STEPS].reverse().find((s) => s < zoom - eps);
    setZoom(next ?? zoom);
  }

  /** In: ev (keydown on window, before the router's typing guard).
   * Out: true when the key was a zoom key (Ctrl/Cmd + "+", "=", "-", "_", "0", numpad + - 0),
   *   else false.
   * Why: zoom keys never reach the browser's page zoom; they zoom the stage except in
   *   preview (which ignores zoom) and while the modal picker is open. */
  function handleZoomKey(ev) {
    if (!(ev.ctrlKey || ev.metaKey) || ev.altKey) return false;
    const k = ev.key;
    const c = ev.code;
    const action =
      k === "+" || k === "=" || c === "Equal" || c === "NumpadAdd" ? "in"
      : k === "-" || k === "_" || c === "Minus" || c === "NumpadSubtract" ? "out"
      : k === "0" || c === "Digit0" || c === "Numpad0" ? "fit"
      : null;
    if (!action) return false;
    ev.preventDefault();
    if (inPreview() || isPickerOpen()) return true;
    if (action === "fit") fit();
    else stepZoom(action === "in" ? 1 : -1);
    return true;
  }

  /** In: ev (wheel, captured on window).
   * Out: no return value; with Ctrl/Cmd held: stops the page zoom and, over the stage
   *   view (not in preview or the picker), zooms around the pointer.
   * Why: plain wheel keeps scrolling; a touchpad pinch arrives as Ctrl + wheel too. */
  function onWheel(ev) {
    if (!(ev.ctrlKey || ev.metaKey)) return;
    ev.preventDefault();
    if (inPreview() || isPickerOpen() || !stageScroll.contains(ev.target)) return;
    const px = ev.deltaY * (WHEEL_UNIT[ev.deltaMode] ?? 1);
    setZoom(zoom * Math.exp(-px * WHEEL_RATE), geometry.anchorAt(ev.clientX, ev.clientY));
  }

  /** In: none (uses deps.elements).
   * Out: no return value; wires the zoom field (applied on change), the Fit button, a
   *   capturing non-passive wheel listener on window and a ResizeObserver on #stage,
   *   then sizes the stage box once.
   * Why: main.js calls this before ../chrome/'s wireStageResize, so the stage box has
   *   its new size before the chrome's resize observer re-lays out the sprites. */
  function wireControls() {
    zoomInput.addEventListener("change", () => setZoom(zoomInput.valueAsNumber / 100));
    zoomFitBtn.addEventListener("click", fit);
    window.addEventListener("wheel", onWheel, { capture: true, passive: false });
    new ResizeObserver(() => applyView()).observe(stage);
    applyView();
    renderField();
  }

  return { clientToStage: geometry.clientToStage, fit, applyView, handleZoomKey, wireControls };
}
