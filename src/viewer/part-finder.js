/**
 * part-finder.js: find Spine parts by picking, box selection and the animation switch (B-047–B-049).
 *
 * INDEX
 *   createPartFinder   own the switch, box and picked part, and narrow the Parts list and bone select
 *     pick             mark a picked slot and choose its bone
 *     setBox           apply or drop the selection-box filter
 *     refresh          recompute the combined filters (load, animation change, switch)
 *     reset            drop the box and mark for a new asset, keeping the switch
 *     boneAt           bone of the topmost visible part under a drawn shape (B-083)
 *   intersect          combine two optional name filters
 */
import { createPartSelection } from "./part-selection.js";

/** In: stage, canvas, parts { setScope, mark }, hitboxes { setBoneScope, chooseBone },
 *   model() -> preview SpineModel|null, isSelecting() (Select parts tool active).
 * Out: { element (the switch), refresh, reset, boneAt }.
 * Why: the text filters, the box and the animation switch must combine (owner); each list
 *   only hides entries, so drafts and the chosen bone are never changed by filtering. */
export function createPartFinder({ stage, canvas, parts, hitboxes, model, isSelecting }) {
  // PLACEHOLDER: not designed (native checkbox and wording).
  const element = document.createElement("label");
  const usedOnly = Object.assign(document.createElement("input"), { type: "checkbox" });
  usedOnly.dataset.viewerAnimationParts = "";
  usedOnly.addEventListener("change", refresh);
  element.append(usedOnly, "Only parts used by the selected animation");
  const selection = createPartSelection({ stage, canvas, model, isActive: isSelecting, onPick: pick, onBox: setBox });
  let box = null;

  /** In: slot name under the pointer. Out: marks it in the Parts list and chooses its bone.
   * Why: a click on the model is the quickest way to reach a part's row and its bone. */
  function pick(slot) {
    parts.mark(slot);
    const bone = model()?.slotBone(slot);
    if (bone) hitboxes.chooseBone(bone);
  }

  /** In: slot names overlapping the box, or null when the box is cleared.
   * Out: none; narrows both lists. */
  function setBox(slots) {
    box = slots;
    refresh();
  }

  /** In: none. Out: none; applies box ∩ animation filters to the Parts list and bone select.
   * Why: "used" = keyed or moved by an animated parent bone, i.e. the runtime's `moved` lists. */
  function refresh() {
    const current = model();
    let slots = box && new Set(box);
    let bones = box && current && new Set(box.map((slot) => current.slotBone(slot)).filter(Boolean));
    if (usedOnly.checked && current) {
      const used = current.animationParts(current.currentAnimation);
      if (used) {
        slots = intersect(slots, used.slots.moved);
        bones = intersect(bones, used.bones.moved);
      }
    }
    parts.setScope(slots);
    hitboxes.setBoneScope(bones);
  }

  /** In: none. Out: none; clears the box and mark, keeping the switch like the text filters.
   * Why: a box and a picked slot belong to the asset they were made on. */
  function reset() {
    box = null;
    selection.clear();
    parts.mark(null);
    refresh();
  }

  /** In: flat stage-px points of a drawing gesture [x0, y0, x1, y1, ...].
   * Out: the bone of the topmost visible part under the start point, else under the centre of
   *   the points' bounds; null when no part is there (or no model is ready).
   * Why: a new hitbox should follow the part it was drawn on (B-083, owner 2026-12-16). */
  function boneAt(points) {
    const current = model();
    if (!current || points.length < 2) return null;
    const xs = points.filter((_, i) => i % 2 === 0);
    const ys = points.filter((_, i) => i % 2 === 1);
    const centre = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
    for (const [x, y] of [[points[0], points[1]], centre]) {
      const slot = current.slotsAtPoint(x, y, canvas.clientWidth, canvas.clientHeight)[0];
      const bone = slot && current.slotBone(slot);
      if (bone) return bone;
    }
    return null;
  }

  return { element, refresh, reset, boneAt };
}

/** In: optional Set (null = no filter) and a name list. Out: the Set of names in both.
 * Why: filters combine by intersection; a missing filter keeps everything. */
function intersect(set, names) {
  return new Set(set ? names.filter((name) => set.has(name)) : names);
}
