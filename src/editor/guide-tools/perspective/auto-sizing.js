/**
 * auto-sizing.js: applies the perspective to the sprites on the stage:
 * sizes auto-sized sprites where their feet stand, re-stacks them by depth,
 * and keeps the Transform › Scale control in step.
 *
 * INDEX
 *   createAutoSizing   factory; returns the functions below
 *   isActive           whether auto-sizing is in force for the scene
 *   isAutoFor          whether the perspective owns this sprite's size
 *   applyAuto          size and place one sprite for its feet position (not locked ones)
 *   footOf             canvas px of a sprite's feet
 *   placeFeet          move a sprite's feet to a canvas point and resize it (not locked ones)
 *   isDepthOrdering    whether depth layering is in force
 *   nearness           internal: depth key of a sprite
 *   applyDepthOrder    re-stack sprites back to front within their layers (by sprite id)
 *   applyHazeDepth     hand each sprite its 0..1 depth for depth haze (B-036), or null
 *   applyAll           size every (or one) sprite, re-stack, set haze depth, persist, refresh
 *   setCharScale       set a sprite's character scale and resize it (not locked ones)
 *   syncScaleControl   show character scale or plain scale in the transform control
 *
 * NOTES
 *   The maths is in src/guides/ (auto-size.js, depth-order.js); this file
 *   reads sprite boxes from the runtime and writes their layoutConfig.
 *   B-007 lock rule: a locked sprite (`scene.isSpriteLocked`: its own, its layer's
 *   or its category's lock) is never resized or moved here, but still takes part
 *   in depth ordering.
 */
import { clampCharScale, CHAR_SCALE_MAX } from "../../../guides/perspective.js";
import { poseLabel } from "./height-text.js";
import { canvasToUv, uvToCanvas, uvToFrame, canvasToFrame } from "../../../guides/backdrop-frame.js";
import { autoSizeBox } from "../../../guides/auto-size.js";
import { depthNearness, compareDepth, hazeDepth } from "../../../guides/depth-order.js";

/** In: deps { scene, state, model (perspective-model.js), renderScale(scale, options?),
 *   getActiveSprite(), updateEditOverlays(), syncSpritePanel() (late-bound) }.
 * Out: { isActive, isAutoFor, applyAuto, footOf, placeFeet, isDepthOrdering,
 *   applyDepthOrder, applyAll, setCharScale, syncScaleControl }.
 * Why: sizing is driven from the panel, the stage, the inspector and scene events. */
