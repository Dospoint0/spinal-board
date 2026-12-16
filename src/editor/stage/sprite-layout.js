/**
 * sprite-layout.js: layout edits of one sprite on the stage (pin to canvas
 * fractions, keyboard resize, scale from the inspector control).
 *
 * INDEX
 *   createSpriteLayout   build this part from the stage context
 *   canvasSize           stage canvas size in CSS px (never 0)
 *   pinSprite            freeze a sprite's rendered position and size as canvas fractions
 *   scaleActiveSprite    grow or shrink the active sprite by a factor (keyboard +/-; not locked ones)
 *   setSpriteScale       apply and persist a scale edit from the scale control (not locked ones)
 */

/** In: ctx (stage context: scene, scaleControl, getPerspective, getActiveSprite,
 *   elements.stageCanvas); parts (filled by stage.js; updateEditOverlays is read at call time).
 * Out: { canvasSize, pinSprite, scaleActiveSprite, setSpriteScale }
 * Why: every stage edit (drag, resize, keys, slider) works in the same canvas fractions. */
export function createSpriteLayout(ctx, parts) {
  const { scene, scaleControl, getPerspective, getActiveSprite } = ctx;
  const { stageCanvas } = ctx.elements;

  /** In: none (reads the stage canvas).
   * Out: { w, h } in CSS px, each at least 1.
   * Why: layout fractions divide by the canvas size; a hidden canvas must not give 0. */
  function canvasSize() {
    return {
      w: stageCanvas.clientWidth || 1,
      h: stageCanvas.clientHeight || 1,
    };
  }

  /** In: sprite with a rendered model and mutable layout configuration.
   * Out: no return value; stores position (x, y = on-screen box centre, mirrored or not)
   *   and unscaled bounds as canvas fractions.
   * Why: drag/resize must keep the rendered footprint without consuming the scale
   *   multiplier (pinned fw/fh exclude `scale`, see src/runtime/SUMMARY.md). */
  function pinSprite(sprite) {
    const { w, h } = canvasSize();
    const r = sprite.model.modelRect(w, h);
    if (!r) return;
    const cfg = sprite.model.layoutConfig;
    cfg.x = (r.left + r.right) / (2 * w); // on-screen centre, mirrored or not
    cfg.y = (r.top + r.bottom) / (2 * h);
    const scale = cfg.scale || 1;
    cfg.fw = (r.right - r.left) / (w * scale);
    cfg.fh = (r.bottom - r.top) / (h * scale);
  }

  /** In: resize factor for the active sprite.
   * Out: no return value; updates saved stage dimensions or character scale
   *   (nothing for a locked sprite).
   * Why: keyboard resizing must keep the sprite centered and obey perspective when active;
   *   B-007 lock rule: a locked sprite (own, layer or category lock: scene.isSpriteLocked)
   *   keeps its size (sprite-keys.js also checks).
   *   The on-screen box (fw/fh × scale) has a lower bound only: like the scale field
   *   (B-044), there is no upper limit, so + never shrinks a large sprite. */
  function scaleActiveSprite(factor) {
    const sprite = getActiveSprite();
    if (!sprite || scene.isSpriteLocked(sprite)) return;
    const persp = getPerspective();
    if (persp?.isAutoFor(sprite)) {
      persp.scaleBy(sprite, factor);
      return;
    }
    pinSprite(sprite);
    const cfg = sprite.model.layoutConfig;
    const scale = cfg.scale || 1;
    cfg.fw = Math.max(0.05 / scale, (cfg.fw ?? 0.2 / scale) * factor);
    cfg.fh = Math.max(0.05 / scale, (cfg.fh ?? 0.2 / scale) * factor);
    scene.relayout();
    parts.updateEditOverlays();
    scene.persistStage();
  }

  /** In: normalized scale from the transform control (slider or numeric entry).
   * Out: no return value; updates and persists the active sprite's sizing. A locked
   *   sprite is unchanged and the control is re-rendered with its real value.
   * Why: scale edits affect either manual sizing or the perspective height, never both;
   *   B-007 lock rule blocks both for locked sprites (scene.isSpriteLocked, group locks included). */
  function setSpriteScale(scale) {
    const sprite = getActiveSprite();
    if (!sprite) return;
    const persp = getPerspective();
    if (scene.isSpriteLocked(sprite)) {
      if (persp) persp.syncScaleControl(sprite);
      else scaleControl.render(sprite.model.layoutConfig?.scale ?? 1);
      return;
    }
    if (persp?.isAutoFor(sprite)) {
      persp.setCharScale(sprite, scale);
      return;
    }
    sprite.model.layoutConfig.scale = scale;
    scaleControl.render(scale);
    scene.relayout();
    parts.updateEditOverlays();
    scene.persistStage();
  }

  return { canvasSize, pinSprite, scaleActiveSprite, setSpriteScale };
}
