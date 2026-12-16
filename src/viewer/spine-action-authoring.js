/**
 * spine-action-authoring.js: the Spine Actions menu: trigger picker, action editor, Play and Interact audition.
 *
 * INDEX
 *   createSpineActionAuthoring   mount the trigger picker and action editor for the active Spine session
 *     refresh                    show the selected trigger's action and the trigger list
 *     setAction / applyToAll     write the chosen action, or copy it to every trigger
 *     play                       play an action (default: the selected trigger's) on the preview
 *     previewClick               Interact tool: play the hitbox/default action under a press
 *     clear                      stop an audition and close menus when the asset goes
 *   targetAction                 read the selected or default action from a companion
 *
 * NOTES
 *   The coordinator (spine-authoring.js) owns the session, the draft and the selection; this file
 *   only edits actions through its `update` and reports through its `setFeedback`.
 */
import { createActionStepsEditor } from "./action-steps-editor.js";
import { createAnimationAudition } from "./animation-audition.js";
import { stagePoint } from "./hitbox-overlay.js";

/** In: { scene, canvas, pointerTools, session() -> active session | null, ready() -> boolean,
 *   update(mutate, options) -> boolean, onSelect(id), setFeedback(text) }.
 * Out: { element, refresh, play, clear, audition }.
 * Why: action editing and its previews are one concern, apart from parts, hitboxes and the draft lifecycle. */
export function createSpineActionAuthoring({ scene, canvas, pointerTools, session, ready, update, onSelect, setFeedback }) {
  const audition = createAnimationAudition({ scene, sprite: () => (ready() ? session().sprite : null) });
  const actions = createActionStepsEditor({ onChange: setAction, onPlay: play, onApplyToAll: applyToAll,
    onAudition: audition.play });
  // PLACEHOLDER: not designed (native trigger picker).
  const element = document.createElement("div");
  const label = document.createElement("label");
  const triggers = document.createElement("select");
  let triggerOptions = "";
  triggers.dataset.viewerActionTrigger = "";
  triggers.addEventListener("change", () => onSelect(triggers.value));
  label.append("Trigger ", triggers);
  element.append(label, actions.element);
  canvas.addEventListener("pointerdown", previewClick);

  /** In: { file (companion), enabled, slots, rows } from the coordinator's refresh.
   * Out: none; updates the trigger list and, when `rows`, the action editor.
   * Why: rebuilding rows on every edit would drop focus from the control being edited. */
  function refresh({ file, enabled, slots, rows }) {
    const { sprite, selectedId, drawing, voiceClips } = session();
    const optionsKey = JSON.stringify(file.hitboxes.map(({ name, id }) => [name, id]));
    if (optionsKey !== triggerOptions) {
      triggers.replaceChildren(new Option("Default action", ""), ...file.hitboxes.map(({ name, id }) => new Option(name || id, id)));
      triggerOptions = optionsKey;
    }
    triggers.value = selectedId ?? "";
    triggers.disabled = !enabled || drawing;
    if (rows) actions.show({ action: targetAction(file, selectedId), animations: enabled ? sprite.model.animationNames : [],
      parts: slots, clips: voiceClips, enabled: enabled && !drawing });
  }

  /** In: a complete action from the row editor. Out: replaces the selected trigger's action.
   * Why: action edits never alter another trigger. */
  function setAction(action) {
    const { selectedId } = session();
    update((file) => {
      if (!selectedId) file.defaultAction = action;
      else {
        const hitbox = file.hitboxes.find((item) => item.id === selectedId);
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
  async function play(action) {
    const active = session();
    action ??= active && targetAction(active.file.read(), active.selectedId);
    if (!ready() || !action || (active.playing && !active.playing.loop)) return;
    const run = { loop: action.loop === true };
    active.playing = run;
    setFeedback("Playing");
    const finished = await scene.playSpineAction(active.sprite.id, action);
    if (active.playing !== run) return; // a later Play replaced this looping set
    active.playing = null;
    if (session() === active) setFeedback(finished ? "Played" : "Action not played");
  }

  /** In: primary pointerdown on the preview canvas while the Interact tool is active.
   * Out: auditions the hitbox or default action found at that point, if any.
   * Why: a user can check the authored region directly without changing the editor's trigger selection. */
  function previewClick(event) {
    if (pointerTools.current() !== "interact" || !ready() || session().drawing || event.button !== 0
      || event.defaultPrevented) return;
    const [x, y] = stagePoint(canvas, event);
    const active = session();
    const action = active.sprite.model.spineActionAtPoint(x, y, canvas.clientWidth, canvas.clientHeight, active.file.read());
    if (action) void play(action);
  }

  /** In: none. Out: ends an audition and closes the step menu.
   * Why: switching or unloading the asset must not leave a preview animation or popover behind. */
  function clear() {
    audition.play(null);
    actions.closeMenu();
  }

  return { element, refresh, play, clear, audition };
}

/** In: companion and selected hitbox id, or null for the default.
 * Out: the selected action or null.
 * Why: an explicitly selected hitbox must never fall back to the default action on Play. */
function targetAction(file, selectedId) {
  return selectedId ? file.hitboxes.find(({ id }) => id === selectedId)?.action ?? null : file.defaultAction;
}
