/**
 * action-step-row.js: native controls for one v1 action step. PLACEHOLDER: not designed.
 *
 * INDEX
 *   actionButton         button with a viewer action selector
 *   actionSelect         exact-name select, including unavailable saved names
 *   labelField           wrap a control in a native label
 *   defaultActionStep    make a new valid step for the available model names
 *   createActionStepRow  row with drag handle, step type, fields and removal
 *     changeType         switch the row to another valid step type
 *     renderFields       show only the selected step type's controls
 *   animationFields      edit animation name, finite repeat and speed
 *   numberField          number input that rejects invalid edits
 *   partsFields          edit show and hide slot lists
 */

import { COMPANION_LIMITS as LIMITS } from "../runtime/companion-format.js";

/** In: label, dataset key. Out: native button that does not submit forms.
 *  Why: the editor may be embedded in a host form. */
export function actionButton(label, key) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.dataset[key] = "";
  return button;
}

/** In: dataset key, allowed names, current selections, optional multiple and empty label.
 *  Out: native select including any saved names absent from the loaded model.
 *  Why: changing a different field must never erase an unmatched Spine name. */
export function actionSelect(key, names, selected, { multiple = false, emptyLabel } = {}) {
  const select = document.createElement("select");
  select.dataset[key] = "";
  select.multiple = multiple;
  if (emptyLabel !== undefined) select.add(new Option(emptyLabel, "", false, !selected.length));
  const values = new Set(selected);
  for (const name of new Set([...selected, ...names])) {
    select.add(new Option(name, name, false, values.has(name)));
  }
  return select;
}

/** In: label text and existing control. Out: native wrapping label.
 *  Why: controls stay labelled without IDs that collide across mounts. */
export function labelField(text, control) {
  const label = document.createElement("label");
  label.append(`${text} `, control);
  return label;
}

/** In: step type and filtered model name arrays. Out: a valid fresh step, or null.
 *  Why: introducing a row must not publish an incomplete animation or parts step. */
export function defaultActionStep(type, { animations, parts }) {
  if (type === "animation" && animations.length) {
    return { type, name: animations[0], repeat: 1, speed: 1, loop: false };
  }
  if (type === "parts" && parts.length) return { type, show: [parts[0]], hide: [] };
  if (type === "bubble") return { type };
  return null;
}

/**
 * In:   current step, model names, and handlers for change, removal and reorder.
 * Out:  native list item; change handlers commit only complete v1 records.
 * Why:  the editor owns sequence state; the row owns type-specific controls and validation.
 */
export function createActionStepRow(initialStep, names, { onChange, onRemove, onDragStart, onDragEnd, onMove }) {
  let step = initialStep;
  const row = document.createElement("li");
  row.dataset.viewerActionStep = "";
  const handle = actionButton("Reorder", "viewerActionDrag");
  handle.draggable = true;
  const type = actionSelect("viewerActionStepType", ["animation", "parts", "bubble"], [step.type]);
  const fields = document.createElement("span");
  const remove = actionButton("Remove step", "viewerActionRemove");
  row.append(handle, labelField("Type", type), fields, remove);
  handle.addEventListener("dragstart", onDragStart);
  handle.addEventListener("dragend", onDragEnd);
  handle.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      onMove(event.key === "ArrowUp" ? -1 : 1);
    }
  });
  type.addEventListener("change", changeType);
  remove.addEventListener("click", onRemove);
  renderFields();
  return row;

  /** In: native type change. Out: replacement fields and one valid step, when possible.
   *  Why: a new type has its own schema, not the previous type's fields. */
  function changeType() {
    const next = defaultActionStep(type.value, names);
    if (!next) {
      type.value = step.type;
      return;
    }
    if (next.type === step.type) return;
    step = next;
    renderFields();
    onChange(step);
  }

  /** In: current local step. Out: native controls for its type.
   *  Why: editing a field should preserve focus and any other saved fields. */
  function renderFields() {
    row.dataset.viewerActionStep = step.type;
    for (const option of type.options) {
      option.disabled = option.value !== step.type && !defaultActionStep(option.value, names);
    }
    type.value = step.type;
    /** In: fields changed by a native control. Out: amended complete step.
     *  Why: other fields, including the imported animation loop flag, stay intact. */
    const update = (patch) => {
      step = { ...step, ...patch };
      onChange(step);
    };
    if (step.type === "animation") fields.replaceChildren(...animationFields(step, names.animations, update));
    else if (step.type === "parts") fields.replaceChildren(...partsFields(step, names.parts, update));
    else fields.replaceChildren();
  }
}

/** In: animation step, animation names, update callback. Out: the three editable fields.
 *  Why: loop is carried through but has no control until playback semantics are decided. */
function animationFields(step, names, update) {
  const name = actionSelect("viewerActionAnimation", names, [step.name]);
  const repeat = numberField("viewerActionRepeat", step.repeat, "1", LIMITS.maxRepeat, true, (value) => update({ repeat: value }));
  const speed = numberField("viewerActionSpeed", step.speed, "0", LIMITS.maxSpeed, false, (value) => update({ speed: value }));
  name.addEventListener("change", () => {
    if (name.value) update({ name: name.value });
  });
  return [labelField("Animation", name), labelField("Repeat", repeat), labelField("Speed", speed)];
}

/** In: dataset key, current value, HTML minimum, max, integer flag and commit callback.
 *  Out: number input; invalid edits restore the last accepted value.
 *  Why: companion v1 requires positive finite speed and an integer repeat. */
function numberField(key, current, min, max, integer, commit) {
  const input = document.createElement("input");
  input.dataset[key] = "";
  input.type = "number";
  input.min = min;
  input.max = String(max);
  input.step = integer ? "1" : "any";
  input.value = String(current);
  input.addEventListener("change", () => {
    const value = input.valueAsNumber;
    if (!Number.isFinite(value) || value <= 0 || value > max || (integer && !Number.isInteger(value))) {
      input.value = String(current);
    } else if (value !== current) {
      current = value;
      commit(value);
    }
  });
  return input;
}

/** In: parts step, slot names, update callback. Out: show/hide multi-select labels.
 *  Why: a parts step with no names or an over-limit list cannot be published. */
function partsFields(step, names, update) {
  let { show, hide } = step;
  const showSelect = actionSelect("viewerActionShow", names, show, { multiple: true });
  const hideSelect = actionSelect("viewerActionHide", names, hide, { multiple: true });
  /** In: native selection change. Out: valid new lists, or restoration of the prior selection.
   *  Why: validation considers both lists together but keeps their limits separate. */
  const change = () => {
    const nextShow = Array.from(showSelect.selectedOptions, (option) => option.value);
    const nextHide = Array.from(hideSelect.selectedOptions, (option) => option.value);
    if ((!nextShow.length && !nextHide.length) || nextShow.length > LIMITS.maxPartNames || nextHide.length > LIMITS.maxPartNames) {
      const shown = new Set(show);
      const hidden = new Set(hide);
      for (const option of showSelect.options) option.selected = shown.has(option.value);
      for (const option of hideSelect.options) option.selected = hidden.has(option.value);
      return;
    }
    show = nextShow;
    hide = nextHide;
    update({ show, hide });
  };
  showSelect.addEventListener("change", change);
  hideSelect.addEventListener("change", change);
  return [labelField("Show", showSelect), labelField("Hide", hideSelect)];
}
