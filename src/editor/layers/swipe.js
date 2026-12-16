/**
 * swipe.js: horizontal touch drags on a node (B-057: on touchscreens the
 * layers list can be swiped between panels).
 *
 * INDEX
 *   onHorizontalSwipe   call back with -1 / +1 after a mostly horizontal drag
 *
 * NOTES
 *   The node needs `touch-action: pan-y` (style.css) so a horizontal touch
 *   drag reaches us instead of scrolling. A drag released outside the node
 *   is ignored. The click that ends a swipe is swallowed, so a drag that
 *   starts on a row button does not also press it.
 *   Mouse and pen drags are ignored: the owner described panels, not a
 *   swipe gesture, except on touchscreens (2026-12-15).
 */

/** Minimum horizontal travel, in CSS px, that counts as a swipe. */
const SWIPE_MIN_PX = 40;

/** In: node (element), onSwipe(step): step -1 for a touch drag to the right (previous), +1 to the left (next).
 * Out: no return value; adds pointer and click listeners to node.
 * Why: swiping is one gesture, kept apart from what the panels do with it;
 *   touch only, so a mouse drag over the list never switches panels. */
export function onHorizontalSwipe(node, onSwipe) {
  let start = null;
  let swallowClick = false;
  node.addEventListener("pointerdown", (ev) => {
    if (ev.isPrimary && ev.pointerType === "touch") start = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
  });
  node.addEventListener("pointercancel", () => { start = null; });
  node.addEventListener("pointerup", (ev) => {
    if (!start || ev.pointerId !== start.id) return;
    const dx = ev.clientX - start.x;
    const dy = ev.clientY - start.y;
    start = null;
    if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) <= Math.abs(dy)) return;
    swallowClick = true;
    setTimeout(() => { swallowClick = false; }, 0); // only the click of this same gesture
    onSwipe(dx < 0 ? 1 : -1);
  });
  node.addEventListener("click", (ev) => {
    if (!swallowClick) return;
    swallowClick = false;
    ev.stopPropagation();
    ev.preventDefault();
  }, true);
}
