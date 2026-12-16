/**
 * spine-authoring.js: connect Spine companion drafts to the shared preview and tools.
 *
 * INDEX
 *   createSpineAuthoring   mount slot, hitbox and action editing controls
 *     show / clear         activate (seeding a host's per-sprite edits) or unload one asset variant
 *     reverted             re-sync the preview after a host rejected a draft change
 *     selectHitbox         switch the edited trigger, including default
 *     togglePart           update one default slot visibility
 *     animationChanged                       re-apply the animation parts filter
 *     removeHitbox / renameHitbox            edit the selected trigger
 *     setAction / applyToAll / play          edit or play the chosen action
 *     resetEdits                             Reset: drop the draft (a sprite's Spine edits) for the file (B-066)
 *     (audition: animation-audition.js plays a step's hovered animation, B-084)
 *     previewClick                           Interact tool: play a hitbox/default action in the preview
 *     ready / refresh / syncParts / inspect reflect the current draft in the preview
 *     update               apply one companion edit and refresh the tools
 *   targetAction           read the selected or default action from a companion
 *
 * NOTES
 *   The Draw hitboxes lifecycle and tool switching live in hitbox-drawing.js.
 */
import { createActionStepsEditor } from "./action-steps-editor.js";
import { createAnimationAudition } from "./animation-audition.js";
import { createHitboxControls } from "./hitbox-controls.js";
import { createHitboxDrawing } from "./hitbox-drawing.js";
import { createHitboxOverlay, stagePoint } from "./hitbox-overlay.js";
import { createPartFinder } from "./part-finder.js";
import { createSpineDraftData, seedSpineDraft } from "./spine-draft-data.js";
import { createSpinePartControls } from "./spine-part-controls.js";

/** In: isolated preview scene, stage, canvas and the pointer tools { current, select }.
 * Out: one set of reusable Spine draft tools and their lifecycle functions.
 * Why: both hosts edit only the loaded asset variant's draft, not a scene or source file. */
