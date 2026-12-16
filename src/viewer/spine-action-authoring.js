/**
 * spine-action-authoring.js: the Spine Actions menu: trigger picker, action editor, Play and Interact audition.
 *
 * INDEX
 *   createSpineActionAuthoring   mount the trigger picker, click/hold choice and action editor for the active Spine session
 *     refresh                    show the selected trigger's action and the trigger list
 *     setAction / applyToAll     write the chosen action, or copy it to every trigger (same press kind)
 *     play                       play an action (default: the selected trigger's) on the preview
 *     previewClick               Interact tool: play the hitbox/default click or hold action under a press
 *     endPress                   Interact tool: a release before the hold threshold plays the click,
 *                                after it ends a held looping hold set
 *     endHeldLoop                the held looping hold set finishes its current pass, then idles (Q18)
 *     cancelPress                drop a waiting Interact press
 *     clear                      stop an audition, a waiting press and close menus when the asset goes
 *   targetAction                 read the selected or default action of one press kind from a companion
 *   writeAction                  store an action into the selected or default trigger of one press kind
 *
 * NOTES
 *   The coordinator (spine-authoring.js) owns the session, the draft and the selection; this file
 *   only edits actions through its `update` and reports through its `setFeedback`.
 *   B-087 (b): each trigger has a click action (`action` / `defaultAction`) and a hold action
 *   (`holdAction` / `defaultHoldAction`); the press-kind select chooses which one the editor shows.
 *   The Interact press waits like the stage (runtime HOLD_THRESHOLD_MS) only where a hold action applies.
 *   A looping hold set it starts loops while held; the release (or the next Interact press) lets it
 *   finish its current pass, then idle (scene.endSpineActionAfterPass, Q18/Q19). Play of a looping
 *   hold set keeps looping until replaced or stopped.
 */
import { createActionStepsEditor } from "./action-steps-editor.js";
import { createAnimationAudition } from "./animation-audition.js";
import { HOLD_THRESHOLD_MS } from "../runtime/scene-press.js";
import { stagePoint } from "./hitbox-overlay.js";

const KINDS = [["click", "Click"], ["hold", "Hold"]];

/** In: { scene, canvas, pointerTools, session() -> active session | null, ready() -> boolean,
 *   update(mutate, options) -> boolean, onSelect(id), setFeedback(text) }.
 * Out: { element, refresh, play, clear, audition, played() -> the action the latest Play started, or null }.
 * Why: action editing and its previews are one concern, apart from parts, hitboxes and the draft lifecycle. */
