/**
 * spine-authoring.js: connect Spine companion drafts to the shared preview and tools.
 *
 * INDEX
 *   createSpineAuthoring   mount slot, hitbox and action editing controls
 *     show / clear         activate or unload one asset variant
 *     selectHitbox         switch the edited trigger, including default
 *     togglePart           update one default slot visibility
 *     beginDraw / cancelDraw / commitShape   own the drawing lifecycle
 *     endDraw / leaveDrawTool                stop drawing; return from the Draw hitboxes tool
 *     toolChanged                            arm or stop drawing when the pointer tool changes
 *     animationChanged                       re-apply the animation parts filter
 *     removeHitbox / renameHitbox            edit the selected trigger
 *     setAction / applyToAll / play          edit or play the chosen action
 *     previewClick                           Interact tool: play a hitbox/default action in the preview
 *     ready / refresh / syncParts / inspect reflect the current draft in the preview
 *     update               apply one companion edit and refresh the tools
 *   targetAction           read the selected or default action from a companion
 */
import { createActionStepsEditor } from "./action-steps-editor.js";
import { createHitboxControls } from "./hitbox-controls.js";
import { createHitboxOverlay, stagePoint } from "./hitbox-overlay.js";
import { createPartFinder } from "./part-finder.js";
import { createSpineDraftData } from "./spine-draft-data.js";
import { createSpinePartControls } from "./spine-part-controls.js";

/** In: isolated preview scene, stage, canvas and the pointer tools { current, select }.
 * Out: one set of reusable Spine draft tools and their lifecycle functions.
 * Why: both hosts edit only the loaded asset variant's draft, not a scene or source file. */
