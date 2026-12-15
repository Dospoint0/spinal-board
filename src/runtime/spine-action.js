/**
 * spine-action.js: one finite action preview for a loaded Spine model.
 *
 * INDEX
 *   previewAction  snapshot and validate a compatible action draft
 *   SpineAction    save prior playback and expose the completion promise
 *     advance      run immediate steps up to the next animation or the end
 *     update       advance when the current Spine track has finished
 *     finish       settle the promise and restore normal playback
 */
import { COMPANION_LIMITS, decodeCompanion } from "./companion-format.js";

/** In: action draft and loaded animation names. Out: detached action, or null.
 * Why: finite Play must reject unsupported loops before doing anything, and a
 * draft edit after Play must not change the sequence already running. */
export function previewAction(raw, animationNames) {
  if (!Array.isArray(raw?.steps) || raw.steps.length > COMPANION_LIMITS.maxSteps) return null;
  const { companion, issues } = decodeCompanion({ spinal: 1, defaultAction: raw });
  if (issues.length) return null;
  const { steps, endIdle } = companion.defaultAction;
  if (steps.some((step) => step.loop === true)) return null; // Loop semantics are pending.
  const usable = steps.filter((step) => step.type !== "animation" || animationNames.includes(step.name));
  return usable.length ? { steps: usable, endIdle: animationNames.includes(endIdle) ? endIdle : null } : null;
}

export class SpineAction {
  /** In: loaded model, validated action and one bubble callback.
   * Out: inactive runner with a Promise<boolean> for its eventual result.
   * Why: playback controls and saved settings belong to the main animation. */
  constructor(model, action, showBubble) {
    this.model = model;
    this.action = action;
    this.showBubble = showBubble;
    const track = model.state.tracks[0];
    this.prior = {
      name: track?.animation?.name,
      time: track?.trackTime ?? 0,
      loop: track?.loop ?? model.loop,
    };
    this.index = 0;
    this.track = null;
    this.finished = false;
    this.promise = new Promise((resolve) => { this.resolve = resolve; });
  }

  /** In: none. Out: installs the next animation track or completes the run.
   * Why: parts and bubbles occupy their sequence position without waiting a frame. */
  advance() {
    const { model, action } = this;
    while (!this.finished && this.index < action.steps.length) {
      const step = action.steps[this.index++];
      if (step.type === "animation") {
        model.state.timeScale = step.speed;
        this.track = model.state.setAnimation(0, step.name, step.repeat > 1);
        this.endTime = this.track.animation.duration * step.repeat;
        if (!Number.isFinite(this.endTime / step.speed)) this.finish(false);
        return;
      }
      if (step.type === "parts") model._applySpineActionParts(step.show, step.hide);
      else {
        try {
          this.showBubble?.();
        } catch {
          this.finish(false);
        }
      }
    }
    if (!this.finished) this.finish(true);
  }

  /** In: none (after model applies the updated Spine state). Out: none.
   * Why: the animation's clock respects its speed and never relies on wall time. */
  update() {
    if (!this.track) return;
    if (this.model.state.tracks[0] !== this.track) this.finish(false, false);
    else if (this.track.trackTime >= this.endTime) this.advance();
  }

  /** In: completion boolean; whether to restore playback when cancelling.
   * Out: settles the preview and removes it from the model exactly once.
   * Why: unload must not touch discarded tracks; manual controls must take over. */
  finish(completed, restore = true) {
    if (this.finished) return;
    this.finished = true;
    const { model, action, prior } = this;
    model._spineAction = null;
    model.state.timeScale = model.speed;
    if (completed && action.endIdle) {
      model.state.setAnimation(0, action.endIdle, true);
      if (model.paused || !model.playing) model._applySpinePose(0);
    } else if (restore && this.track) {
      if (prior.name) model.state.setAnimation(0, prior.name, prior.loop).trackTime = prior.time;
      else model.state.clearTrack(0);
      if (model.paused || !model.playing) model._applySpinePose(0);
    }
    this.resolve(completed);
  }
}