export function createAutoSizing({ scene, state, model, renderScale, getActiveSprite, updateEditOverlays, syncSpritePanel }) {
  const { canvasSize, frame, backdropKey, markers, heightInfo, solvedUsable } = model;

  /** In: none.
   * Out: true when perspective and auto-sizing are on with solved, ready guides.
   * Why: sizing against a frame that is still loading would jump. */
  function isActive() {
    return state.settings.enabled && state.settings.auto && scene.perspective === state.settings && solvedUsable() && (!state.frameInfo.url || state.frameInfo.ready);
  }

  /** In: sprite (or null).
   * Out: true when the perspective owns this sprite's size (manual size
   *   controls then edit its character scale instead).
   * Why: sprites in an eye test or calibration are sized by hand meanwhile. */
  function isAutoFor(sprite) {
    if (!sprite || !isActive()) return false;
    if (state.eyeTest && state.eyeTest.spriteId === sprite.id) return false;
    if (state.calibrating && state.calibrating.spriteId === sprite.id) return false;
    return true;
  }

  /** In: sprite and the current solved perspective.
   * Out: whether the layout or relative calibration changed; no writes while
   *   perspective is off, the scene is loading, or the sprite is locked.
   * Why: depth-based resizing uses the ground anchor without discarding manual scale;
   *   B-007 lock rule: a locked sprite keeps its layout and scale. The anchor sits under
   *   the box centre, so mirroring (about that centre, B-025) leaves it valid.
   * Side effects / errors: writes sprite.groundAnchor, perspInvalid, layoutConfig; may set settings.relK. */
  function applyAuto(sprite) {
    if (!state.settings.enabled || scene.perspective !== state.settings || scene.isSpriteLocked(sprite)) return false;
    const settings = state.settings;
    if (!isAutoFor(sprite)) {
      sprite.perspInvalid = false;
      if (!settings.auto || state.eyeTest?.spriteId === sprite.id) sprite.groundAnchor = null;
      return false;
    }
    const cfg = sprite.model.layoutConfig;
    if (!cfg || cfg.fw == null || cfg.fh == null) return false; // not fitted yet
    const { w, h } = canvasSize();
    const r = sprite.model.modelRect(w, h);
    if (!r) return false;
    const boxH = r.bottom - r.top;
    if (!(boxH > 0)) return false;
    const { head, foot } = markers(sprite);
    const f = frame();
    const key = backdropKey();
    if (!sprite.groundAnchor || sprite.groundAnchor.key !== key) {
      sprite.groundAnchor = { ...canvasToUv((r.left + r.right) / 2, r.top + foot * boxH, f), key };
    }
    const { x: footX, y: footY } = uvToCanvas(sprite.groundAnchor, f);
    const fp = uvToFrame(sprite.groundAnchor, f);
    const sized = autoSizeBox({
      boxH,
      aspect: (r.right - r.left) / boxH,
      head,
      foot,
      ppm: state.solved.pxPerMeter(fp.x, fp.y, 1),
      heightM: heightInfo(sprite).cm / 100,
      charScale: clampCharScale(sprite.charScale ?? 1),
      override: settings.override,
      relative: state.solved.status === "relative",
      relK: settings.relK,
      frameScale: f.s,
      canvasH: h,
    });
    sprite.perspInvalid = sized.invalid;
    if (sized.anchored) settings.relK = sized.relK; // first character on relative guides sets the scale
    const newBoxH = sized.boxH;
    const x = footX / w; // layoutConfig.x is the on-screen centre, mirrored or not
    const y = (footY + (0.5 - foot) * newBoxH) / h;
    const k = newBoxH / boxH;
    const moved = Math.abs(x - cfg.x) > 1e-6 || Math.abs(y - cfg.y) > 1e-6;
    const resized = Math.abs(k - 1) > 1e-4;
    if (resized) {
      const scale = cfg.scale || 1;
      cfg.fw = (r.right - r.left) * k / (w * scale);
      cfg.fh = newBoxH / (h * scale);
    }
    cfg.x = x;
    cfg.y = y;
    return moved || resized || sized.anchored;
  }

  /** In: sprite.
   * Out: canvas px { x, y } of its feet (bottom of its box, or its feet marker), or null.
   * Why: stage dragging of auto-sized sprites moves their feet. */
  function footOf(sprite) {
    const { w, h } = canvasSize();
    const r = sprite.model.modelRect(w, h);
    if (!r) return null;
    const { foot } = markers(sprite);
    return { x: (r.left + r.right) / 2, y: r.top + foot * (r.bottom - r.top) };
  }

  /** In: sprite, canvas px (x, y).
   * Out: no return value; a locked or manually sized sprite is left as it is.
   * Why: dragging / nudging an auto-sized sprite moves its feet, then it is
   *   sized for that spot; a locked sprite keeps its anchor and layout (B-007). */
  function placeFeet(sprite, x, y) {
    if (!isAutoFor(sprite) || scene.isSpriteLocked(sprite)) return;
    sprite.groundAnchor = { ...canvasToUv(x, y, frame()), key: backdropKey() };
    applyAll({ only: sprite, persist: false });
  }

  /** In: none.
   * Out: true when perspective and depth layering are on with solved, ready guides.
   * Why: depth layering needs solved guides (auto-sizing itself may be off). */
  function isDepthOrdering() {
    return state.settings.enabled && state.settings.depthOrder && scene.perspective === state.settings && solvedUsable() && (!state.frameInfo.url || state.frameInfo.ready);
  }

  /** In: sprite, frame f.
   * Out: { ppm, y }: nearness and feet y in frame px (-Infinity when unknown).
   * Why: auto-sized sprites use their ground anchor; others their box's feet. */
  function nearness(sprite, f) {
    let p = null;
    if (isAutoFor(sprite) && sprite.groundAnchor && sprite.groundAnchor.key === backdropKey()) {
      p = uvToFrame(sprite.groundAnchor, f);
    } else {
      const foot = footOf(sprite);
      if (foot) p = canvasToFrame(foot.x, foot.y, f);
    }
    if (!p) return { ppm: -Infinity, y: -Infinity };
    return { ppm: depthNearness(state.solved.pxPerMeter(p.x, p.y, 1)), y: p.y };
  }

  /** In: none.
   * Out: true when the draw order changed.
   * Why: re-stack sprites back to front by nearness, keeping the user's layers
   *   as hard groups; stable (src/guides/depth-order.js). Locked sprites count
   *   too: stacking is not a layout edit. Works on sprite ids (B-016). */
  function applyDepthOrder() {
    if (!isDepthOrdering()) return false;
    const order = scene.spriteDrawOrder();
    if (order.length < 2) return false;
    const layerIndex = new Map(scene.layers.map((l, i) => [l.id, i]));
    const f = frame();
    const keyed = order.map((id, i) => {
      const sprite = id == null ? null : scene.sprites.get(id);
      const n = sprite ? nearness(sprite, f) : { ppm: -Infinity, y: -Infinity };
      const layer = sprite && layerIndex.has(sprite.layer) ? layerIndex.get(sprite.layer) : Infinity;
      return { id, i, layer, ...n };
    });
    keyed.sort(compareDepth);
    if (keyed.every((k, i) => k.id === order[i])) return false;
    return scene.setSpriteDrawOrder(keyed.map((k) => k.id));
  }

  /** In: none. Out: true when any sprite's saved haze depth changed.
   * Why: haze strength scales with distance from the solved perspective; without a
   *   usable solve the runtime falls back to full strength (depth null). */
  function applyHazeDepth() {
    const usable = state.settings.enabled && scene.perspective === state.settings && solvedUsable()
      && (!state.frameInfo.url || state.frameInfo.ready);
    let near = null, f = null;
    if (usable) {
      f = frame();
      const { w, h } = canvasSize();
      const bottom = canvasToFrame(w / 2, h, f);
      near = state.solved.pxPerMeter(bottom.x, bottom.y, 1);
    }
    let changed = false;
    for (const sprite of scene.sprites.values()) {
      let depth = null;
      if (usable) {
        const n = nearness(sprite, f);
        if (n.y === -Infinity) continue; // feet unknown (still loading): keep the saved depth
        depth = hazeDepth(n.ppm, near);
      }
      if (scene.setSpriteHazeDepth(sprite.id, depth)) changed = true;
    }
    return changed;
  }

  /** In: { persist = true, only = null (one sprite to resize) }.
   * Out: true when any sprite's size or placement changed.
   * Why: one entry point after anything that affects sizes; re-stacking always
   *   checks the whole stage (locked sprites are skipped by applyAuto, not here).
   * Side effects / errors: re-lays out the stage (`scene.relayout`), refreshes overlays,
   *   may persist the stage. */
  function applyAll({ persist = true, only = null } = {}) {
    let changed = false;
    for (const sprite of scene.sprites.values()) {
      if (only && sprite !== only) continue;
      const was = sprite.perspInvalid;
      if (applyAuto(sprite)) changed = true;
      if (was !== sprite.perspInvalid) changed = true;
    }
    if (changed) {
      scene.relayout();
      updateEditOverlays();
    }
    // Any move or resize can change who stands in front (always checked:
    // `only` limits resizing, not the stacking of the whole stage).
    const reordered = applyDepthOrder();
    const hazed = applyHazeDepth();
    if ((changed || reordered || hazed) && persist) scene.persistStage();
    syncScaleControl();
    syncSpritePanel();
    return changed;
  }

  /** In: sprite, character scale v, { persist = true }.
   * Out: no return value; writes scale only for an unlocked, auto-sized sprite.
   * Why: controls change character scale only while auto-sizing owns it;
   *   a locked sprite shows its actual value instead (B-007). */
  function setCharScale(sprite, v, { persist = true } = {}) {
    if (scene.isSpriteLocked(sprite)) {
      syncScaleControl();
      return;
    }
    if (!isAutoFor(sprite)) return;
    sprite.charScale = clampCharScale(v);
    applyAll({ persist, only: sprite });
    syncScaleControl(sprite);
    if (persist) scene.persistStage();
  }

  /** In: sprite to represent; defaults to the current selection.
   * Out: true when auto-sizing owns the scale; refreshes the transform control.
   * Why: perspective scale has a different range and a pose description. */
  function syncScaleControl(sprite = getActiveSprite()) {
    if (!sprite) return false;
    if (isAutoFor(sprite)) {
      const s = clampCharScale(sprite.charScale ?? 1);
      renderScale(s, {
        max: CHAR_SCALE_MAX,
        title: "Character scale (0.1–2×) — auto-sized by the perspective guides",
        pose: poseLabel(s),
      });
      return true;
    }
    renderScale(sprite.model.layoutConfig?.scale ?? 1);
    return false;
  }

  return { isActive, isAutoFor, applyAuto, footOf, placeFeet, isDepthOrdering, applyDepthOrder, applyAll, setCharScale, syncScaleControl };
}