export function createSpineAuthoring({ scene, stage, canvas, pointerTools }) {
  let active = null;
  let hitboxSeq = 0;
  let returnTool = null;
  const overlay = createHitboxOverlay({ stage, canvas, onShape: commitShape,
    project: (bone) => active?.sprite.model.boneStageTransform(bone, canvas.clientWidth, canvas.clientHeight) });
  canvas.addEventListener("pointerdown", previewClick);
  const parts = createSpinePartControls({ onToggle: togglePart });
  const hitboxes = createHitboxControls({ onSelect: selectHitbox, onDraw: beginDraw, onCancel: cancelDraw,
    onRemove: removeHitbox, onRename: renameHitbox });
  const finder = createPartFinder({ stage, canvas, parts, hitboxes, model: () => (ready() ? active.sprite.model : null),
    isSelecting: () => pointerTools.current() === "select" });
  // PLACEHOLDER: not designed (Parts section content: list, then the animation switch).
  const partsPanel = document.createElement("div");
  partsPanel.append(parts.element, finder.element);
  const actions = createActionStepsEditor({ onChange: setAction, onPlay: play, onApplyToAll: applyToAll });
  // PLACEHOLDER: not designed (native trigger picker and action feedback).
  const actionPanel = document.createElement("div");
  const label = document.createElement("label");
  const triggers = document.createElement("select");
  let triggerOptions = "";
  triggers.dataset.viewerActionTrigger = "";
  triggers.addEventListener("change", () => selectHitbox(triggers.value));
  label.append("Trigger ", triggers);
  const feedback = document.createElement("output");
  feedback.dataset.viewerSpineStatus = "";
  actionPanel.append(label, actions.element, feedback);

  scene.on("status", (sprite, status) => {
    if (active?.sprite !== sprite) return;
    if (status.code === "loaded") syncParts();
    refresh();
    finder.refresh();
  });

  /** In: preview sprite, shared draft record and whether its source lists a companion.
   * Out: starts a Spine authoring session.
   * Why: initial loading and late companion arrivals use the same active asset identity. */
  function show(sprite, draft, hasCompanion) {
    active = { sprite, file: createSpineDraftData(draft, () => sprite.model.companion),
      draft, hasCompanion, selectedId: null, drawing: false, playing: false };
    if (sprite.status?.code === "loaded") syncParts();
    refresh();
  }

  /** In: none. Out: drops UI and pending pointer capture, keeping the stored variant draft.
   * Why: switching assets cannot carry another draft's trigger or outline state. */
  function clear() {
    active = null;
    actions.closeMenu();
    overlay.cancel();
    overlay.show([]);
    finder.reset();
    feedback.value = "";
  }

  /** In: hitbox id or empty string for default. Out: switches the action target.
   * Why: a hitbox and the default action store independent inline steps. */
  function selectHitbox(id) {
    if (!active || active.drawing) return;
    active.selectedId = active.file.read().hitboxes.some((hitbox) => hitbox.id === id) ? id : null;
    feedback.value = "";
    refresh({ outlines: false });
  }

  /** In: asset slot name and desired hidden flag. Out: updates saved defaults and preview slots.
   * Why: a draft toggle is not a per-scene visibility flag. */
  function togglePart(name, hidden) {
    update((file) => {
      const values = new Set(file.parts.hidden);
      if (hidden) values.add(name);
      else values.delete(name);
      file.parts.hidden = [...values];
    }, { parts: true, outlines: false });
  }

  /** In: draw tool { name, kind, bone, width }. Out: arms the preview canvas for one shape and
   *   makes Draw hitboxes the active pointer tool.
   * Why: coordinates must be captured in the same viewport as the animated bone. */
  function beginDraw(tool) {
    if (!ready()) return;
    active.drawing = true;
    overlay.begin(tool);
    refresh({ outlines: false });
    if (pointerTools.current() !== "hitboxes") pointerTools.select("hitboxes");
  }

  /** In: none. Out: cancels input without editing the companion, then leaves the Draw hitboxes tool.
   * Why: incomplete drawing gestures should never create draft records. */
  function cancelDraw() {
    endDraw();
    leaveDrawTool();
  }

  /** In: none. Out: disarms drawing without changing the pointer tool.
   * Why: switching tools mid-drawing must not recurse into another tool change. */
  function endDraw() {
    if (!active) return;
    active.drawing = false;
    overlay.cancel();
    refresh({ outlines: false });
  }

  /** In: none. Out: returns from Draw hitboxes to the tool active before it (Interact by default).
   * Why: after a shape (or a cancel) clicks should audition or pick again, while the form keeps its values. */
  function leaveDrawTool() {
    if (pointerTools.current() === "hitboxes") pointerTools.select(returnTool ?? "interact");
  }

  /** In: next and previous pointer tool IDs. Out: arms drawing with the form, or stops it.
   * Why: choosing Draw hitboxes draws with the form's current bone, shape and name, if valid. */
  function toolChanged(next, previous) {
    if (previous === "hitboxes" && active?.drawing) endDraw();
    if (next !== "hitboxes") return;
    returnTool = previous;
    if (active && !active.drawing) hitboxes.requestDraw();
  }

  /** In: none. Out: none; refreshes the animation-parts filter.
   * Why: the "used by the selected animation" lists follow the animation select. */
  function animationChanged() {
    finder.refresh();
  }

  /** In: completed drawing tool and saved polygon/stroke, or null.
   * Out: adds and selects the new hitbox if validation accepts it.
   * Why: each drawn hitbox follows its bone and owns its own action. */
  function commitShape(tool, shape) {
    if (!active?.drawing) return;
    active.drawing = false;
    if (!shape) refresh({ outlines: false });
    else {
      const ids = new Set(active.file.read().hitboxes.map(({ id }) => id));
      let id;
      do id = `hitbox-${++hitboxSeq}`; while (ids.has(id));
      active.selectedId = id;
      update((file) => file.hitboxes.push({ id, name: tool.name, bone: tool.bone, shape,
        action: { steps: [], endIdle: null } }));
    }
    leaveDrawTool();
  }

  /** In: hitbox id. Out: removes that trigger, leaving the default action usable.
   * Why: action steps are owned by a single trigger, not a shared reference. */
  function removeHitbox(id) {
    if (active?.selectedId === id) active.selectedId = null;
    update((file) => { file.hitboxes = file.hitboxes.filter((hitbox) => hitbox.id !== id); });
  }

  /** In: hitbox id and new name. Out: updates only its display label.
   * Why: renaming must preserve the shape, action and stable identity. */
  function renameHitbox(id, name) {
    update((file) => {
      const hitbox = file.hitboxes.find((item) => item.id === id);
      if (hitbox) hitbox.name = name;
    }, { outlines: false });
  }

  /** In: a complete action from the row editor. Out: replaces the selected trigger's action.
   * Why: action edits never alter another trigger. */
  function setAction(action) {
    update((file) => {
      if (!active.selectedId) file.defaultAction = action;
      else {
        const hitbox = file.hitboxes.find((item) => item.id === active.selectedId);
        if (hitbox) hitbox.action = action;
      }
    }, { outlines: false, rows: false });
  }

  /** In: ordered source steps. Out: copies steps to all triggers, preserving each ending idle.
   * Why: apply-to-all copies data, never introduces shared step references. */
  function applyToAll(steps) {
    update((file) => {
      file.defaultAction = { steps: structuredClone(steps), endIdle: file.defaultAction?.endIdle ?? null };
      for (const hitbox of file.hitboxes) hitbox.action.steps = structuredClone(steps);
    }, { outlines: false });
  }

  /** In: explicit clicked action or, by default, the selected trigger's action.
   * Out: runs the chosen action only on the preview model.
   * Why: Play auditions the draft before it is written to an asset. */
  async function play(action = active && targetAction(active.file.read(), active.selectedId)) {
    const session = active;
    if (!ready() || !action || session.playing) return;
    session.playing = true;
    feedback.value = "Playing";
    const finished = await scene.playSpineAction(session.sprite.id, action);
    session.playing = false;
    if (active === session) feedback.value = finished ? "Played" : "Action not played";
  }

  /** In: primary pointerdown on the preview canvas while the Interact tool is active.
   * Out: auditions the hitbox or default action found at that point, if any.
   * Why: a user can check the authored region directly without changing the editor's trigger selection. */
  function previewClick(event) {
    if (pointerTools.current() !== "interact" || !ready() || active.drawing || event.button !== 0
      || event.defaultPrevented) return;
    const [x, y] = stagePoint(canvas, event);
    const action = active.sprite.model.spineActionAtPoint(x, y, canvas.clientWidth, canvas.clientHeight, active.file.read());
    if (action) void play(action);
  }

  /** In: none. Out: whether draft editing can safely read all source data.
   * Why: an initial blank edit must not replace a still-arriving source companion. */
  function ready() {
    const status = active?.sprite.status;
    return status?.code === "loaded" && (!active.hasCompanion || !!status.companion || !!active.draft.companion);
  }

  /** In: optional switches for unchanged outlines or action rows. Out: refreshes native tools.
   * Why: keep input focus while parts/actions change, and only rebuild shapes on hitbox edits. */
  function refresh({ outlines = true, rows = true } = {}) {
    if (!active) return;
    const { sprite, selectedId, drawing } = active;
    const enabled = ready();
    const file = active.file.read();
    const slots = enabled ? scene.spriteParts(sprite) : [];
    parts.show(slots, file.parts.hidden);
    if (outlines) overlay.show(file.hitboxes);
    hitboxes.show({ bones: enabled ? sprite.model.boneNames : [], hitboxes: file.hitboxes, selectedId, drawing, enabled });
    const optionsKey = JSON.stringify(file.hitboxes.map(({ name, id }) => [name, id]));
    if (optionsKey !== triggerOptions) {
      triggers.replaceChildren(new Option("Default action", ""), ...file.hitboxes.map(({ name, id }) => new Option(name || id, id)));
      triggerOptions = optionsKey;
    }
    triggers.value = selectedId ?? "";
    triggers.disabled = !enabled || drawing;
    if (rows) actions.show({ action: targetAction(file, selectedId), animations: enabled ? sprite.model.animationNames : [],
      parts: slots, enabled: enabled && !drawing });
  }

  /** In: none. Out: applies the current draft's default hidden parts to the preview.
   * Why: late companion defaults cannot erase an existing variant draft. */
  function syncParts() {
    if (active?.draft.companion) scene.setSpineDraftParts(active.sprite.id, active.file.read().parts.hidden);
  }

  /** In: companion mutation and optional refresh options. Out: whether validation accepted it.
   * Why: every editing control uses the shared versioned companion model. */
  function update(mutate, options) {
    if (!ready() || active.drawing) return false;
    const changed = active.file.change(mutate);
    if (changed && options?.parts) syncParts();
    if (!changed) feedback.value = "Edit not applied";
    refresh(changed ? options : undefined);
    return changed;
  }

  /** In: none. Out: current data, editable draft and selected trigger, or null for non-Spine.
   * Why: diagnostics distinguish loaded data from materialized edits that can later be saved. */
  function inspect() {
    return active && { companion: active.file.read(), draft: active.draft.companion ?? null, selectedId: active.selectedId };
  }

  return { parts: partsPanel, hitboxes: hitboxes.element, actions: actionPanel, show, clear, inspect,
    toolChanged, animationChanged };
}

/** In: companion and selected hitbox id, or null for the default.
 * Out: the selected action or null.
 * Why: an explicitly selected hitbox must never fall back to the default action on Play. */
function targetAction(file, selectedId) {
  return selectedId ? file.hitboxes.find(({ id }) => id === selectedId)?.action ?? null : file.defaultAction;
}
