/**
 * action-step-row.js: native controls for one combined action step. PLACEHOLDER: not designed.
 *
 * INDEX
 *   newActionStep        make a new valid step for the available model names
 *   createActionStepRow  row with drag handle, the step's four parts and removal
 *     commit             replace one part of the step unless the step would be empty
 *   animationFields      edit the animation (or none; hover/arrow auditions it, B-084), its finite repeat and speed
 *   partsFields          edit show and hide slot lists (both empty = no parts)
 *
 * NOTES
 *   A step is { animation, voice, bubble, parts }, each null when absent and at least one
 *   set; all start together (B-069, owner 2026-12-15). Voice and bubble controls live in
 *   action-step-speech.js. A change that would leave the step empty is refused and the
 *   control shows its previous value again.
 */

import { COMPANION_LIMITS as LIMITS } from "../runtime/companion-format.js";
import { actionButton, actionSelect, labelField, numberField } from "./action-field-controls.js";
import { bubbleFields, voiceFields } from "./action-step-speech.js";
import { createAnimationCombobox } from "./animation-combobox.js";

/** In: filtered model names { animations }. Out: a valid fresh combined step: the first
 *  animation, or the sprite's next bubble line when the model has no animation.
 *  Why: even a just-added row must already be valid on disk. */
export function newActionStep({ animations }) {
  const none = { animation: null, voice: null, bubble: null, parts: null };
  if (animations.length) return { ...none, animation: { name: animations[0], repeat: 1, speed: 1 } };
  return { ...none, bubble: { line: "next" } };
}

/**
 * In:   current combined step, names { animations, parts, clips }, and handlers for change,
 *       removal, reorder and onAudition(name|null) (preview a hovered animation, B-084).
 * Out:  native list item; change handlers commit only complete, non-empty steps.
 * Why:  the editor owns sequence state; the row owns the step's controls and validation.
 */
export function createActionStepRow(initialStep, names, { onChange, onRemove, onDragStart, onDragEnd, onMove, onAudition }) {
  let step = initialStep;
  const row = document.createElement("li");
  row.dataset.viewerActionStep = "";
  const handle = actionButton("Reorder", "viewerActionDrag");
  handle.draggable = true;
  const fields = document.createElement("span");
  const remove = actionButton("Remove step", "viewerActionRemove");
  // PLACEHOLDER: not designed (per-step voice and bubble controls beside animation and parts, B-069).
  fields.append(
    ...animationFields(step.animation, names.animations, commit, onAudition),
    ...voiceFields(step.voice, names.clips, (voice) => commit("voice", voice)),
    ...bubbleFields(step.bubble, (bubble) => commit("bubble", bubble)),
    ...partsFields(step.parts, names.parts, commit),
  );
  row.append(handle, fields, remove);
  handle.addEventListener("dragstart", onDragStart);
  handle.addEventListener("dragend", onDragEnd);
  handle.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      onMove(event.key === "ArrowUp" ? -1 : 1);
    }
  });
  remove.addEventListener("click", onRemove);
  return row;

  /** In: step key (animation, voice, bubble, parts) and its new value or null.
   *  Out: whether the change was accepted (and published).
   *  Why: a step needs at least one of its four parts; the other parts stay intact. */
  function commit(key, value) {
    const next = { ...step, [key]: value };
    if (!next.animation && !next.voice && !next.bubble && !next.parts) return false;
    step = next;
    onChange(step);
    return true;
  }
}

/** In: the step's animation (or null), animation names, row commit(key, value), onAudition(name|null).
 *  Out: animation combobox (with None; hovered/highlighted entries audition), repeat and speed fields
 *    (hidden without an animation).
 *  Why: a step has name, repeat and speed only; looping belongs to the whole action (B-065). */
function animationFields(initial, names, commit, onAudition) {
  let animation = initial;
  const name = createAnimationCombobox({ key: "viewerActionAnimation", names, value: animation?.name ?? null,
    emptyLabel: "None", onAudition, onChoose: (chosen) => {
      set(chosen ? { name: chosen, repeat: repeat.valueAsNumber || 1, speed: speed.valueAsNumber || 1 } : null);
    } });
  const repeat = numberField("viewerActionRepeat", animation?.repeat ?? 1, "1", LIMITS.maxRepeat, true,
    (value) => set({ ...animation, repeat: value }));
  const speed = numberField("viewerActionSpeed", animation?.speed ?? 1, "0", LIMITS.maxSpeed, false,
    (value) => set({ ...animation, speed: value }));
  const timing = document.createElement("span");
  timing.append(labelField("Repeat", repeat), labelField("Speed", speed));
  timing.hidden = !animation;
  return [labelField("Animation", name.element), timing];

  /** In: next animation or null. Out: none; publishes it unless the step would be empty,
   *  then shows the kept value. Why: removing the only part of a step must be refused. */
  function set(next) {
    if (commit("animation", next)) animation = next;
    name.setValue(animation?.name ?? null);
    timing.hidden = !animation;
  }
}

/** In: the step's parts (or null), slot names, row commit(key, value).
 *  Out: show/hide multi-select labels; both empty means the step has no parts.
 *  Why: an over-limit list, or emptying the step's only part, cannot be published. */
function partsFields(initial, names, commit) {
  let show = initial?.show ?? [];
  let hide = initial?.hide ?? [];
  const showSelect = actionSelect("viewerActionShow", names, show, { multiple: true });
  const hideSelect = actionSelect("viewerActionHide", names, hide, { multiple: true });
  /** In: native selection change. Out: valid new lists, or restoration of the prior selection.
   *  Why: validation considers both lists together but keeps their limits separate. */
  const change = () => {
    const nextShow = Array.from(showSelect.selectedOptions, (option) => option.value);
    const nextHide = Array.from(hideSelect.selectedOptions, (option) => option.value);
    const parts = nextShow.length || nextHide.length ? { show: nextShow, hide: nextHide } : null;
    if (nextShow.length > LIMITS.maxPartNames || nextHide.length > LIMITS.maxPartNames || !commit("parts", parts)) {
      const shown = new Set(show);
      const hidden = new Set(hide);
      for (const option of showSelect.options) option.selected = shown.has(option.value);
      for (const option of hideSelect.options) option.selected = hidden.has(option.value);
      return;
    }
    show = nextShow;
    hide = nextHide;
  };
  showSelect.addEventListener("change", change);
  hideSelect.addEventListener("change", change);
  return [labelField("Show", showSelect), labelField("Hide", hideSelect)];
}
