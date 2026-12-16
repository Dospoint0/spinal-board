/**
 * sprite-keys.js: keyboard edits of the active sprite (delete, arrow nudges,
 * +/- resize).
 *
 * INDEX
 *   createSpriteKeys   build this part from the stage context
 *   handleSpriteKey    act on one keydown for the active sprite (locked: no nudge or resize)
 */

/** In: ctx (stage context: scene, getPerspective, getActiveSprite, bubbleSelection); parts (filled by
 *   stage.js; pinSprite, canvasSize, scaleActiveSprite, updateEditOverlays read at call time).
 * Out: { handleSpriteKey }
 * Why: main.js's onKeyDown keeps the global guards and shortcut order and hands the
 *   remaining keys here last. */
export function createSpriteKeys(ctx, parts) {
  const { scene, getPerspective, getActiveSprite } = ctx;

  /** In: ev, a keydown that passed main.js's guards (no field focused, no preview,
   *   picker closed) and matched no global shortcut.
   * Out: no return value; deletes, nudges (Shift: 10 px) or resizes the active sprite.
   * Why: stage keys act on the active sprite and obey perspective sizing when active.
   *   A locked sprite (scene.isSpriteLocked: own, layer or category lock) takes no nudge or
   *   resize (the key is still consumed); Delete still acts. While its bubble is selected
   *   (B-056) the sprite takes no key at all, so Delete never removes it by surprise. */
  function handleSpriteKey(ev) {
    if (ctx.bubbleSelection.selectedId() !== null) return;
    const sprite = getActiveSprite();
    if (ev.key === "Delete" || ev.key === "Backspace") {
      ev.preventDefault();
      if (sprite) scene.removeSprite(sprite.id);
      return;
    }
    if (!sprite) return;
    const isResizeKey = ev.key === "+" || ev.key === "=" || ev.key === "-" || ev.key === "_";
    if (scene.isSpriteLocked(sprite) && (ev.key.startsWith("Arrow") || isResizeKey)) {
      ev.preventDefault(); // same default handling as an unlocked sprite, minus the edit
      return;
    }
    if (ev.key.startsWith("Arrow")) {
      ev.preventDefault();
      parts.pinSprite(sprite);
      const cfg = sprite.model.layoutConfig;
      const { w, h } = parts.canvasSize();
      const step = ev.shiftKey ? 10 : 1;
      const dx = ev.key === "ArrowLeft" ? -step : ev.key === "ArrowRight" ? step : 0;
      const dy = ev.key === "ArrowUp" ? -step : ev.key === "ArrowDown" ? step : 0;
      const persp = getPerspective();
      if (persp?.isAutoFor(sprite)) {
        const foot = persp.footOf(sprite);
        if (foot) {
          persp.placeFeet(sprite, foot.x + dx, foot.y + dy);
          parts.updateEditOverlays();
          scene.persistStage();
          return;
        }
      }
      sprite.groundAnchor = null;
      cfg.x = (cfg.x ?? 0.5) + dx / w;
      cfg.y = (cfg.y ?? 0.5) + dy / h;
      scene.relayout();
      persp?.applyDepthOrder();
      parts.updateEditOverlays();
      scene.persistStage();
      return;
    }
    if (ev.key === "+" || ev.key === "=") {
      ev.preventDefault();
      parts.scaleActiveSprite(1.1);
      return;
    }
    if (ev.key === "-" || ev.key === "_") {
      ev.preventDefault();
      parts.scaleActiveSprite(1 / 1.1);
    }
  }

  return { handleSpriteKey };
}
