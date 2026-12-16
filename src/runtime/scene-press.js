/**
 * scene-press.js: the press concern of SceneController (scene.js): what a click on a sprite
 * plays (voice, bubble, companion action or the hold-to-play click animation) and its release.
 *
 * `installScenePress(SceneController)` copies these methods onto the controller's prototype,
 * like scene-bubbles.js, so they are called exactly as before (`scene.pressSprite(...)`) and
 * run with `this` = the controller. `ScenePressMethods` is only the method holder.
 *
 * Controller state used here: `holdingSprite` (sprite with an active click animation), `canvas`.
 * Controller methods used: `playSpriteAudio`, `showSpriteBubble`, `playSpineAction`.
 *
 * INDEX
 *   installScenePress     copy the methods below onto SceneController.prototype
 *   ScenePressMethods     method holder
 *     pressSprite         a press: voice + bubble, then the companion action or the click animation
 *     _clickAction        the companion click action at a point, or null
 *     releaseSprite       end the held click animation
 */
import { stepContent } from "./companion-format.js";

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
   * Side effects: audio, bubble, animation tracks; may stop a looping set. */
  pressSprite(sprite, x, y) {
    if (!sprite) return;
    if (sprite.model.spineActionActive) return;
    const action = this._clickAction(sprite, x, y);
    const steps = action?.steps.map(stepContent) ?? [];
    if (!steps.some((step) => step.voice)) this.playSpriteAudio(sprite);
    if (!steps.some((step) => step.bubble)) this.showSpriteBubble(sprite);
    if (action) {
      this.playSpineAction(sprite.id, action);
      return;
    }
    const name = sprite.clickAnimation;
    if (name && name !== "none") {
      this.holdingSprite = sprite;
      sprite.model.startClickAnimation(name);
    }
  }

  /** In: sprite and the pressed canvas CSS-px point (non-finite = unknown).
   * Out: the companion action (finite or looping set) a click there plays, or null for the click animation.
   * Why: a resolved action replaces the hold-to-play click animation; no companion or no point keeps it. */
  _clickAction(sprite, x, y) {
    const model = sprite.model;
    if (!model.effectiveCompanion || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    return model.spineActionAtPoint(x, y, this.canvas.clientWidth || 1, this.canvas.clientHeight || 1);
  }

  /** In: none. Out: none.
   * Why: releasing the pointer finishes the held click animation gracefully.
   * Side effects: clears `holdingSprite`; animation tracks. */
  releaseSprite() {
    if (!this.holdingSprite) return;
    const sprite = this.holdingSprite;
    this.holdingSprite = null;
    sprite.model.stopClickAnimation();
  }
}
