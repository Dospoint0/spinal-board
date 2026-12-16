/**
 * spine-action.js: one action run (finite or looping set) for a loaded Spine model.
 *
 * INDEX
 *   previewAction  snapshot and validate a playable action draft (combined steps)
 *   _usableStep    internal: a step without its unknown animation, or null when nothing is left
 *   SpineAction    save prior playback and expose the completion promise
 *     advance      start steps up to one that waits (animation, or voice/bubble), the end, or wrap
 *     endAfterPass a looping set completes at the end of its current pass instead of wrapping
 *     _wait        internal: continue once a step's voice and bubble have ended
 *     update       advance when the current Spine track has finished
 *     finish       settle the promise and restore normal playback
 *
 * NOTES
 *   A step's parts, voice, bubble and animation start together (B-069, owner 2026-12-15).
 *   The run moves on when the step's animation ends; voice and bubble carry on. A step
 *   without an animation waits for its voice and bubble (media callbacks return a
 *   Promise that settles when each ends, or null when nothing plays); a parts-only step
 *   moves on at once.
 *   A looping set told to `endAfterPass` (a released hold, B-087 Q18) runs its remaining steps
 *   of the current pass (one run through all its steps), then completes like a finite set:
 *   endIdle if usable, else the prior track.
 */
import { COMPANION_LIMITS, COMPANION_VERSION, decodeCompanion, stepContent } from "./companion-format.js";

/** In: action draft and loaded animation names.
 * Out: detached { loop, steps, endIdle } with combined steps, or null.
 * Why: a draft edit after Play must not change the sequence already running; a looping
 *   set needs a usable animation step, or wrapping would never wait for a frame. */
export function previewAction(raw, animationNames) {
  if (!Array.isArray(raw?.steps) || raw.steps.length > COMPANION_LIMITS.maxSteps) return null;
  const { companion, issues } = decodeCompanion({ spinal: COMPANION_VERSION, defaultAction: raw });
  if (issues.length) return null;
  const { loop, steps, endIdle } = companion.defaultAction;
  const usable = steps.map((step) => _usableStep(stepContent(step), animationNames)).filter(Boolean);
  if (!usable.length || (loop && !usable.some((step) => step.animation))) return null;
  return { loop, steps: usable, endIdle: animationNames.includes(endIdle) ? endIdle : null };
}

/** In: combined step, loaded animation names. Out: the step (animation null if unknown), or null.
 * Why: playback skips missing animation names, but the step's voice, bubble and parts still play. */
function _usableStep(step, animationNames) {
  if (!step.animation || animationNames.includes(step.animation.name)) return step;
  const rest = { ...step, animation: null };
  return rest.voice || rest.bubble || rest.parts ? rest : null;
}

export class SpineAction {
  /** In: loaded model, validated action, media { voice(voice), bubble(bubble) } callbacks
   *   (each -> Promise settled when it ends, or null when nothing plays).
   * Out: inactive runner with a Promise<boolean> for its eventual result.
   * Why: playback controls and saved settings belong to the main animation; voice and
   *   bubble content belong to the scene's sprite. */
  constructor(model, action, media) {
    this.model = model;
    this.action = action;
    this.media = media ?? {};
    const track = model.state.tracks[0];
    this.prior = {
      name: track?.animation?.name,
      time: track?.trackTime ?? 0,
      loop: track?.loop ?? model.loop,
    };
    this.index = 0;
    this.track = null;
    this.waiting = null;
    this.finished = false;
    this.lastPass = false;
    this.promise = new Promise((resolve) => { this.resolve = resolve; });
  }

  /** In: none. Out: starts steps until one waits (its animation track, or its voice/bubble),
   *   completes a finite run, or wraps a looping set to its first step (it completes only
   *   after `endAfterPass`).
   * Why: parts-only steps occupy their sequence position without waiting a frame;
   *   previewAction guarantees a looping set reaches an animation step each pass.
   * Side effects: parts, voice, bubble, track 0; a throwing media callback ends the run (false). */
  advance() {
    const { model, action } = this;
    this.waiting = null;
    while (!this.finished && (this.index < action.steps.length || (action.loop && !this.lastPass))) {
      if (this.index >= action.steps.length) this.index = 0;
      const { animation, voice, bubble, parts } = action.steps[this.index++];
      if (parts) model._applySpineActionParts(parts.show, parts.hide);
      let ends;
      try {
        ends = [voice && this.media.voice?.(voice), bubble && this.media.bubble?.(bubble)].filter(Boolean);
      } catch {
        return this.finish(false);
      }
      if (animation) {
        model.state.timeScale = animation.speed;
        this.track = model.state.setAnimation(0, animation.name, animation.repeat > 1);
        this.endTime = this.track.animation.duration * animation.repeat;
        if (!Number.isFinite(this.endTime / animation.speed)) this.finish(false);
        return;
      }
      if (ends.length) return this._wait(ends);
    }
    if (!this.finished) this.finish(true);
  }

  /** In: none. Out: true when this call made a running looping set end after its pass; false
   *   for a finished run, a finite set, or one already ending.
   * Why: a looping hold set finishes its current pass after release, then returns to idle
   *   (owner 2026-12-16, B-087 Q18); a finished run or a finite set is left alone.
   * Side effects: the run completes (true) instead of wrapping to its first step. */
  endAfterPass() {
    if (this.finished || !this.action.loop || this.lastPass) return false;
    this.lastPass = true;
    return true;
  }

  /** In: promises of the step's voice and bubble. Out: none; advances once all settle.
   * Why: a step without an animation lasts as long as its longer voice or bubble; a
   *   stale wait (the run finished or moved on meanwhile) does nothing. */
  _wait(ends) {
    const token = this.waiting = {};
    Promise.allSettled(ends).then(() => {
      if (!this.finished && this.waiting === token) this.advance();
    });
  }

  /** In: none (after model applies the updated Spine state). Out: none.
   * Why: the animation's clock respects its speed and never relies on wall time; while a
   *   step waits for its voice/bubble, the last animation's end must not advance again. */
  update() {
    if (!this.track) return;
    if (this.model.state.tracks[0] !== this.track) this.finish(false, false);
    else if (!this.waiting && this.track.trackTime >= this.endTime) this.advance();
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
