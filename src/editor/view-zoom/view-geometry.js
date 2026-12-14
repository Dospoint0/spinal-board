/**
 * view-geometry.js: where the stage sits in its view: the unzoomed stage box,
 * the CSS transform that zooms it, the scroll position that keeps a stage
 * point under a view point, and the one conversion from pointer (client)
 * coordinates to stage px.
 *
 * INDEX
 *   createViewGeometry   build this part from the stage elements
 *   clientToStage        client px -> stage (canvas) px, through the current zoom and scroll
 *   anchorAt             a client point as { stage, view } for zooming around it
 *   centreAnchor         the centre of the visible view as an anchor
 *   applyView            size the stage box, set its transform and scroll to an anchor
 *
 * NOTES
 *   Stage px are the canvas's own CSS px (canvas.clientWidth/Height), the unit
 *   of every sprite layout, overlay and guide. Zoom never changes them; it only
 *   scales #stage-content on screen, so the runtime and the per-frame cost are
 *   untouched.
 */

/** In: { stage (#stage: the view area), stageScroll (#stage-scroll: scrolls the zoomed box),
 *   stageContent (#stage-content: the zoomed box), stageCanvas }.
 * Out: { clientToStage, anchorAt, centreAnchor, applyView }
 * Why: all view maths in one place, so every pointer conversion uses the same mapping. */
export function createViewGeometry({ stage, stageScroll, stageContent, stageCanvas }) {
  /** In: clientX, clientY (viewport px, e.g. from a pointer event).
   * Out: { x, y } in stage px (canvas-relative, unzoomed).
   * Why: the one client -> stage conversion; it measures the canvas, so it is right at
   *   any zoom, scroll and in preview without knowing how the transform was set. */
  function clientToStage(clientX, clientY) {
    const r = stageCanvas.getBoundingClientRect();
    const w = stageCanvas.clientWidth || 1;
    const h = stageCanvas.clientHeight || 1;
    return { x: ((clientX - r.left) * w) / (r.width || w), y: ((clientY - r.top) * h) / (r.height || h) };
  }

  /** In: clientX, clientY (viewport px).
   * Out: { stage: { x, y } stage px under the point, view: { x, y } px inside the visible view }.
   * Why: zooming around a point keeps that stage point under the same view point. */
  function anchorAt(clientX, clientY) {
    const r = stageScroll.getBoundingClientRect();
    return {
      stage: clientToStage(clientX, clientY),
      view: { x: clientX - r.left - stageScroll.clientLeft, y: clientY - r.top - stageScroll.clientTop },
    };
  }

  /** In: none.
   * Out: anchor (see anchorAt) at the centre of the visible view.
   * Why: field, Fit and keyboard zoom keep what is in the middle of the view in place. */
  function centreAnchor() {
    const r = stageScroll.getBoundingClientRect();
    return anchorAt(
      r.left + stageScroll.clientLeft + stageScroll.clientWidth / 2,
      r.top + stageScroll.clientTop + stageScroll.clientHeight / 2
    );
  }

  /** In: zoom (1 = the stage fills the view), anchor ({ stage, view } or null: leave the scroll).
   * Out: no return value; sizes #stage-content to the view area, scales it (centred while
   *   smaller than the view) and scrolls so the anchor's stage point is under its view point.
   * Why: the stage box keeps the unzoomed size whatever the scrollbars do, so the canvas
   *   and every layout fraction stay the same; zoom 1 sets no transform at all.
   * Side effects / errors: forces a layout when it scrolls (the browser clamps the scroll). */
  function applyView(zoom, anchor) {
    const box = stage.getBoundingClientRect();
    const W = box.width || 1;
    const H = box.height || 1;
    const width = `${W}px`;
    const height = `${H}px`;
    if (stageContent.style.width !== width) stageContent.style.width = width;
    if (stageContent.style.height !== height) stageContent.style.height = height;
    const ox = zoom < 1 ? ((1 - zoom) * W) / 2 : 0;
    const oy = zoom < 1 ? ((1 - zoom) * H) / 2 : 0;
    stageContent.style.transform = zoom === 1 ? "" : `translate(${ox}px, ${oy}px) scale(${zoom})`;
    if (!anchor) return;
    stageScroll.scrollLeft = ox + anchor.stage.x * zoom - anchor.view.x;
    stageScroll.scrollTop = oy + anchor.stage.y * zoom - anchor.view.y;
  }

  return { clientToStage, anchorAt, centreAnchor, applyView };
}
