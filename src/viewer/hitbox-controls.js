/**
 * hitbox-controls.js: PLACEHOLDER: not designed — native controls for the Spine Hitboxes section.
 *
 * INDEX
 *   createHitboxControls  assemble the forms and bind host callbacks
 *     show                refresh choices and availability from the host
 *     setBoneScope        limit the bone choices to a set (box / animation filters)
 *     chooseBone          choose one bone, e.g. of a picked part
 *     renderBones         list the bones matching the filters, keeping the chosen one
 *     updateWidth         make local width editable only for strokes
 *     submitDraw          native Draw submit: request drawing
 *     requestDraw         send a drawing aid request for the current form, not a saved shape
 *     rearm               while drawing, re-arm with a changed shape or stroke width (Q3)
 *     drawRequest         internal: the form's drawing aid request, or null when invalid
 *     selectHitbox        request selection by companion ID
 *     submitRename        request a name change for the displayed selection
 *     removeHitbox        request removal of the displayed selection
 *     cancelDraw          request cancellation of the active drawing
 *   control               create a native control with a stable marker
 *
 * NOTES
 *   DECISIONS 2026-12-16 (Q3): the drawing settings (Shape, Local stroke width) and Cancel draw
 *   show only while Draw hitboxes is armed; changing them then re-arms the drawing.
 *   labelled              associate a label with a control
 *   setChoices            populate a select using plain text labels
 */
import { COMPANION_LIMITS } from "../runtime/companion-format.js";
import { createNameFilter, matchesFilter } from "./name-filter.js";

const { maxHitboxes, maxNameLength } = COMPANION_LIMITS;
const DRAWING_AIDS = [
  ["rect", "Rectangle"], ["square", "Square"], ["ellipse", "Ellipse"],
  ["circle", "Circle"], ["lasso", "Lasso"], ["stroke", "Stroke"],
];

/** In: onSelect(id), onDraw({ bone, kind, width, name }), onCancel(), onRemove(id), onRename(id, name).
 * Out: { element, drawSettings, show, setBoneScope, chooseBone, requestDraw }; width in an onDraw request is
 *   bone-local for a stroke, null for other aids.
 * Why: Spine preview hosts can expose authoring commands without moving stage or draft logic into the forms. */
