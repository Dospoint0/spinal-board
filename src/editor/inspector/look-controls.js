/**
 * look-controls.js: the inspector's "Scene look" section (B-034b–B-037): light /
 * colour grade, depth haze, contact shadow and the one-shot auto-match button for
 * the active sprite.
 *
 * INDEX
 *   createLookControls   build this part from the inspector context
 *   syncLookControls     show a sprite's grade, haze and shadow settings
 *   readShadow           shadow settings from the inputs (null when switched off)
 *   wireLookControls     connect the Scene look listeners
 *
 * NOTES
 *   Every edit goes through the runtime setters (setSpriteGrade/Haze/Shadow), which
 *   normalise, persist and emit settingsApplied. Strength 0 turns grade/haze off; the
 *   colour inputs keep their last colour then, so raising the strength again reuses it.
 *   PLACEHOLDER: not designed (controls, ranges shown as % / °).
 */

/** In: ctx (inspector context: scene, getActiveSprite, autoMatchSprite(id) -> Promise<changed>
 *   (optional; SceneController.autoMatchSprite, B-037), statusEl,
 *   elements: lookAutoMatch, lookGradeColor, lookGradeRange, lookGradeValue, lookHazeColor,
 *   lookHazeRange, lookHazeValue, lookShadowCheck, lookShadowOptions and the shadow
 *   size/softness/darkness/offset/direction ranges and outputs).
 * Out: { syncLookControls, wireLookControls }
 * Why: the owner placed these per-sprite scene-fit effects in their own section. */
export function createLookControls(ctx) {
  const { scene, getActiveSprite } = ctx;
  const el = ctx.elements;
  /** Shadow inputs: [field, range, output, scale (saved = range / scale), unit]. */
  const shadowFields = [
    ["size", el.lookShadowSizeRange, el.lookShadowSizeValue, 100, "%"],
    ["softness", el.lookShadowSoftnessRange, el.lookShadowSoftnessValue, 100, "%"],
    ["darkness", el.lookShadowDarknessRange, el.lookShadowDarknessValue, 100, "%"],
    ["offset", el.lookShadowOffsetRange, el.lookShadowOffsetValue, 100, "%"],
    ["direction", el.lookShadowDirectionRange, el.lookShadowDirectionValue, 1, "°"],
  ];

  /** In: sprite (the active scene sprite).
   * Out: no return value; sets the grade, haze and shadow inputs.
   * Why: each sprite has its own Scene look; "off" leaves the colour inputs as they were. */
  function syncLookControls(sprite) {
    for (const [effect, color, range, out] of [
      [sprite.grade, el.lookGradeColor, el.lookGradeRange, el.lookGradeValue],
      [sprite.haze, el.lookHazeColor, el.lookHazeRange, el.lookHazeValue],
    ]) {
      if (effect) color.value = effect.color;
      const pct = Math.round((effect?.strength ?? 0) * 100);
      range.value = String(pct);
      out.textContent = `${pct}%`;
    }
    const shadow = sprite.shadow;
    el.lookShadowCheck.checked = !!shadow;
    el.lookShadowOptions.hidden = !shadow;
    if (shadow) {
      for (const [field, range, out, scale, unit] of shadowFields) {
        const v = Math.round(shadow[field] * scale);
        range.value = String(v);
        out.textContent = `${v}${unit}`;
      }
    }
    el.lookAutoMatch.disabled = !ctx.autoMatchSprite;
  }

  /** In: none (reads the shadow inputs).
   * Out: { size, softness, darkness, offset, direction } or null when unchecked.
   * Why: the runtime stores the whole shadow object; null switches it off. */
  function readShadow() {
    if (!el.lookShadowCheck.checked) return null;
    const shadow = {};
    for (const [field, range, , scale] of shadowFields) shadow[field] = Number(range.value) / scale;
    return shadow;
  }

  /** In: none (uses ctx.elements).
   * Out: no return value; adds the grade, haze, shadow and auto-match listeners.
   * Why: each input sends the whole effect to the runtime, which persists it. */
  function wireLookControls() {
    const withSprite = (fn) => () => {
      const sprite = getActiveSprite();
      if (sprite) fn(sprite);
    };
    const grade = withSprite((s) => {
      el.lookGradeValue.textContent = `${el.lookGradeRange.value}%`;
      scene.setSpriteGrade(s.id, { color: el.lookGradeColor.value, strength: Number(el.lookGradeRange.value) / 100 });
    });
    const haze = withSprite((s) => {
      el.lookHazeValue.textContent = `${el.lookHazeRange.value}%`;
      scene.setSpriteHaze(s.id, { color: el.lookHazeColor.value, strength: Number(el.lookHazeRange.value) / 100 });
    });
    const shadow = withSprite((s) => {
      el.lookShadowOptions.hidden = !el.lookShadowCheck.checked;
      for (const [, range, out, , unit] of shadowFields) out.textContent = `${range.value}${unit}`;
      scene.setSpriteShadow(s.id, readShadow());
    });
    for (const input of [el.lookGradeColor, el.lookGradeRange]) input.addEventListener("input", grade);
    for (const input of [el.lookHazeColor, el.lookHazeRange]) input.addEventListener("input", haze);
    el.lookShadowCheck.addEventListener("change", shadow);
    for (const [, range] of shadowFields) range.addEventListener("input", shadow);
    el.lookAutoMatch.addEventListener("click", withSprite(async (s) => {
      if (!ctx.autoMatchSprite) return;
      el.lookAutoMatch.disabled = true;
      try {
        const changed = await ctx.autoMatchSprite(s.id);
        // PLACEHOLDER: not designed (wording).
        if (!changed) el.statusEl.textContent = "Auto-match: nothing new to match from this backdrop";
      } finally {
        el.lookAutoMatch.disabled = false;
      }
    }));
  }

  return { syncLookControls, wireLookControls };
}
