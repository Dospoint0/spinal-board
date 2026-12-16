/**
 * scene-press.js: the press concern of SceneController (scene.js): what a click or a hold on
 * a sprite plays (voice, bubble, companion action or the hold-to-play click animation) and
 * its release.
 *
 * `installScenePress(SceneController)` copies these methods onto the controller's prototype,
 * like scene-bubbles.js, so they are called exactly as before (`scene.pressSprite(...)`) and
 * run with `this` = the controller. `ScenePressMethods` is only the method holder.
 *
 * Controller state used here: `holdingSprite` (sprite with an active click animation),
 * `_holdWait` (B-087 press waiting for the hold threshold), `_heldLoop` (looping hold run
 * started by the current press, Q18), `canvas`, `sprites`.
 * Controller methods used: `playSpriteAudio`, `showSpriteBubble`, `playSpineAction`.
 *
 * INDEX
 *   HOLD_THRESHOLD_MS     press length that turns a click into a hold (450 ms, owner 2026-12-16)
 *   installScenePress     copy the methods below onto SceneController.prototype
 *   ScenePressMethods     method holder
 *     pressSprite         a press: click at once, or wait for the hold threshold (B-087)
 *     releaseSprite       end a waiting press as a click, a held looping hold set after its
 *                         pass, then the held click animation
 *     _playPress          play one click or hold: voice + bubble defaults, then the action
 *     _holdFired          the threshold passed while still pressed: play the hold action
 *     _cancelHoldWait     drop a waiting press without playing anything
 *     _endHeldLoop        let the looping hold set of the ended press finish its current pass
 *     _pressAction        the companion action of a trigger at a point, or null
 *
 * NOTES
 *   B-087 (owner 2026-12-16): where no hold action exists at the point a press behaves exactly
 *   as before (click action on press; hold-to-play click animation). Where one exists the press
 *   waits: a release before HOLD_THRESHOLD_MS plays the click (the click action resolved at
 *   press time, or the click animation for one instance), holding past it plays the hold
 *   action instead. Click and hold actions resolve separately at the press point (a hitbox
 *   without steps for a trigger counts as absent for it, like clicks). A press while a finite
 *   action runs is ignored entirely; a running looping set gives way to the played action.
 *   A hold plays the sprite's default voice and bubble under the same rule as a click: a hold
 *   step with a voice / bubble replaces it (owner 2026-12-16, Q17). The threshold is 450 ms
 *   (owner 2026-12-16, Q16). A looping hold set plays while pressed; once the press that
 *   started it ends (release, pointer cancel, blur, or the next press) it finishes its current
 *   pass, i.e. the rest of the current run through all its steps, then returns to idle like a
 *   finished finite action: endIdle, else the prior track (owner 2026-12-16, Q18). If another
 *   action replaced it meanwhile the release changes nothing. Looping click sets keep looping.
 */
import { stepContent } from "./companion-format.js";

/** Press length (ms) after which a press on a hold action plays the hold action (owner 2026-12-16). */
export const HOLD_THRESHOLD_MS = 450;

/**
 * In:   target class (SceneController).
 * Out:  none.
 * Why:  keeps press handling out of scene.js while keeping the same methods on the same
 *       object; descriptors are copied as-is (non-enumerable like class methods).
 * Side effects: defines the ScenePressMethods methods on `target.prototype`.
 */
export function installScenePress(target) {
  for (const name of Object.getOwnPropertyNames(ScenePressMethods.prototype)) {
    if (name === "constructor") continue;
    Object.defineProperty(target.prototype, name, Object.getOwnPropertyDescriptor(ScenePressMethods.prototype, name));
  }
}

/** Method holder for installScenePress; `this` is always a SceneController. */
class ScenePressMethods {
  /** In: sprite; the pressed canvas CSS-px point (x, y). Out: none.
   * Why: every click plays the sprite's voice line and speech bubble; the companion action at
   *   that point (B-009) replaces the hold-to-play click animation (owner, 2026-12-15), and
   *   replaces the matching default: any step with a voice skips the sprite's voice, any step
   *   with a bubble skips its bubble (B-069). A click while a finite companion action runs is
   *   ignored entirely (owner 2026-12-16); a running looping set gives way to the clicked action.
   *   With a hold action at the point (B-087) the press waits for release or the threshold.
   * Side effects: audio, bubble, animation tracks; may stop a looping set; may start a timer. */
  pressSprite(sprite, x, y) {
    if (!sprite) return;
    this._cancelHoldWait();
    this._endHeldLoop();
    if (sprite.model.spineActionActive) return;
    const click = this._pressAction(sprite, x, y, "click");
    const hold = this._pressAction(sprite, x, y, "hold");
    if (!hold) {
      this._playPress(sprite, click, true);
      return;
    }
    const wait = { sprite, click, hold, timer: 0 };
    wait.timer = setTimeout(() => this._holdFired(wait), HOLD_THRESHOLD_MS);
    this._holdWait = wait;
  }

