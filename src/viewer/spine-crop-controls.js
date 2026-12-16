/**
 * spine-crop-controls.js: PLACEHOLDER: not designed — native form for a Spine model's crop (B-078).
 *
 * INDEX
 *   createSpineCropControls   build the crop form (X, Y, Width, Height, Apply) and the Clear crop button
 *     show                    reflect the crop in effect, or the uncropped bounds, and availability
 *     submit                  send the entered rectangle to the host
 *   numberField               one labelled number input
 *   startValues               the field values for a crop or, without one, the outward-rounded bounds
 *
 * NOTES
 *   Values are skeleton units (the model's setup-pose space, y up; x/y = lower-left corner), the
 *   companion `crop` shape { x, y, width, height }. Like the PNG crop form, nothing is checked here:
 *   the draft's companion validation refuses a bad rectangle.
 */

const FIELDS = [["x", "X"], ["y", "Y"], ["width", "Width"], ["height", "Height"]];

/** In: { onApply({ x, y, width, height }), onClear() }.
 * Out: { element, show }.
 * Why: a Spine crop is authored like the PNG crop (a numeric form), but it is a companion edit, not a pixel edit. */
export function createSpineCropControls({ onApply, onClear }) {
  const element = document.createElement("div");
  element.dataset.viewerSpineCropControls = "";
  const form = document.createElement("form");
  form.dataset.viewerSpineCrop = "";
  const inputs = Object.fromEntries(FIELDS.map(([name, label]) => [name, numberField(form, name, label)]));
  const apply = Object.assign(document.createElement("button"), { type: "submit", textContent: "Apply" });
  form.append(apply);
  const clear = Object.assign(document.createElement("button"), { type: "button", textContent: "Clear crop" });
  clear.dataset.viewerSpineCropClear = "";
  element.append(form, clear);
  let shownKey = "";
  form.addEventListener("submit", submit);
  clear.addEventListener("click", () => onClear());

  /** In: { crop (the draft or file crop, or null), bounds (uncropped setup bounds { x, y, w, h } or null), enabled }.
   * Out: none; refills the fields only when the crop or bounds changed, so typing survives other edits.
   * Why: the form starts from what the model shows: its crop, else its whole drawable area. */
  function show({ crop, bounds, enabled }) {
    form.querySelectorAll("input, button").forEach((control) => { control.disabled = !enabled; });
    clear.disabled = !enabled || !crop;
    const key = JSON.stringify([crop, bounds]);
    if (key === shownKey) return;
    shownKey = key;
    const values = startValues(crop, bounds);
    for (const [name] of FIELDS) inputs[name].value = values ? String(values[name]) : "";
  }

  /** In: form submit event. Out: none; calls onApply with the entered numbers.
   * Why: one rectangle per Apply, like the PNG crop's single operation. */
  function submit(event) {
    event.preventDefault();
    onApply(Object.fromEntries(FIELDS.map(([name]) => [name, Number(inputs[name].value)])));
  }

  return { element, show };
}

/** In: form, field name and label text. Out: the new number input (appended inside its label).
 * Why: crop values are free decimals in skeleton units, negative allowed. */
function numberField(form, name, text) {
  const label = document.createElement("label");
  const input = Object.assign(document.createElement("input"), { type: "number", name, step: "any", required: true });
  input.dataset.viewerSpineCropField = name;
  label.append(`${text} `, input);
  form.append(label);
  return input;
}

/** In: crop { x, y, width, height } or null, bounds { x, y, w, h } or null.
 * Out: { x, y, width, height } for the fields, or null when neither is known.
 * Why: bounds are rounded outward to whole units so applying the defaults never trims the artwork. */
function startValues(crop, bounds) {
  if (crop) return crop;
  if (!bounds) return null;
  const x = Math.floor(bounds.x);
  const y = Math.floor(bounds.y);
  return { x, y, width: Math.ceil(bounds.x + bounds.w) - x, height: Math.ceil(bounds.y + bounds.h) - y };
}
