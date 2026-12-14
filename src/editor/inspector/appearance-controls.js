/**
 * appearance-controls.js: the inspector's size and appearance section (scale,
 * opacity, tint, brightness, RGB balance, mirror) for the active sprite.
 *
 * INDEX
 *   createAppearanceControls   build this part from the inspector context
 *   syncAppearanceControls     show a sprite's scale and appearance settings
 *   wireAppearanceControls     connect the appearance controls' listeners
 */

/** In: ctx (inspector context: scene, scaleControl, getPerspective, getActiveSprite,
 *   setSpriteScale, updateEditOverlays, elements).
 * Out: { syncAppearanceControls, wireAppearanceControls }
 * Why: scale and colour settings are one inspector section; scale edits themselves
 *   are applied by ../stage/ (setSpriteScale), which also serves the keyboard. */
export function createAppearanceControls(ctx) {
  const { scene, scaleControl, getPerspective, getActiveSprite, setSpriteScale, updateEditOverlays } = ctx;
  const {
    opacityRange, opacityValue, tintColor, mirrorCheck, brightnessRange, brightnessValue,
    colorRRange, colorRValue, colorGRange, colorGValue, colorBRange, colorBValue,
  } = ctx.elements;

  /** In: sprite (the active scene sprite).
   * Out: no return value; sets the scale, opacity, tint, brightness, RGB and mirror controls.
   * Why: with perspective auto-sizing, the scale inputs show the character scale instead. */
  function syncAppearanceControls(sprite) {
    const persp = getPerspective();
    // With perspective auto-sizing both Scale inputs edit the character scale.
    if (persp) persp.syncScaleControl(sprite);
    else scaleControl.render(sprite.model.layoutConfig?.scale ?? 1);
    persp?.syncSpritePanel();
    opacityRange.value = String(Math.round(sprite.opacity * 100));
    opacityValue.textContent = `${Math.round(sprite.opacity * 100)}%`;
    tintColor.value = sprite.tint;
    const briPct = Math.round((sprite.brightness ?? 1) * 100);
    brightnessRange.value = String(briPct);
    brightnessValue.textContent = `${briPct}%`;
    const rgb = sprite.rgb || {};
    const setChannel = (range, valueEl, channel) => {
      const pct = Math.round((rgb[channel] ?? 1) * 100);
      range.value = String(pct);
      valueEl.textContent = `${pct}%`;
    };
    setChannel(colorRRange, colorRValue, "r");
    setChannel(colorGRange, colorGValue, "g");
    setChannel(colorBRange, colorBValue, "b");
    mirrorCheck.disabled = false;
    mirrorCheck.checked = !!sprite.model.mirror;
  }

  /** In: none (uses ctx.elements).
   * Out: no return value; adds the opacity, scale, tint, brightness, RGB and mirror listeners.
   * Why: each change recolours, refits or mirrors the active sprite and is persisted with the
   *   stage; mirroring keeps the box in place and the ground anchor (B-025), locked or not. */
  function wireAppearanceControls() {
    opacityRange.addEventListener("input", () => {
      const sprite = getActiveSprite();
      if (!sprite) return;
      sprite.opacity = Number(opacityRange.value) / 100;
      opacityValue.textContent = `${Math.round(sprite.opacity * 100)}%`;
      scene.applySpriteColor(sprite);
      scene.persistStage();
    });

    scaleControl.listen(setSpriteScale);

    tintColor.addEventListener("input", () => {
      const sprite = getActiveSprite();
      if (!sprite) return;
      sprite.tint = tintColor.value;
      scene.applySpriteColor(sprite);
      scene.persistStage();
    });

    brightnessRange.addEventListener("input", () => {
      const sprite = getActiveSprite();
      if (!sprite) return;
      sprite.brightness = Number(brightnessRange.value) / 100;
      brightnessValue.textContent = `${brightnessRange.value}%`;
      scene.applySpriteColor(sprite);
      scene.persistStage();
    });

    // Per-channel RGB balance sliders.
    const wireChannel = (range, valueEl, channel) => {
      range.addEventListener("input", () => {
        const sprite = getActiveSprite();
        if (!sprite) return;
        sprite.rgb = sprite.rgb || { r: 1, g: 1, b: 1 };
        sprite.rgb[channel] = Number(range.value) / 100;
        valueEl.textContent = `${range.value}%`;
        scene.applySpriteColor(sprite);
        scene.persistStage();
      });
    };
    wireChannel(colorRRange, colorRValue, "r");
    wireChannel(colorGRange, colorGValue, "g");
    wireChannel(colorBRange, colorBValue, "b");

    // Mirror flips the sprite about its own centre (B-025): its box, size and
    // perspective floor anchor stay as they are, so nothing is re-sized here.
    mirrorCheck.addEventListener("change", () => {
      const sprite = getActiveSprite();
      if (!sprite) return;
      sprite.model.setMirror(mirrorCheck.checked);
      updateEditOverlays();
      scene.persistStage();
    });
  }

  return { syncAppearanceControls, wireAppearanceControls };
}
