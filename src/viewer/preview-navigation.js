/**
 * preview-navigation.js: view-only pointer navigation of the preview (Pan drag, wheel zoom).
 *
 * INDEX
 *   createPreviewNavigation   bind pan and wheel gestures to the preview canvas
 *     down / move / up        drag the preview while the Pan tool is active
 *     wheel                   zoom toward the pointer with any tool
 */
import { stagePoint } from "./hitbox-overlay.js";

// Same feel as the editor's Ctrl + wheel stage zoom (src/editor/view-zoom/view-zoom.js):
// exponential factor per wheel pixel, and wheel deltaMode (pixel, line, page) -> pixels.
const WHEEL_RATE = 0.0015;
const WHEEL_UNIT = [1, 40, 800];

/** In: preview canvas, isPanning() (Pan tool active), transform { zoomAt, panBy }.
 * Out: none; the listeners live as long as the canvas.
 * Why: navigation never becomes draft data; it only changes the preview transform. */
export function createPreviewNavigation({ canvas, isPanning, transform }) {
  let drag = null;
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("wheel", wheel, { passive: false });

  /** In: canvas pointerdown. Out: starts a pan with pointer capture.
   * Why: one primary pointer owns each drag, even when it leaves the canvas. */
  function down(event) {
    if (!isPanning() || drag || event.button !== 0) return;
    drag = { pointer: event.pointerId, point: stagePoint(canvas, event) };
    canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  /** In: canvas pointermove. Out: pans by the movement since the last sample.
   * Why: stage px keep the model under the pointer whatever the canvas scaling. */
  function move(event) {
    if (event.pointerId !== drag?.pointer) return;
    const point = stagePoint(canvas, event);
    transform.panBy(point[0] - drag.point[0], point[1] - drag.point[1]);
    drag.point = point;
  }

  /** In: pointerup or pointercancel. Out: ends the drag.
   * Why: a released or interrupted pointer must not keep panning. */
  function up(event) {
    if (event.pointerId !== drag?.pointer) return;
    move(event);
    drag = null;
  }

  /** In: wheel over the canvas. Out: zooms around the pointer and blocks page scroll.
   * Why: owner (2026-12-15): plain wheel zooms the preview with every tool. */
  function wheel(event) {
    if (!event.deltaY || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const [x, y] = stagePoint(canvas, event);
    const pixels = event.deltaY * (WHEEL_UNIT[event.deltaMode] ?? 1);
    transform.zoomAt(Math.exp(-pixels * WHEEL_RATE), x, y);
  }
}
