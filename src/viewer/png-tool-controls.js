/**
 * png-tool-controls.js: PLACEHOLDER: not designed — native PNG edit-list controls.
 *
 * INDEX
 *   createPngToolControls   create forms keyed by D4 section ID and a reset button
 *     setState              update dimensions and availability from the preview
 *     resetFields           restore fresh input defaults for another image
 *     requestReset          notify the host when reset is available
 *   createToolForm          build a labelled form and bind its submit handler
 *     submit                send a valid, normalised operation to the host
 *   createField             create an input or resize-method select
 *   readOperation           read the edit-list fields from a submission
 *   readColour              convert a native colour value to RGB bytes
 *   updateDimensions       set defaults and bounds for the current image
 */
import { MAX_SIDE, normaliseEdits, RESIZE_METHODS } from "../pixel-editing/edit-list.js";

const TOOL_DEFINITIONS = {
  crop: {
    op: "crop",
    fields: [
      ["x", "X", { value: 0, min: 0 }],
      ["y", "Y", { value: 0, min: 0 }],
      ["w", "Width", { value: 1, min: 1 }],
      ["h", "Height", { value: 1, min: 1 }],
    ],
  },
  resize: {
    op: "resize",
    fields: [
      ["w", "Width", { value: 1, min: 1, max: MAX_SIDE }],
      ["h", "Height", { value: 1, min: 1, max: MAX_SIDE }],
      ["method", "Method", { value: "smooth", choices: RESIZE_METHODS }],
    ],
  },
  "rotate-flip": {
    actions: {
      "rotate-right": ["Rotate right", { op: "rotate", quarterTurns: 1 }],
      "rotate-left": ["Rotate left", { op: "rotate", quarterTurns: 3 }],
      "flip-horizontal": ["Flip horizontal", { op: "flip", axis: "h" }],
      "flip-vertical": ["Flip vertical", { op: "flip", axis: "v" }],
    },
  },
  "colour-adjust": {
    op: "adjust",
    fields: [
      ["brightness", "Brightness", { value: 0, min: -1, max: 1, step: "any" }],
      ["contrast", "Contrast", { value: 0, min: -1, max: 1, step: "any" }],
      ["saturation", "Saturation", { value: 0, min: -1, max: 1, step: "any" }],
      ["hue", "Hue", { value: 0, min: -1, max: 1, step: "any" }],
    ],
  },
  "colour-key": {
    op: "colourKey",
    fields: [
      ["colour", "Colour", { type: "color", value: "#000000" }],
      ["tolerance", "Tolerance", { value: 0, min: 0, max: 1, step: "any" }],
      ["softness", "Softness", { value: 0, min: 0, max: 1, step: "any" }],
    ],
  },
  fill: {
    op: "fill",
    fields: [
      ["x", "Seed X", { value: 0, min: 0 }],
      ["y", "Seed Y", { value: 0, min: 0 }],
      ["colour", "Colour", { type: "color", value: "#000000" }],
      ["a", "Alpha", { value: 255, min: 0, max: 255 }],
      ["tolerance", "Tolerance", { value: 0, min: 0, max: 1, step: "any" }],
    ],
  },
};

/** In: onOperation(op), optional onReset().
 * Out: { controls, resetButton, setState, resetFields }; forms keyed by D4 ID.
 * Why: both preview hosts need the same edit-list entries without owning replay or storage. */
export function createPngToolControls({ onOperation, onReset }) {
  const forms = {};
  const controls = {};
  for (const [id, definition] of Object.entries(TOOL_DEFINITIONS)) {
    forms[id] = createToolForm(id, definition, onOperation);
    controls[id] = forms[id].element;
  }
  const resetButton = document.createElement("button");
  resetButton.type = "button";
  resetButton.textContent = "Reset PNG edits";
  resetButton.dataset.viewerPngReset = "";
  resetButton.disabled = true;
  resetButton.addEventListener("click", requestReset);
  let width = 0;
  let height = 0;

  /** In: current result width/height in pixels, busy, editable, canReset.
   * Out: none; refreshes size-dependent defaults and native disabled state.
   * Why: replay may change coordinates, but repeated status changes must preserve entered values. */
  function setState({ width: nextWidth, height: nextHeight, busy, editable, canReset }) {
    const sized = Number.isInteger(nextWidth) && nextWidth > 0
      && Number.isInteger(nextHeight) && nextHeight > 0;
    if (sized && (nextWidth !== width || nextHeight !== height)) {
      width = nextWidth;
      height = nextHeight;
      updateDimensions(forms, width, height);
    }
    for (const { fieldset } of Object.values(forms)) {
      fieldset.disabled = busy || !editable || !sized;
    }
    resetButton.disabled = busy || !canReset || typeof onReset !== "function";
  }

  /** In: none; reads the reset button's availability.
   * Out: none; calls onReset when enabled.
   * Why: resetting a draft may be available even when adding an operation is not. */
  function requestReset() {
    if (!resetButton.disabled && typeof onReset === "function") onReset();
  }

  /** In: none. Out: resets native form defaults and invalidates cached dimensions.
   * Why: switching sprites must not reuse unfinished tool inputs from another asset. */
  function resetFields() {
    width = height = 0;
    for (const form of Object.values(controls)) form.reset();
  }

  return { controls, resetButton, setState, resetFields };
}