export function createHitboxControls({ onSelect, onDraw, onCancel, onRemove, onRename }) {
  const element = document.createElement("div");
  element.dataset.viewerHitboxControls = "";

  // Outside the draw form so Enter in the search field cannot submit a draw request.
  const boneFilter = createNameFilter("viewerBoneFilter", () => renderBones(bone.value));
  const drawForm = control("form", "draw-form");
  drawForm.title = "Hold Alt to smooth a lasso or stroke while drawing.";
  const bone = control("select", "bone", { required: true });
  const kind = control("select", "kind");
  setChoices(kind, DRAWING_AIDS);
  const width = control("input", "width", {
    type: "number", min: String(Number.MIN_VALUE), step: "any", required: true, value: "1",
  });
  const name = control("input", "name", { maxLength: maxNameLength });
  const draw = control("button", "draw", { type: "submit", textContent: "Draw" });
  const cancel = control("button", "cancel", { type: "button", textContent: "Cancel draw" });
  // Shown only while drawing (Q3); PLACEHOLDER: not designed (grouping element).
  const drawSettings = document.createElement("span");
  drawSettings.dataset.viewerHitboxDrawSettings = "";
  drawSettings.append(labelled("Shape", kind), labelled("Local stroke width", width), cancel);
  drawForm.append(labelled("Bone", bone), labelled("Name", name), draw);

  const editForm = control("form", "edit-form");
  const selected = control("select", "select");
  const renameName = control("input", "rename-name", { maxLength: maxNameLength });
  const rename = control("button", "rename", { type: "submit", textContent: "Rename" });
  const remove = control("button", "remove", { type: "button", textContent: "Remove" });
  editForm.append(labelled("Hitbox", selected), labelled("Name", renameName), rename, remove);
  element.append(boneFilter.label, drawForm, editForm);

  let currentId = "";
  let boneNames = [];
  let boneScope = null;
  let drawingNow = false;
  kind.addEventListener("change", () => {
    updateWidth();
    rearm();
  });
  width.addEventListener("change", rearm);
  drawForm.addEventListener("submit", submitDraw);
  selected.addEventListener("change", selectHitbox);
  editForm.addEventListener("submit", submitRename);
  remove.addEventListener("click", removeHitbox);
  cancel.addEventListener("click", cancelDraw);
  show({});
  return { element, drawSettings, show, setBoneScope, chooseBone, requestDraw };

  /** In: bone-name strings, hitboxes with { id, name }, selected ID, drawing flag, Spine eligibility.
   * Out: none; refreshes choices and native control availability.
   * Why: selection and authoring state belong to the host; the count cap only blocks new drawings. */
  function show({ bones = [], hitboxes = [], selectedId, drawing = false, enabled = false }) {
    boneNames = bones;
    renderBones(bone.value);

    const hitbox = hitboxes.find(({ id }) => id === selectedId);
    currentId = hitbox?.id ?? "";
    setChoices(selected, [["", ""], ...hitboxes.map(({ id, name }) => [id, name || id])]);
    selected.options[0].disabled = true;
    selected.value = currentId;
    renameName.value = hitbox?.name ?? "";

    const editable = enabled && !drawing;
    drawingNow = enabled && drawing;
    draw.disabled = bone.disabled = name.disabled =
      !editable || !bones.length || hitboxes.length >= maxHitboxes;
    kind.disabled = cancel.disabled = !drawingNow;
    drawSettings.hidden = !drawingNow;
    selected.disabled = !editable || !hitboxes.length;
    renameName.disabled = rename.disabled = remove.disabled = !editable || !currentId;
    updateWidth();
  }

  /** In: Set of bone names to keep listed, or null for no limit. Out: none; refills the select.
   * Why: box and animation filters combine with the text filter. */
  function setBoneScope(names) {
    boneScope = names;
    renderBones(bone.value);
  }

  /** In: bone name. Out: none; chooses it if the skeleton has it, keeping it listed.
   * Why: picking a part on the model selects that part's bone for drawing (B-047). */
  function chooseBone(name) {
    if (boneNames.includes(name)) renderBones(name);
  }

  /** In: bone name to keep chosen (may be absent from the current bones). Out: none; refills the select.
   * Why: the filters narrow the choices but must never change which bone a draw request uses,
   *   so the chosen bone stays listed even when it does not match. */
  function renderBones(keep) {
    const shown = boneNames.filter((name) => name === keep
      || (matchesFilter(name, boneFilter.input.value) && (!boneScope || boneScope.has(name))));
    setChoices(bone, shown.map((name) => [name, name]));
    if (shown.includes(keep)) bone.value = keep;
  }

  /** In: current aid and drawing state. Out: none; updates width availability.
   * Why: a stroke needs thickness but polygon drawing aids do not; the settings are only
   *   shown (and used) while drawing (Q3). */
  function updateWidth() {
    width.disabled = !drawingNow || kind.value !== "stroke";
  }

  /** In: native draw submit event. Out: none; requests drawing.
   * Why: the form must not navigate; Draw and the Draw hitboxes tool share requestDraw. */
  function submitDraw(event) {
    event.preventDefault();
    requestDraw();
  }

  /** In: none; reads the draw form. Out: whether onDraw was called (only for valid inputs).
   * Why: stage drawing must start with an eligible bone and usable stroke thickness. */
  function requestDraw() {
    const request = draw.disabled ? null : drawRequest();
    if (request) onDraw(request);
    return !!request;
  }

  /** In: none; reads the draw form. Out: none; while drawing, a valid changed shape or width
   *   re-arms the drawing (onDraw again).
   * Why: Q3: Shape and stroke width are chosen once Draw hitboxes is active, so a change then
   *   must apply to the shape being drawn. */
  function rearm() {
    const request = drawingNow ? drawRequest() : null;
    if (request) onDraw(request);
  }

  /** In: none; reads the draw form. Out: { bone, kind, width, name }, or null when invalid.
   * Why: stage drawing must start with an eligible bone and usable stroke thickness. */
  function drawRequest() {
    const stroke = kind.value === "stroke";
    const localWidth = stroke ? width.valueAsNumber : null;
    if (!bone.value || name.value.length > maxNameLength) return null;
    if (stroke && (!Number.isFinite(localWidth) || localWidth <= 0)) return null;
    return { bone: bone.value, kind: kind.value, width: localWidth, name: name.value };
  }

  /** In: current native hitbox choice. Out: none; calls onSelect with its ID.
   * Why: companion names are optional and may repeat, while IDs are unique. */
  function selectHitbox() {
    if (!selected.disabled && selected.value) onSelect(selected.value);
  }

  /** In: native rename submit event. Out: none; calls onRename for the host's displayed ID.
   * Why: a name edit should not affect an unconfirmed selection. */
  function submitRename(event) {
    event.preventDefault();
    if (rename.disabled || selected.value !== currentId || renameName.value.length > maxNameLength) return;
    onRename(currentId, renameName.value);
  }

  /** In: active selection and removal availability. Out: none; calls onRemove if available.
   * Why: the host, not the list, owns changes to the hitbox records. */
  function removeHitbox() {
    if (!remove.disabled && selected.value === currentId) onRemove(currentId);
  }

  /** In: draw-cancel availability. Out: none; calls onCancel if available.
   * Why: cancelling an in-progress draw does not depend on the count cap or form validation. */
  function cancelDraw() {
    if (!cancel.disabled) onCancel();
  }
}

/** In: element tag, marker, optional element properties. Out: the native control.
 * Why: hosts and tests can find a control without relying on placeholder wording. */
function control(tag, marker, properties = {}) {
  const element = Object.assign(document.createElement(tag), properties);
  element.dataset.viewerHitboxControl = marker;
  return element;
}

/** In: label text and form control. Out: the wrapping label element.
 * Why: native inputs need accessible names without page-wide IDs. */
function labelled(text, input) {
  const label = document.createElement("label");
  label.append(text, input);
  return label;
}

/** In: select and [value, label] pairs. Out: none; replaces the options.
 * Why: asset-provided labels must be treated as text, not HTML. */
function setChoices(select, choices) {
  select.replaceChildren(...choices.map(([value, text]) => new Option(text, value)));
}
