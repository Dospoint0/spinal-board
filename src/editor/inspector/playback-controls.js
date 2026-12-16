/**
 * playback-controls.js: the inspector's variant, animation, click-animation,
 * play/pause, restart, loop and speed controls for the active sprite.
 *
 * INDEX
 *   createPlaybackControls     build this part from the inspector context
 *   populateVariantSelectFor   fill the variant menu for a sprite's character
 *   onActiveAnimationsChanged  fill the animation menu, then the click menu
 *   rebuildClickSelectFor      fill the click menu and pick its default
 *   updatePlayPauseLabel       show Play or Pause for the active player
 *   populateSpeedSelect        fill the speed menu from SPEEDS
 *   wirePlaybackControls       connect the playback controls' listeners
 */
import { defaultClickAnimation } from "../../runtime/scene.js";
import { SPEEDS } from "../../runtime/spine-player.js";

/** In: ctx (inspector context: scene, charactersById, getActiveSprite,
 *   getActivePlayer, elements, optional onPlaybackChanged(sprite): called after an animation,
 *   click, loop or speed change so an open configurer Playback menu follows, B-085).
 * Out: { populateVariantSelectFor, onActiveAnimationsChanged, rebuildClickSelectFor,
 *   updatePlayPauseLabel, populateSpeedSelect, wirePlaybackControls }
 * Why: playback settings are one section of the inspector with their own menus. */