  /** In: none. Out: none.
   * Why: a release before the hold threshold is a click (B-087); a looping hold set ends after
   *   its current pass (Q18); then the held click animation finishes gracefully (so a quick tap
   *   plays one instance of it, as before). Callers also call it on pointer cancel and blur.
   * Side effects: may play the click; may end a looping set; clears `holdingSprite`. */
  releaseSprite() {
    const wait = this._holdWait;
    if (wait) {
      this._cancelHoldWait();
      if (!wait.sprite.model.spineActionActive) this._playPress(wait.sprite, wait.click, true);
    }
    this._endHeldLoop();
    if (!this.holdingSprite) return;
    const sprite = this.holdingSprite;
    this.holdingSprite = null;
    sprite.model.stopClickAnimation();
  }

  /** In: sprite, the resolved action (or null), clickAnimation (true: no action falls back to
   *   the sprite's hold-to-play click animation).
   * Out: none.
   * Why: clicks and holds share the voice/bubble default rule (B-069) and action playback. */
  _playPress(sprite, action, clickAnimation) {
    const steps = action?.steps.map(stepContent) ?? [];
    if (!steps.some((step) => step.voice)) this.playSpriteAudio(sprite);
    if (!steps.some((step) => step.bubble)) this.showSpriteBubble(sprite);
    if (action) {
      this.playSpineAction(sprite.id, action);
      return;
    }
    const name = sprite.clickAnimation;
    if (clickAnimation && name && name !== "none") {
      this.holdingSprite = sprite;
      sprite.model.startClickAnimation(name);
    }
  }

  /** In: the waiting press record. Out: none.
   * Why: still pressed past the threshold: the hold action plays instead of the click (B-087).
   *   A stale timer, a removed sprite or a finite action started meanwhile plays nothing. A
   *   looping hold run that started is remembered for the release (Q18); comparing runs keeps
   *   a rejected Play from adopting a looping set that was already running.
   * Side effects: as `_playPress`; may set `_heldLoop`. */
  _holdFired(wait) {
    if (this._holdWait !== wait) return;
    this._holdWait = null;
    const sprite = wait.sprite;
    if (this.sprites.get(sprite.id) !== sprite || sprite.model.spineActionActive) return;
    const before = sprite.model.spineActionRun;
    this._playPress(sprite, wait.hold, false);
    const run = sprite.model.spineActionRun;
    if (run && run !== before && run.action.loop) this._heldLoop = { sprite, run };
  }

  /** In: none. Out: none.
   * Why: the press that started a looping hold set has ended: the set finishes its current
   *   pass, then returns to idle (owner 2026-12-16, Q18). A run already stopped or replaced
   *   ignores it (`endAfterPass` on a finished run is a no-op).
   * Side effects: clears `_heldLoop`; the run completes after its pass. */
  _endHeldLoop() {
    const held = this._heldLoop;
    if (!held) return;
    this._heldLoop = null;
    held.run.endAfterPass();
  }

  /** In: none. Out: none.
   * Why: a new press, a removed sprite or a release replaces the waiting press. */
  _cancelHoldWait() {
    if (!this._holdWait) return;
    clearTimeout(this._holdWait.timer);
    this._holdWait = null;
  }

  /** In: sprite, the pressed canvas CSS-px point (non-finite = unknown), trigger "click" | "hold".
   * Out: the companion action (finite or looping set) of that trigger there, or null (no
   *   companion, no point, nothing for that trigger).
   * Why: a click action replaces the click animation; a hold action makes the press wait (B-087). */
  _pressAction(sprite, x, y, trigger) {
    const model = sprite.model;
    if (!model.effectiveCompanion || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    return model.spineActionAtPoint(x, y, this.canvas.clientWidth || 1, this.canvas.clientHeight || 1, undefined, trigger);
  }
}
