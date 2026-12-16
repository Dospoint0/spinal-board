/**
 * asset-configurer-playback.js: the configurer's Playback menu hooks (B-085) for the opening
 * sprite: read and change its base animation, click animation, loop and speed, and tell an
 * open menu when the inspector (or a reload) changed them.
 *
 * INDEX
 *   createConfigurerPlayback   create the hook factory and change notifier for the editor session
 *     hooksFor                 the viewer's `playback` hooks { get, set, onChange } for one sprite
 *     readSettings             internal: the sprite's current playback settings
 *     applyPatch               internal: apply one change the way the inspector does
 *     notifyPlaybackChanged    re-read the settings in an open Playback menu for that sprite
 *
 * NOTES
 *   Owner decision (B-086 Option A): playback settings are per sprite in the scene. The runtime
 *   emits no event for these changes, so the inspector calls notifyPlaybackChanged (main.js),
 *   and a configurer change refreshes the inspector through onSpriteChanged.
 *   Open owner question 15: the configurer's own preview is not changed (stage sprite only).
 */
import { SPEEDS } from "../runtime/spine-player.js";

/** In: the owning SceneController; onSpriteChanged(sprite) (called after a change from the menu).
 * Out: { hooksFor(sprite, isCurrent), notifyPlaybackChanged(sprite) }.
 * Why: the inspector and the configurer edit the same per-sprite values; each must follow the other. */
export function createConfigurerPlayback(scene, { onSpriteChanged = () => {} } = {}) {
  const listeners = new Map(); // sprite -> Set of the open menu's change listeners

  /** In: scene sprite; isCurrent() -> whether the sprite still shows the configured asset.
   * Out: { get, set, onChange } as the viewer's `playback` option expects (src/viewer/SUMMARY.md).
   * Why: writes must reach only the sprite the configurer was opened on (B-052). */
  function hooksFor(sprite, isCurrent) {
    return {
      get: () => (isCurrent() ? readSettings(sprite) : null),
      set: (patch) => {
        if (!isCurrent() || !applyPatch(sprite, patch)) return false;
        scene.persistStage();
        onSpriteChanged(sprite);
        return true;
      },
      onChange: (listener) => {
        if (!listeners.has(sprite)) listeners.set(sprite, new Set());
        listeners.get(sprite).add(listener);
        return () => {
          listeners.get(sprite)?.delete(listener);
          if (!listeners.get(sprite)?.size) listeners.delete(sprite);
        };
      },
    };
  }

  /** In: scene sprite. Out: { animation, clickAnimation, loop, speed }.
   * Why: the menu shows what the stage sprite really plays (the inspector reads the same fields). */
  function readSettings(sprite) {
    const { model } = sprite;
    return {
      animation: model.currentAnimation ?? null,
      clickAnimation: sprite.clickAnimation ?? "none",
      loop: model.loop !== false,
      speed: model.speed ?? 1,
    };
  }

  /** In: scene sprite, patch with one of { animation, clickAnimation, loop, speed }.
   * Out: true when the change was valid and applied; false (nothing changed) otherwise.
   * Why: same model calls as inspector/playback-controls.js; names the model lacks and
   *   speeds outside SPEEDS are refused, so the menu reverts to the real value. */
  function applyPatch(sprite, patch) {
    const { model } = sprite;
    const names = model.animationNames ?? [];
    if (!patch || typeof patch !== "object") return false;
    if ("animation" in patch) {
      if (!names.includes(patch.animation)) return false;
      model.setAnimation(patch.animation, model.loop !== false);
      return true;
    }
    if ("clickAnimation" in patch) {
      if (patch.clickAnimation !== "none" && !names.includes(patch.clickAnimation)) return false;
      sprite.clickAnimation = patch.clickAnimation;
      return true;
    }
    if ("loop" in patch) {
      if (typeof patch.loop !== "boolean") return false;
      model.setLoop(patch.loop);
      return true;
    }
    if ("speed" in patch) {
      if (!SPEEDS.includes(patch.speed)) return false;
      model.setSpeed(patch.speed);
      return true;
    }
    return false;
  }

  /** In: scene sprite whose playback settings changed outside the configurer.
   * Out: none; an open Playback menu for that sprite re-reads its settings.
   * Why: inspector playback changes emit no scene event (B-085). */
  function notifyPlaybackChanged(sprite) {
    for (const listener of [...(listeners.get(sprite) ?? [])]) listener();
  }

  return { hooksFor, notifyPlaybackChanged };
}