/** In: D4 id, edit-list fields or fixed actions, and the operation callback.
 * Out: detached form, its disabled fieldset, and inputs keyed by field name.
 * Why: all tools share native labels, submit behavior, and availability. */
function createToolForm(id, definition, onOperation) {
  const element = document.createElement("form");
  element.dataset.viewerPngTool = id;
  const fieldset = document.createElement("fieldset");
  fieldset.disabled = true;
  element.append(fieldset);
  const fields = {};
  for (const [name, text, config] of definition.fields ?? []) {
    const label = document.createElement("label");
    const field = createField(name, config);
    label.append(`${text} `, field);
    fieldset.append(label);
    fields[name] = field;
  }
  for (const [action, [text]] of Object.entries(definition.actions ?? { apply: ["Apply"] })) {
    const button = document.createElement("button");
    button.type = "submit";
    button.textContent = text;
    if (definition.actions) button.dataset.viewerPngAction = action;
    fieldset.append(button);
  }
  element.addEventListener("submit", submit);

  /** In: native submit event with an optional fixed-action button.
   * Out: none; forwards only enabled, valid, non-no-op operations.
   * Why: use the edit-list format's validation rather than duplicating its persistence rules. */
  function submit(event) {
    event.preventDefault();
    if (fieldset.disabled || !element.checkValidity()) return;
    const raw = readOperation(definition, fields, event.submitter);
    const { ops: [operation] } = normaliseEdits([raw]);
    if (operation) onOperation(operation);
  }

  return { element, fieldset, fields };
}

/** In: stable field name and a native input or select configuration.
 * Out: named control with an initial value and native constraints.
 * Why: basic numeric and method validation should require no custom interactions. */
function createField(name, { value, choices, type = "number", min, max, step }) {
  const field = document.createElement(choices ? "select" : "input");
  field.name = name;
  field.required = true;
  if (choices) {
    for (const choice of choices) {
      const option = document.createElement("option");
      option.value = choice;
      option.textContent = choice === "smooth" ? "Smooth" : "Nearest";
      option.defaultSelected = choice === value;
      field.append(option);
    }
  } else {
    field.type = type;
    field.defaultValue = value;
    if (min !== undefined) field.min = min;
    if (max !== undefined) field.max = max;
    if (step !== undefined) field.step = step;
  }
  field.value = value;
  return field;
}

/** In: tool definition, named inputs, and submitting button if present.
 * Out: raw edit-list operation, or undefined when a fixed action is missing.
 * Why: DOM values must become typed edit-list fields before reaching the preview. */
function readOperation(definition, fields, submitter) {
  if (definition.actions) return definition.actions[submitter?.dataset.viewerPngAction]?.[1];
  const operation = { op: definition.op };
  for (const [name, field] of Object.entries(fields)) {
    if (field.type === "color") Object.assign(operation, readColour(field.value));
    else operation[name] = field.type === "number" ? field.valueAsNumber : field.value;
  }
  return operation;
}

/** In: native colour input value (#rrggbb).
 * Out: { r, g, b } byte values.
 * Why: edit-list colours use channels, not a CSS string. */
function readColour(value) {
  return { r: parseInt(value.slice(1, 3), 16), g: parseInt(value.slice(3, 5), 16), b: parseInt(value.slice(5, 7), 16) };
}

/** In: tool form records and current image size in pixels.
 * Out: none; sets crop/resize defaults, with fill seeds kept within the image.
 * Why: crop and fill coordinates refer to the latest replay result. */
function updateDimensions({ crop, resize, fill }, width, height) {
  const boundedWidth = Math.min(width, MAX_SIDE);
  const boundedHeight = Math.min(height, MAX_SIDE);
  crop.fields.x.max = fill.fields.x.max = boundedWidth - 1;
  crop.fields.y.max = fill.fields.y.max = boundedHeight - 1;
  crop.fields.x.value = crop.fields.y.value = 0;
  crop.fields.w.value = crop.fields.w.max = boundedWidth;
  crop.fields.h.value = crop.fields.h.max = boundedHeight;
  resize.fields.w.value = boundedWidth;
  resize.fields.h.value = boundedHeight;
  if (fill.fields.x.valueAsNumber > boundedWidth - 1) fill.fields.x.value = boundedWidth - 1;
  if (fill.fields.y.valueAsNumber > boundedHeight - 1) fill.fields.y.value = boundedHeight - 1;
}
