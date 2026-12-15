/**
 * animation-parts.js: which bones and slots one Spine animation keys and moves (B-049).
 *
 * INDEX
 *   timelineParts        keyed and moved bone/slot names of an animation, in skeleton order
 *   _constraintOf        internal: the IK / transform / path constraint a timeline drives, or null
 *   _namesWhere          internal: names of items whose flag is set
 *
 * NOTES
 *   Works on Spine 3.7-4.2 runtimes by reading timeline fields: `boneIndex` (bone
 *   timelines), `slotIndex` (attachment, colour, two-colour, deform, sequence),
 *   `ikConstraintIndex` / `transformConstraintIndex` / `pathConstraintIndex`
 *   (3.7-4.1). 4.2 constraint timelines share `constraintIndex`, so their kind is
 *   taken from the runtime's exported timeline classes. Physics (4.2), draw order
 *   and event timelines name no single part and are ignored.
 *   Constrained bones count as moved (with their descendants), never as keyed.
 */

/**
 * In:   skeleton (runtime Skeleton), animation (its data's Animation), runtime namespace.
 * Out:  { slots: { keyed, moved }, bones: { keyed, moved } } name arrays in skeleton order.
 * Why:  `moved` adds what follows from the keys: descendant bones and the slots
 *       attached to any moved bone, so a picker can select everything a clip animates.
 */
export function timelineParts(skeleton, animation, runtime) {
  const bones = skeleton.bones, slots = skeleton.slots;
  const boneKeyed = new Uint8Array(bones.length);
  const boneMoved = new Uint8Array(bones.length);
  const slotKeyed = new Uint8Array(slots.length);
  for (const timeline of animation.timelines) {
    if (Number.isInteger(timeline.boneIndex)) {
      if (timeline.boneIndex >= 0 && timeline.boneIndex < bones.length) boneKeyed[timeline.boneIndex] = 1;
    } else if (Number.isInteger(timeline.slotIndex)) {
      if (timeline.slotIndex >= 0 && timeline.slotIndex < slots.length) slotKeyed[timeline.slotIndex] = 1;
    } else {
      const constraint = _constraintOf(skeleton, timeline, runtime);
      for (const bone of constraint?.bones ?? []) boneMoved[bone.data.index] = 1;
    }
  }
  // Parents always precede children in skeleton.bones, so one pass spreads movement down.
  for (let i = 0; i < bones.length; i++) {
    const parent = bones[i].parent;
    if (boneKeyed[i] || (parent && boneMoved[parent.data.index])) boneMoved[i] = 1;
  }
  const slotMoved = slots.map((slot, i) => (slotKeyed[i] || boneMoved[slot.bone.data.index] ? 1 : 0));
  return {
    slots: { keyed: _namesWhere(slots, slotKeyed), moved: _namesWhere(slots, slotMoved) },
    bones: { keyed: _namesWhere(bones, boneKeyed), moved: _namesWhere(bones, boneMoved) },
  };
}

/** In: skeleton, one timeline, runtime namespace. Out: the constraint instance it drives, or null.
 * Why: 3.7-4.1 name the constraint kind in the index field; 4.2 uses one `constraintIndex`. */
function _constraintOf(skeleton, timeline, runtime) {
  if (Number.isInteger(timeline.ikConstraintIndex)) return skeleton.ikConstraints?.[timeline.ikConstraintIndex] ?? null;
  if (Number.isInteger(timeline.transformConstraintIndex)) {
    return skeleton.transformConstraints?.[timeline.transformConstraintIndex] ?? null;
  }
  if (Number.isInteger(timeline.pathConstraintIndex)) return skeleton.pathConstraints?.[timeline.pathConstraintIndex] ?? null;
  const index = timeline.constraintIndex;
  if (!Number.isInteger(index) || index < 0) return null;
  const is = (name) => typeof runtime?.[name] === "function" && timeline instanceof runtime[name];
  if (is("IkConstraintTimeline")) return skeleton.ikConstraints?.[index] ?? null;
  if (is("TransformConstraintTimeline")) return skeleton.transformConstraints?.[index] ?? null;
  if (is("PathConstraintPositionTimeline") || is("PathConstraintSpacingTimeline") || is("PathConstraintMixTimeline")) {
    return skeleton.pathConstraints?.[index] ?? null;
  }
  return null;
}

/** In: bones or slots (each with `data.name`) and a same-length flag array.
 * Out: names whose flag is set, in the given order. Why: lists stay in skeleton order. */
function _namesWhere(items, flags) {
  const names = [];
  for (let i = 0; i < items.length; i++) if (flags[i]) names.push(items[i].data.name);
  return names;
}