export function createPlaybackControls(ctx) {
  const { scene, charactersById, getActiveSprite, getActivePlayer } = ctx;
  const onPlaybackChanged = ctx.onPlaybackChanged ?? (() => {});
  const { variantSelect, animationSelect, clickSelect, playPauseBtn, restartBtn, loopCheck, speedSelect } = ctx.elements;

  /** In: sprite (scene sprite).
   * Out: no return value; refills the variant menu and selects the sprite's variant.
   * Why: custom image/video assets have no variants, so the menu is disabled for them. */
  function populateVariantSelectFor(sprite) {
    const character = charactersById.get(sprite.characterId);
    variantSelect.innerHTML = "";
    // Custom image/video assets have no variants.
    const variants = character && character.variants ? Object.keys(character.variants) : [];
    if (!variants.length) {
      const opt = document.createElement("option");
      opt.textContent = "(no variants)";
      opt.disabled = true;
      opt.selected = true;
      variantSelect.appendChild(opt);
      variantSelect.disabled = true;
      return;
    }
    variantSelect.disabled = false;
    for (const name of variants) {
      const opt = document.createElement("option");
      opt.value = name;
      opt.textContent = name;
      if (name === sprite.variant) opt.selected = true;
      variantSelect.appendChild(opt);
    }
  }

  /** In: sprite, names (animation names), selected (current animation),
   *   opts ({ forceDefault } passed on to the click menu).
   * Out: no return value; refills the animation and click menus.
   * Why: a sprite's animations are only known once its model has loaded. */
  function onActiveAnimationsChanged(sprite, names, selected, opts = {}) {
    animationSelect.innerHTML = "";
    if (!names.length) {
      const opt = document.createElement("option");
      opt.textContent = "(no animations)";
      opt.disabled = true;
      opt.selected = true;
      animationSelect.appendChild(opt);
      animationSelect.disabled = true;
      rebuildClickSelectFor(sprite, [], opts);
      updatePlayPauseLabel();
      return;
    }
    animationSelect.disabled = false;
    for (const name of names) {
      const opt = document.createElement("option");
      opt.value = name;
      opt.textContent = name;
      if (name === selected) opt.selected = true;
      animationSelect.appendChild(opt);
    }
    rebuildClickSelectFor(sprite, names, opts);
    updatePlayPauseLabel();
  }

  /** In: sprite, names (animation names), opts ({ forceDefault }: use the kind default).
   * Out: no return value; refills the click menu and stores the choice on the sprite.
   * Why: a fresh load applies the kind default; re-activating keeps the manual choice. */
  function rebuildClickSelectFor(sprite, names, opts = {}) {
    clickSelect.innerHTML = "";
    const noneOpt = document.createElement("option");
    noneOpt.value = "none";
    noneOpt.textContent = "none";
    clickSelect.appendChild(noneOpt);
    for (const name of names) {
      const opt = document.createElement("option");
      opt.value = name;
      opt.textContent = name;
      clickSelect.appendChild(opt);
    }
    clickSelect.disabled = names.length === 0;

    // A fresh load applies the kind-specific default. Spine: variant-specific
    // (aim -> aim_fire, cover -> reload, normal -> action). Live2D: the model's
    // inferred reaction motion (e.g. a touch-named motion or TapBody group). On
    // a mere re-activation of the same sprite, keep the manual choice.
    const stored = sprite.clickAnimation;
    const fallback = () => {
      if (sprite.kind === "live2d") {
        const d = sprite.model.live2d?.defaultClickName;
        if (d && names.includes(d)) return d;
        const byStem = names.find((n) => /touch|tap|click|press|hit/i.test(n));
        return byStem ?? "none";
      }
      return defaultClickAnimation(sprite.variant, names);
    };
    const wanted = opts.forceDefault
      ? fallback()
      : stored === "none" || (stored && names.includes(stored))
        ? stored
        : fallback();
    clickSelect.value = wanted;
    sprite.clickAnimation = wanted;
  }

  /** In: none (reads the active player).
   * Out: no return value; sets the play/pause button's label and enabled state.
   * Why: the label mirrors the player's paused state after every playback change. */
  function updatePlayPauseLabel() {
    const p = getActivePlayer();
    if (!p) {
      playPauseBtn.textContent = "Pause";
      playPauseBtn.disabled = true;
      return;
    }
    playPauseBtn.textContent = p.paused ? "Play" : "Pause";
    playPauseBtn.disabled = !p.playing && !p.currentAnimation;
  }

  /** In: none.
   * Out: no return value; fills the speed menu with 1x selected.
   * Why: the speed choices come from the runtime's SPEEDS list. */
  function populateSpeedSelect() {
    speedSelect.innerHTML = "";
    for (const s of SPEEDS) {
      const opt = document.createElement("option");
      opt.value = String(s);
      opt.textContent = `${s}x`;
      if (s === 1) opt.selected = true;
      speedSelect.appendChild(opt);
    }
  }

  /** In: none (uses ctx.elements).
   * Out: no return value; adds the variant, animation, click, play/pause, restart,
   *   loop and speed listeners.
   * Why: each change applies to the active sprite and is persisted with the stage; settings
   *   changes are announced through onPlaybackChanged (the runtime emits no event, B-085). */
  function wirePlaybackControls() {
    variantSelect.addEventListener("change", () => {
      const sprite = getActiveSprite();
      if (!sprite) return;
      sprite.variant = variantSelect.value;
      scene.loadSprite(sprite);
      scene.persistStage();
    });

    animationSelect.addEventListener("change", () => {
      const sprite = getActiveSprite();
      if (!sprite) return;
      sprite.model.setAnimation(animationSelect.value, loopCheck.checked);
      updatePlayPauseLabel();
      scene.persistStage();
      onPlaybackChanged(sprite);
    });

    clickSelect.addEventListener("change", () => {
      const sprite = getActiveSprite();
      if (sprite) {
        sprite.clickAnimation = clickSelect.value;
        scene.persistStage();
        onPlaybackChanged(sprite);
      }
    });

    playPauseBtn.addEventListener("click", () => {
      const sprite = getActiveSprite();
      if (!sprite || !sprite.model.currentAnimation) return;
      sprite.model.togglePause();
      updatePlayPauseLabel();
      scene.persistStage();
    });

    restartBtn.addEventListener("click", () => {
      const sprite = getActiveSprite();
      if (!sprite) return;
      sprite.model.restart();
      updatePlayPauseLabel();
    });

    loopCheck.addEventListener("change", () => {
      const sprite = getActiveSprite();
      if (sprite) {
        sprite.model.setLoop(loopCheck.checked);
        scene.persistStage();
        onPlaybackChanged(sprite);
      }
    });

    speedSelect.addEventListener("change", () => {
      const sprite = getActiveSprite();
      if (sprite) {
        sprite.model.setSpeed(Number(speedSelect.value));
        scene.persistStage();
        onPlaybackChanged(sprite);
      }
    });
  }

  return {
    populateVariantSelectFor,
    onActiveAnimationsChanged,
    rebuildClickSelectFor,
    updatePlayPauseLabel,
    populateSpeedSelect,
    wirePlaybackControls,
  };
}