export function createSpineAuthoring({ scene, stage, canvas, pointerTools }) {
  let active = null;
  const overlay = createHitboxOverlay({ stage, canvas, onShape: (tool, shape) => drawing.commit(tool, shape),
    pickBone: (points) => finder.boneAt(points), project: (bone) => active?.sprite.model.boneStageTransform(bone, canvas.clientWidth, canvas.clientHeight) });
  canvas.addEventListener("pointerdown", previewClick);
  const parts = createSpinePartControls({ onToggle: togglePart });
  const hitboxes = createHitboxControls({ onSelect: selectHitbox, onDraw: (tool) => drawing.begin(tool),
    onCancel: () => drawing.cancel(), onRemove: removeHitbox, onRename: renameHitbox });
  const drawing = createHitboxDrawing({ overlay, pointerTools, session: () => active, ready, refresh, update,
    requestDraw: () => hitboxes.requestDraw(), chooseBone: (bone) => hitboxes.chooseBone(bone) });
  const finder = createPartFinder({ stage, canvas, parts, hitboxes, model: () => (ready() ? active.sprite.model : null),
    isSelecting: () => pointerTools.current() === "select" });
  // PLACEHOLDER: not designed (Parts section content: list, then the animation switch).
  const partsPanel = document.createElement("div");
  partsPanel.dataset.viewerPartsPanel = ""; // style.css bounds the list's height (B-080)
  partsPanel.append(parts.element, finder.element);
  const audition = createAnimationAudition({ scene, sprite: () => (ready() ? active.sprite : null) });
  const actions = createActionStepsEditor({ onChange: setAction, onPlay: play, onApplyToAll: applyToAll,
    onAudition: audition.play });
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
  // Mirrors the PNG tools' reset button (png-tool-controls.js); refusals use the feedback output.
  const resetButton = document.createElement("button");
  resetButton.type = "button";
  resetButton.textContent = "Reset";
  resetButton.dataset.viewerSpineReset = "";
  resetButton.disabled = true;
  resetButton.addEventListener("click", resetEdits);

  scene.on("status", (sprite, status) => {
    if (active?.sprite !== sprite) return;
    if (status.code === "loaded") syncParts();
    refresh();
    finder.refresh();
  });

  /** In: preview sprite, shared draft record, whether its source lists a companion, and optional
   *   host { spineEdits, onSpineEdits, voiceClips } (see asset-configurer.showCharacter).
   * Out: starts a Spine authoring session.
   * Why: initial loading and late companion arrivals use the same active asset identity; an embedded
   *   host's per-sprite edits replace the retained draft on open, so sprites never share drafts. */
  function show(sprite, draft, hasCompanion, { spineEdits, onSpineEdits, voiceClips = [] } = {}) {
    if (onSpineEdits || spineEdits !== undefined) seedSpineDraft(draft, spineEdits);
    const session = { sprite, draft, hasCompanion, voiceClips, selectedId: null, drawing: false, playing: null, resetting: false };
    session.file = createSpineDraftData(draft, () => sprite.model.companion,
      { onSpineEdits: onSpineEdits ?? null, onRevert: () => reverted(session) });
    active = session;
    if (sprite.status?.code === "loaded") syncParts();
    refresh();
  }

  /** In: the session whose host rejected a draft change. Out: re-applies the restored draft to the preview.
   * Why: the preview must match what the owning sprite actually kept. */
  function reverted(session) {
    if (active !== session) return;
    if (ready()) scene.setSpineDraftParts(session.sprite.id, session.file.read().parts.hidden);
    feedback.value = "Edit not applied";
    refresh();
  }

  /** In: none. Out: drops UI and pending pointer capture, keeping the stored variant draft.
   * Why: switching assets cannot carry another draft's trigger or outline state. */
  function clear() {
    audition.play(null);
    active = null;
    actions.closeMenu();
    overlay.cancel();
    overlay.show([]);
    finder.reset();
    feedback.value = "";
    resetButton.disabled = true;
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

  /** In: none. Out: none; refreshes the animation-parts filter.
   * Why: the "used by the selected animation" lists follow the animation select. */
  function animationChanged() {
    finder.refresh();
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

  /** In: source action { loop, steps, endIdle }. Out: copies the whole action to every trigger.
   * Why: owner 2026-12-15: Loop and End idle travel with the steps; apply-to-all copies data,
   *   never shared step references. */
  function applyToAll(action) {
    update((file) => {
      file.defaultAction = structuredClone(action);
      for (const hitbox of file.hitboxes) hitbox.action = structuredClone(action);
    }, { outlines: false });
  }

  /** In: explicit clicked action or, by default, the selected trigger's action.
   * Out: runs the chosen action only on the preview model.
   * Why: Play auditions the draft before it is written to an asset. Like a stage click, a
   *   running finite action blocks a new Play, but a running looping set gives way (B-065). */
  async function play(action = active && targetAction(active.file.read(), active.selectedId)) {
    const session = active;
    if (!ready() || !action || (session.playing && !session.playing.loop)) return;
    const run = { loop: action.loop === true };
    session.playing = run;
    feedback.value = "Playing";
    const finished = await scene.playSpineAction(session.sprite.id, action);
    if (session.playing !== run) return; // a later Play replaced this looping set
    session.playing = null;
    if (active === session) feedback.value = finished ? "Played" : "Action not played";
  }

  /** In: Reset button click. Out: drops the draft once the host (if any) accepts `onSpineEdits(null)`,
   *   then shows the file companion's parts, hitboxes and actions; a refusal keeps the draft.
   * Why: B-066: a sprite's Spine edits can be dropped so the stage uses the file again.
   * Side effects: host callback; preview slot mask; feedback "Edit not applied" on refusal. */
  async function resetEdits() {
    const session = active;
    if (!ready() || session.drawing || session.resetting || !session.draft.companion) return;
    session.resetting = true;
    feedback.value = "";
    resetButton.disabled = true;
    const done = await session.file.reset();
    session.resetting = false;
    if (active !== session) return;
    if (done) {
      const file = session.file.read();
      if (!file.hitboxes.some(({ id }) => id === session.selectedId)) session.selectedId = null;
      if (ready()) scene.setSpineDraftParts(session.sprite.id, file.parts.hidden);
    } else feedback.value = "Edit not applied";
    refresh();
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
      parts: slots, clips: active.voiceClips, enabled: enabled && !drawing });
    resetButton.disabled = !enabled || drawing || active.resetting || !active.draft.companion;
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
    return active && { companion: active.file.read(), draft: active.draft.companion ?? null, selectedId: active.selectedId,
      audition: audition.current() };
  }

  return { parts: partsPanel, hitboxes: hitboxes.element, actions: actionPanel, resetButton, show, clear, inspect,
    toolChanged: drawing.toolChanged, animationChanged };
}

/** In: companion and selected hitbox id, or null for the default.
 * Out: the selected action or null.
 * Why: an explicitly selected hitbox must never fall back to the default action on Play. */
function targetAction(file, selectedId) {
  return selectedId ? file.hitboxes.find(({ id }) => id === selectedId)?.action ?? null : file.defaultAction;
}
