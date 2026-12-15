/**
 * spine-action.js: one action run (finite or looping set) for a loaded Spine model.
 *
 * INDEX
 *   previewAction  snapshot and validate a playable action draft
 *   SpineAction    save prior playback and expose the completion promise
 *     advance      run immediate steps up to the next animation, the end, or (loop) wrap to the first
 *     update       advance when the current Spine track has finished
 *     finish       settle the promise and restore normal playback
 */
import { COMPANION_LIMITS, COMPANION_VERSION, decodeCompanion } from "./companion-format.js";

/** In: action draft and loaded animation names. Out: detached { loop, steps, endIdle }, or null.
 * Why: a draft edit after Play must not change the sequence already running; a looping
 *   set needs a usable animation step, or wrapping would never wait for a frame. */
export function previewAction(raw, animationNames) {
  if (!Array.isArray(raw?.steps) || raw.steps.length > COMPANION_LIMITS.maxSteps) return null;
  const { companion, issues } = decodeCompanion({ spinal: COMPANION_VERSION, defaultAction: raw });
  if (issues.length) return null;
  const { loop, steps, endIdle } = companion.defaultAction;
  const usable = steps.filter((step) => step.type !== "animation" || animationNames.includes(step.name));
  if (!usable.length || (loop && !usable.some((step) => step.type === "animation"))) return null;
  return { loop, steps: usable, endIdle: animationNames.includes(endIdle) ? endIdle : null };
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

  /** In: none. Out: installs the next animation track, completes a finite run, or
   *   wraps a looping set to its first step (it never completes on its own).
   * Why: parts and bubbles occupy their sequence position without waiting a frame;
   *   previewAction guarantees a looping set reaches an animation step each pass. */
  advance() {
    const { model, action } = this;
    while (!this.finished && (this.index < action.steps.length || action.loop)) {
      if (this.index >= action.steps.length) this.index = 0;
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
