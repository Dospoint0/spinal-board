/**
 * backdrop-adjust-controls.js: the background mode's backdrop image adjustments
 * (B-033b): tint, brightness, RGB, scale, position and rotation inputs, and
 * dragging the backdrop on the stage.
 *
 * INDEX
 *   createBackdropAdjustControls   build this part from the scene-settings context
 *   isAdjustable                   true while the backdrop is an image (not a video)
 *   syncBackdropAdjustControls     show or hide the section and show the scene's values
 *   readAdjust                     adjustments from the inputs
 *   startBackdropDrag              pointerdown on the stage: maybe start moving the backdrop
 *   wireBackdropAdjustControls     connect the inputs and the stage drag
 *
 * NOTES
 *   All changes go through SceneController.setBackdropAdjust (normalises, repaints,
 *   persists, emits bgChanged; perspective guides follow through main.js).
 *   Stage drag (PROVISIONAL: interaction details not specified by the owner): only in
 *   edit mode while the panel shows the background; with an asset selected and the
 *   Background switch on, a drag anywhere moves the backdrop; with nothing selected,
 *   only a drag that does not start on a sprite does (a sprite still gets selected).
 *   PLACEHOLDER: not designed (controls and their ranges).
 */
import { BACKDROP_ADJUST_DEFAULTS } from "../../runtime/backdrop-adjust.js";

/** In: ctx (scene-settings context: scene, clientToStage(x, y), isEditMode(),
 *   isBackgroundShown(), getActiveSprite(), elements: backdropAdjustSection, bgTintColor,
 *   the bgBrightness/bgColorR/G/B/bgScale/bgX/bgY/bgRotation ranges and outputs,
 *   stageContent, stageCanvas).
 * Out: { syncBackdropAdjustControls, wireBackdropAdjustControls }
 * Why: background mode edits the backdrop image like the asset panel edits a sprite. */
export function createBackdropAdjustControls(ctx) {
  const { scene } = ctx;
  const el = ctx.elements;
  /** [path in the adjust object, range, output, scale (saved = range / scale), unit]. */
  const fields = [
    ["brightness", el.bgBrightnessRange, el.bgBrightnessValue, 100, "%"],
    ["rgb.r", el.bgColorRRange, el.bgColorRValue, 100, "%"],
    ["rgb.g", el.bgColorGRange, el.bgColorGValue, 100, "%"],
    ["rgb.b", el.bgColorBRange, el.bgColorBValue, 100, "%"],
    ["scale", el.bgScaleRange, el.bgScaleValue, 100, "%"],
    ["x", el.bgXRange, el.bgXValue, 100, "%"],
    ["y", el.bgYRange, el.bgYValue, 100, "%"],
    ["rotation", el.bgRotationRange, el.bgRotationValue, 1, "°"],
  ];
  const get = (obj, path) => path.split(".").reduce((o, k) => o[k], obj);
  let drag = null;

  /** In: none. Out: boolean.
   * Why: adjustments apply to backdrop images only (videos are a long-term goal). */
  function isAdjustable() {
    return scene.bgMode === "image" && !scene.bgIsVideo && !!scene.bgImageBlob;
  }

  /** In: none (reads scene.bgAdjust). Out: no return value.
   * Why: main.js calls this on every bgChanged (image swaps, scene loads, edits). */
  function syncBackdropAdjustControls() {
    el.backdropAdjustSection.hidden = !isAdjustable();
    const adjust = scene.bgAdjust ?? BACKDROP_ADJUST_DEFAULTS;
    el.bgTintColor.value = adjust.tint;
    for (const [path, range, out, scale, unit] of fields) {
      const v = Math.round(get(adjust, path) * scale);
      range.value = String(v);
      out.textContent = `${v}${unit}`;
    }
  }

  /** In: none (reads the inputs). Out: an adjustments object (setBackdropAdjust shape).
   * Why: the runtime stores the whole object and drops it when everything is neutral. */
  function readAdjust() {
    const value = (path) => {
      const [, range, , scale] = fields.find((f) => f[0] === path);
      return Number(range.value) / scale;
    };
    return {
      tint: el.bgTintColor.value,
      brightness: value("brightness"),
      rgb: { r: value("rgb.r"), g: value("rgb.g"), b: value("rgb.b") },
      scale: value("scale"),
      x: value("x"),
      y: value("y"),
      rotation: value("rotation"),
    };
  }

  /** In: pointerdown event on the stage (capture phase).
   * Out: no return value; when the drag applies, it starts and the event stops here.
   * Why: see NOTES; the sprite editing handlers on the canvas must not also run. */
  function startBackdropDrag(ev) {
    if (ev.button !== 0 || !ctx.isEditMode() || !ctx.isBackgroundShown() || !isAdjustable()) return;
    const p = ctx.clientToStage(ev.clientX, ev.clientY);
    if (!ctx.getActiveSprite() && (ev.target !== el.stageCanvas || scene.spriteAtPoint(p.x, p.y))) return;
    ev.stopPropagation();
    ev.preventDefault();
    const start = scene.bgAdjust ?? BACKDROP_ADJUST_DEFAULTS;
    drag = { p, x: start.x, y: start.y, w: el.stageCanvas.clientWidth || 1, h: el.stageCanvas.clientHeight || 1 };
  }

  /** In: none. Out: no return value; wires the inputs and the stage drag listeners.
   * Why: called from main.js's wireEvents with the other background controls. */
  function wireBackdropAdjustControls() {
    const apply = () => {
      for (const [, range, out, , unit] of fields) out.textContent = `${range.value}${unit}`;
      scene.setBackdropAdjust(readAdjust());
    };
    el.bgTintColor.addEventListener("input", apply);
    for (const [, range] of fields) range.addEventListener("input", apply);

    el.stageContent.addEventListener("pointerdown", startBackdropDrag, { capture: true });
    window.addEventListener("pointermove", (ev) => {
      if (!drag) return;
      const p = ctx.clientToStage(ev.clientX, ev.clientY);
      const x = Math.round((drag.x + (p.x - drag.p.x) / drag.w) * 100) / 100;
      const y = Math.round((drag.y + (p.y - drag.p.y) / drag.h) * 100) / 100;
      scene.setBackdropAdjust({ ...(scene.bgAdjust ?? BACKDROP_ADJUST_DEFAULTS), x, y });
    });
    const end = () => {
      drag = null;
    };
    for (const type of ["pointerup", "pointercancel", "blur"]) window.addEventListener(type, end);
  }

  return { syncBackdropAdjustControls, wireBackdropAdjustControls };
}
