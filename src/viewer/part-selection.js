/**
 * part-selection.js: the Select parts gesture — click picks a part, drag draws a selection box.
 *
 * INDEX
 *   createPartSelection   bind the gesture to the preview canvas
 *     down / move / up / lost   one captured pointer: a click or a box drag
 *     click               pick the topmost slot; a click outside the box clears it
 *     showBox / clear     draw or remove the box outline and report it
 *     escape              clear the box on Escape before hosts see the key
 *     place               position the box outline
 *   normalise             rectangle from two corners
 */
import { stagePoint } from "./hitbox-overlay.js";

// Movement (stage px) below which a press counts as a click, not a box.
const DRAG_THRESHOLD = 4;

/** In: stage, canvas, model() -> preview SpineModel|null, isActive() (Select parts tool),
 *   onPick(slotName), onBox(slotNames|null).
 * Out: { clear } to drop the box when the asset changes.
 * Why: picking uses the runtime's attachment-outline queries in stage px, like hitbox drawing. */
export function createPartSelection({ stage, canvas, model, isActive, onPick, onBox }) {
  // PLACEHOLDER: not designed (1px outline only, so the box is visible at all).
  const outline = document.createElement("div");
  outline.dataset.viewerPartBox = "";
  outline.setAttribute("aria-hidden", "true");
  outline.style.cssText = "position:absolute;outline:1px solid;pointer-events:none";
  outline.hidden = true;
  stage.append(outline);
  let gesture = null;
  let box = null;
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", lost);
  canvas.addEventListener("lostpointercapture", lost);

  /** In: canvas pointerdown. Out: starts a click-or-drag gesture with pointer capture.
   * Why: only the Select parts tool claims the pointer for picking. */
  function down(event) {
    if (!isActive() || gesture || event.button !== 0 || !model()) return;
    gesture = { pointer: event.pointerId, start: stagePoint(canvas, event), end: null };
    canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  /** In: pointermove. Out: once past the threshold, previews the box outline.
   * Why: a slightly shaky click must still pick, not filter. */
  function move(event) {
    if (event.pointerId !== gesture?.pointer) return;
    const point = stagePoint(canvas, event);
    const [sx, sy] = gesture.start;
    if (!gesture.end && Math.hypot(point[0] - sx, point[1] - sy) < DRAG_THRESHOLD) return;
    gesture.end = point;
    place(normalise(gesture.start, point));
  }

  /** In: pointerup. Out: a click pick, or the parts overlapping the dragged box.
   * Why: overlap counts partially (owner), which the runtime's slotsInRect implements. */
  function up(event) {
    if (event.pointerId !== gesture?.pointer) return;
    move(event);
    const { start, end } = gesture;
    gesture = null;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    if (!end) return click(start);
    showBox(normalise(start, end));
  }

  /** In: pointercancel or lost capture. Out: abandons the gesture, restoring the previous box.
   * Why: an interrupted drag must not leave a half-drawn filter. */
  function lost(event) {
    if (event.pointerId !== gesture?.pointer) return;
    gesture = null;
    if (box) place(box);
    else outline.hidden = true;
  }

  /** In: stage point of a click. Out: clears a box the click is outside of, then picks.
   * Why: owner: the box clears on a click elsewhere; a click always picks the topmost part. */
  function click([x, y]) {
    if (box && (x < box.left || x > box.right || y < box.top || y > box.bottom)) clear();
    const slot = model()?.slotsAtPoint(x, y, canvas.clientWidth, canvas.clientHeight)[0];
    if (slot) onPick(slot);
  }

  /** In: box { left, top, right, bottom } in stage px. Out: shows it and reports its slots.
   * Why: the lists narrow to the parts whose outline overlaps the box. */
  function showBox(next) {
    const current = model();
    if (!current) return clear();
    box = next;
    place(box);
    document.addEventListener("keydown", escape, true);
    onBox(current.slotsInRect(box.left, box.top, box.right, box.bottom, canvas.clientWidth, canvas.clientHeight));
  }

  /** In: none. Out: removes the box (if any) and reports that the box filter is off.
   * Why: Escape, a click elsewhere and asset switches all end the box filter. */
  function clear() {
    const had = box != null;
    box = null;
    outline.hidden = true;
    document.removeEventListener("keydown", escape, true);
    if (had) onBox(null);
  }

  /** In: document keydown (capturing, only while a box exists). Out: clears the box on Escape.
   * Why: the first Escape belongs to the box, so an embedding dialog does not also close. */
  function escape(event) {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    clear();
  }

  /** In: box in stage px. Out: positions the outline over the canvas.
   * Why: the stage is the outline's positioned parent and the canvas fills it. */
  function place({ left, top, right, bottom }) {
    Object.assign(outline.style, { left: `${left}px`, top: `${top}px`,
      width: `${right - left}px`, height: `${bottom - top}px` });
    outline.hidden = false;
  }

  return { clear };
}

/** In: two [x, y] corners. Out: { left, top, right, bottom }.
 * Why: boxes can be dragged in any direction. */
function normalise([ax, ay], [bx, by]) {
  return { left: Math.min(ax, bx), top: Math.min(ay, by), right: Math.max(ax, bx), bottom: Math.max(ay, by) };
}
