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
 *     setCrop                                set or clear the draft's crop (B-078)
 *     resetEdits                             Reset: drop the draft (a sprite's Spine edits) for the file (B-066)
 *     ready / refresh / syncParts / syncCrop / inspect   reflect the current draft in the preview
 *     update               apply one companion edit and refresh the tools
 *
 * NOTES
 *   The Draw hitboxes lifecycle and tool switching live in hitbox-drawing.js; the Actions menu
 *   (trigger picker, action editor, Play, Interact audition) in spine-action-authoring.js.
 */
import { createHitboxControls } from "./hitbox-controls.js";
import { createHitboxDrawing } from "./hitbox-drawing.js";
import { createHitboxOverlay } from "./hitbox-overlay.js";
import { createPartFinder } from "./part-finder.js";
import { createSpineActionAuthoring } from "./spine-action-authoring.js";
import { createSpineCropControls } from "./spine-crop-controls.js";
import { createSpineDraftData, seedSpineDraft } from "./spine-draft-data.js";
import { createSpinePartControls } from "./spine-part-controls.js";

/** In: isolated preview scene, stage, canvas and the pointer tools { element, current, select }.
 * Out: one set of reusable Spine draft tools and their lifecycle functions.
 * Why: both hosts edit only the loaded asset variant's draft, not a scene or source file. */
export function createSpineAuthoring({ scene, stage, canvas, pointerTools }) {
  let active = null;
  const overlay = createHitboxOverlay({ stage, canvas, onShape: (tool, shape) => drawing.commit(tool, shape),
    pickBone: (points) => finder.boneAt(points), project: (bone) => active?.sprite.model.boneStageTransform(bone, canvas.clientWidth, canvas.clientHeight) });
  // Created before the part finder so its canvas listener keeps running first.
  const action = createSpineActionAuthoring({ scene, canvas, pointerTools, session: () => active, ready, update,
    onSelect: selectHitbox, setFeedback: (text) => { feedback.value = text; } });
  const parts = createSpinePartControls({ onToggle: togglePart });
  const hitboxes = createHitboxControls({ onSelect: selectHitbox, onDraw: (tool) => drawing.begin(tool),
    onCancel: () => drawing.cancel(), onRemove: removeHitbox, onRename: renameHitbox });
  pointerTools.element.append(hitboxes.drawSettings);
  const drawing = createHitboxDrawing({ overlay, pointerTools, session: () => active, ready, refresh, update,
    requestDraw: () => hitboxes.requestDraw(), chooseBone: (bone) => hitboxes.chooseBone(bone) });
  const finder = createPartFinder({ stage, canvas, parts, hitboxes, model: () => (ready() ? active.sprite.model : null),
    isSelecting: () => pointerTools.current() === "select" });
  // PLACEHOLDER: not designed (Parts section content: list, then the animation switch).
  const partsPanel = document.createElement("div");
  partsPanel.dataset.viewerPartsPanel = ""; // style.css bounds the list's height (B-080)
  partsPanel.append(parts.element, finder.element);
  // PLACEHOLDER: not designed (action feedback).
  const actionPanel = document.createElement("div");
  const feedback = document.createElement("output");
  feedback.dataset.viewerSpineStatus = "";
  actionPanel.append(action.element, feedback);
  const crop = createSpineCropControls({ onApply: setCrop, onClear: () => setCrop(null) });
  // Mirrors the PNG tools' reset button (png-tool-controls.js); refusals use the feedback output.
  const resetButton = document.createElement("button");
  resetButton.type = "button";
  resetButton.textContent = "Reset";
  resetButton.dataset.viewerSpineReset = "";
  resetButton.disabled = true;
  resetButton.addEventListener("click", resetEdits);

  scene.on("status", (sprite, status) => {
    if (active?.sprite !== sprite) return;
    if (status.code === "loaded") {
      syncParts();
      syncCrop();
    }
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
    if (sprite.status?.code === "loaded") {
      syncParts();
      syncCrop();
    }
    refresh();
  }

  /** In: the session whose host rejected a draft change. Out: re-applies the restored draft to the preview.
   * Why: the preview must match what the owning sprite actually kept. */
  function reverted(session) {
    if (active !== session) return;
    if (ready()) scene.setSpineDraftParts(session.sprite.id, session.file.read().parts.hidden);
    syncCrop();
    feedback.value = "Edit not applied";
    refresh();
  }

  /** In: none. Out: drops UI and pending pointer capture, keeping the stored variant draft.
   * Why: switching assets cannot carry another draft's trigger or outline state. */
  function clear() {
    action.clear();
    hitboxes.show({});
    active = null;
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

  /** In: crop { x, y, width, height } in skeleton units, or null to remove it.
   * Out: none; stores it in the draft (published to a host like any edit) and shows it in the preview.
   * Why: B-078: the crop is a companion field, saved with the asset or in the sprite's Spine edits;
   *   the draft companion's validation refuses a bad rectangle ("Edit not applied"). */
  function setCrop(rect) {
    update((file) => { file.crop = rect; }, { crop: true, outlines: false });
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
      syncCrop();
    } else feedback.value = "Edit not applied";
    refresh();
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
    action.refresh({ file, enabled, slots, rows });
    crop.show({ crop: file.crop ?? null, bounds: enabled ? sprite.model.setupBounds ?? null : null, enabled: enabled && !drawing });
    resetButton.disabled = !enabled || drawing || active.resetting || !active.draft.companion;
  }

  /** In: none. Out: applies the current draft's default hidden parts to the preview.
   * Why: late companion defaults cannot erase an existing variant draft. */
  function syncParts() {
    if (active?.draft.companion) scene.setSpineDraftParts(active.sprite.id, active.file.read().parts.hidden);
  }

  /** In: none. Out: previews the draft's crop (none = uncropped), or the file's when there is no draft.
   * Why: B-078: the draft replaces the file companion, crop included; a load drops the runtime's draft crop. */
  function syncCrop() {
    if (active?.sprite.status?.code !== "loaded") return;
    const { sprite, draft } = active;
    if (draft.companion) scene.setSpineDraftCrop(sprite.id, draft.companion.crop ?? null);
    else scene.clearSpineDraftCrop(sprite.id);
  }

  /** In: companion mutation and optional refresh options. Out: whether validation accepted it.
   * Why: every editing control uses the shared versioned companion model. */
  function update(mutate, options) {
    if (!ready() || active.drawing) return false;
    const changed = active.file.change(mutate);
    if (changed && options?.parts) syncParts();
    if (changed && options?.crop) syncCrop();
    if (!changed) feedback.value = "Edit not applied";
    refresh(changed ? options : undefined);
    return changed;
  }

  /** In: none. Out: current data, editable draft and selected trigger, or null for non-Spine.
   * Why: diagnostics distinguish loaded data from materialized edits that can later be saved. */
  function inspect() {
    return active && { companion: active.file.read(), draft: active.draft.companion ?? null, selectedId: active.selectedId,
      audition: action.audition.current(), played: action.played() };
  }

  return { parts: partsPanel, hitboxes: hitboxes.element, actions: actionPanel, crop: crop.element, resetButton, show, clear, inspect,
    toolChanged: drawing.toolChanged, animationChanged };
}