export function createSpineActionAuthoring({ scene, canvas, pointerTools, session, ready, update, onSelect, setFeedback }) {
  const audition = createAnimationAudition({ scene, sprite: () => (ready() ? session().sprite : null) });
  const actions = createActionStepsEditor({ onChange: setAction, onPlay: play, onApplyToAll: applyToAll,
    onAudition: audition.play });
  // PLACEHOLDER: not designed (native trigger picker). The B-087 press-kind select (native, label
  // "Press", Click/Hold, beside Trigger) is the owner's final design (2026-12-16).
  const element = document.createElement("div");
  const label = document.createElement("label");
  const triggers = document.createElement("select");
  let triggerOptions = "";
  triggers.dataset.viewerActionTrigger = "";
  triggers.addEventListener("change", () => onSelect(triggers.value));
  label.append("Trigger ", triggers);
  const kindLabel = document.createElement("label");
  const kindSelect = document.createElement("select");
  kindSelect.dataset.viewerActionKind = "";
  kindSelect.append(...KINDS.map(([value, text]) => new Option(text, value)));
  // Kept while mounted, like the trigger's menus; a new asset opens on the same kind.
  let kind = "click";
  kindSelect.addEventListener("change", () => {
    kind = kindSelect.value;
    if (session()) onSelect(session().selectedId ?? ""); // re-shows the same trigger, now with this kind
  });
  kindLabel.append(" Press ", kindSelect);
  element.append(label, kindLabel, actions.element);
  let pending = null; // the Interact press still down: { click, timer, active }
  let heldLoop = null; // { active, run }: the looping hold set that press started (Q18)
  let lastPlayed = null; // diagnostics: the action the latest Play started (inspect().spine.played)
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
    triggers.disabled = kindSelect.disabled = !enabled || drawing;
    kindSelect.value = kind;
    if (rows) actions.show({ action: targetAction(file, selectedId, kind), animations: enabled ? sprite.model.animationNames : [],
      parts: slots, clips: voiceClips, enabled: enabled && !drawing });
  }

  /** In: a complete action from the row editor. Out: replaces the selected trigger's action of the shown kind.
   * Why: action edits never alter another trigger, nor the other press kind of the same trigger. */
  function setAction(action) {
    const { selectedId } = session();
    update((file) => writeAction(file, selectedId, kind, action), { outlines: false, rows: false });
  }

  /** In: source action { loop, steps, endIdle }. Out: copies the whole action to every trigger's
   *   action of the shown press kind (clicks to clicks, holds to holds).
   * Why: owner 2026-12-15: Loop and End idle travel with the steps; apply-to-all copies data,
   *   never shared step references. B-087: the other press kind is left alone. */
  function applyToAll(action) {
    update((file) => {
      writeAction(file, null, kind, structuredClone(action));
      for (const { id } of file.hitboxes) writeAction(file, id, kind, structuredClone(action));
    }, { outlines: false });
  }

  /** In: explicit clicked action or, by default, the selected trigger's action.
   * Out: runs the chosen action only on the preview model.
   * Why: Play auditions the draft before it is written to an asset. Like a stage click, a
   *   running finite action blocks a new Play, but a running looping set gives way (B-065). */
  async function play(action) {
    const active = session();
    action ??= active && targetAction(active.file.read(), active.selectedId, kind);
    if (!ready() || !action || (active.playing && !active.playing.loop)) return;
    const run = { loop: action.loop === true };
    active.playing = run;
    lastPlayed = action;
    setFeedback("Playing");
    const finished = await scene.playSpineAction(active.sprite.id, action);
    if (active.playing !== run) return; // a later Play replaced this looping set
    active.playing = null;
    if (session() === active) setFeedback(finished ? "Played" : "Action not played");
  }

  /** In: primary pointerdown on the preview canvas while the Interact tool is active.
   * Out: auditions the hitbox or default click action found at that point; where the draft has a
   *   hold action there, waits: release before HOLD_THRESHOLD_MS plays the click, holding past it the hold.
   * Why: a user can check the authored region directly without changing the editor's trigger selection;
   *   B-087: the preview press behaves like a stage press. */
  function previewClick(event) {
    if (pointerTools.current() !== "interact" || !ready() || session().drawing || event.button !== 0
      || event.defaultPrevented) return;
    cancelPress();
    endHeldLoop();
    const [x, y] = stagePoint(canvas, event);
    const active = session();
    const at = (trigger) => active.sprite.model.spineActionAtPoint(x, y, canvas.clientWidth, canvas.clientHeight,
      active.file.read(), trigger);
    const click = at("click");
    const hold = at("hold");
    if (!hold) {
      if (click) void play(click);
      return;
    }
    const timer = setTimeout(() => {
      if (session() !== active) return cancelPress();
      pending = { ...pending, click: null, timer: 0 }; // the release now only ends a held loop
      const before = active.playing;
      void play(hold); // sets active.playing synchronously when the Play is accepted
      if (active.playing?.loop && active.playing !== before) heldLoop = { active, run: active.playing };
      else cancelPress();
    }, HOLD_THRESHOLD_MS);
    pending = { click, timer, active };
    for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, endPress, true);
    window.addEventListener("blur", endPress);
  }

  /** In: the release (pointerup/cancel or window blur) of a waiting or held Interact press.
   * Out: none; plays the click action resolved at press time, or ends the press's looping hold.
   * Why: like the stage, a quick press is a click even where a hold action exists, and a
   *   looping hold set finishes its current pass after release (B-087 Q18). */
  function endPress() {
    const waiting = pending;
    cancelPress();
    endHeldLoop();
    if (waiting?.click && session() === waiting.active) void play(waiting.click);
  }

  /** In: none. Out: none; forgets the held looping hold set.
   * Why: the press that started it ended (release, cancel, blur or the next Interact press): it
   *   finishes its current pass, then idles, like the stage (owner 2026-12-16, Q18). Only a loop
   *   Interact's own hold started and that still runs is ended; a later Play is left alone.
   * Side effects: scene.endSpineActionAfterPass on the preview sprite. */
  function endHeldLoop() {
    const held = heldLoop;
    heldLoop = null;
    if (held && session() === held.active && held.active.playing === held.run) {
      scene.endSpineActionAfterPass(held.active.sprite.id);
    }
  }

  /** In: none. Out: none; forgets a waiting Interact press and its listeners.
   * Why: a press must resolve once, and never after its asset went away. */
  function cancelPress() {
    if (!pending) return;
    clearTimeout(pending.timer);
    pending = null;
    for (const type of ["pointerup", "pointercancel"]) window.removeEventListener(type, endPress, true);
    window.removeEventListener("blur", endPress);
  }

  /** In: none. Out: ends an audition and a waiting press and closes the step menu.
   * Why: switching or unloading the asset must not leave a preview animation or popover behind. */
  function clear() {
    cancelPress();
    heldLoop = null;
    lastPlayed = null;
    audition.play(null);
    actions.closeMenu();
  }

  return { element, refresh, play, clear, audition, played: () => lastPlayed };
}

/** In: companion, selected hitbox id (null for the default) and press kind ("click" | "hold").
 * Out: the selected action or null.
 * Why: an explicitly selected hitbox must never fall back to the default action on Play. */
function targetAction(file, selectedId, kind) {
  const key = kind === "hold" ? "holdAction" : "action";
  if (selectedId) return file.hitboxes.find(({ id }) => id === selectedId)?.[key] ?? null;
  return kind === "hold" ? file.defaultHoldAction ?? null : file.defaultAction;
}

/** In: writable companion, hitbox id (null for the default), press kind and the action to store.
 * Out: none; sets `action` / `holdAction` of that hitbox, or `defaultAction` / `defaultHoldAction`.
 * Why: B-087: click and hold actions are separate companion fields of the same trigger. */
function writeAction(file, selectedId, kind, action) {
  if (!selectedId) {
    file[kind === "hold" ? "defaultHoldAction" : "defaultAction"] = action;
    return;
  }
  const hitbox = file.hitboxes.find((item) => item.id === selectedId);
  if (hitbox) hitbox[kind === "hold" ? "holdAction" : "action"] = action;
}
