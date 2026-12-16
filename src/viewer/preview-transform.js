/**
 * preview-transform.js: zoom and rotation of the isolated preview sprite.
 *
 * INDEX
 *   createPreviewTransform   mount the controls for preview-only transforms
 *     applyZoom              relayout with the preview scale
 *     zoomAt                 scale by a factor, keeping one stage point fixed
 *     panBy                  move the preview by a stage-px offset
 *     centre                 on-screen centre of the preview model as canvas fractions
 *     applyRotation          rotate the preview model
 *     reset                  restore the inputs to their untransformed values
 *     enable                 toggle availability of the preview inputs
 *   numberInput              append a labelled placeholder input
 *
 * NOTES
 *   Zoom and pan write the preview model's layoutConfig (scale, x/y centre fractions); a new
 *   sprite starts with a fresh layoutConfig, so both reset on asset switch or unload.
 */
// Keep pathological input from producing an unusably small projection.
const MAX_ZOOM_PERCENT = 10_000;
const MIN_ZOOM_PERCENT = 1;

/** In: bar element, isolated preview scene and its canvas (for stage size in CSS px).
 * Out: { reset, enable, zoomAt, panBy, centre }.
 * Why: inspection transforms are neither drafts nor edits to the owning scene. */
export function createPreviewTransform({ bar, scene, canvas }) {
  const zoom = numberInput(bar, "Zoom (%) ", "viewerZoom");
  zoom.min = String(MIN_ZOOM_PERCENT);
  zoom.max = String(MAX_ZOOM_PERCENT);
  const rotation = numberInput(bar, "Rotation (°) ", "viewerRotation");
  zoom.addEventListener("input", applyZoom);
  rotation.addEventListener("input", applyRotation);
  reset();

  /** In: none; reads the zoom percent input.
   * Out: none; scales the preview around its fitted centre.
   * Why: inspect detail without changing authored scale or the background. */
  function applyZoom() {
    const model = scene.getActivePlayer();
    const percent = zoom.valueAsNumber;
    if (!model || !Number.isFinite(percent) || percent < MIN_ZOOM_PERCENT || percent > MAX_ZOOM_PERCENT) return;
    model.layoutConfig.scale = percent / 100;
    scene.relayout();
  }

  /** In: zoom factor (> 0) and the stage point (CSS px) to keep fixed.
   * Out: none; rescales the preview around that point and updates the Zoom field.
   * Why: wheel zoom toward the pointer, like the editor's Ctrl + wheel stage zoom. */
  function zoomAt(factor, x, y) {
    const config = scene.getActivePlayer()?.layoutConfig;
    if (!config || zoom.disabled || !(factor > 0)) return;
    const scale = config.scale || 1;
    const percent = Math.min(MAX_ZOOM_PERCENT, Math.max(MIN_ZOOM_PERCENT, scale * factor * 100));
    const ratio = percent / 100 / scale;
    const width = canvas.clientWidth || 1;
    const height = canvas.clientHeight || 1;
    // The model scales around its centre, so moving the centre away from the point by the
    // same ratio keeps the point over the same part of the model.
    config.x = (x + ((config.x ?? 0.5) * width - x) * ratio) / width;
    config.y = (y + ((config.y ?? 0.5) * height - y) * ratio) / height;
    config.scale = percent / 100;
    zoom.value = String(Math.round(percent * 100) / 100);
    scene.relayout();
  }

  /** In: stage-px offset. Out: none; moves the preview model's on-screen centre.
   * Why: the Pan tool inspects off-centre detail without storing a position. */
  function panBy(dx, dy) {
    const config = scene.getActivePlayer()?.layoutConfig;
    if (!config || zoom.disabled) return;
    config.x = (config.x ?? 0.5) + dx / (canvas.clientWidth || 1);
    config.y = (config.y ?? 0.5) + dy / (canvas.clientHeight || 1);
    scene.relayout();
  }

  /** In: none. Out: { x, y } centre fractions of the preview model, or null without one.
   * Why: diagnostics and tests observe pan and pointer-anchored zoom. */
  function centre() {
    const config = scene.getActivePlayer()?.layoutConfig;
    return config ? { x: config.x ?? 0.5, y: config.y ?? 0.5 } : null;
  }

  /** In: none; reads the clockwise degrees input.
   * Out: none; rotates only the preview sprite.
   * Why: re-use the runtime's pivot and angle normalisation. */
  function applyRotation() {
    const sprite = scene.getActiveSprite();
    const angle = rotation.valueAsNumber;
    if (sprite && Number.isFinite(angle)) scene.setSpriteRotation(sprite.id, angle);
  }

  /** In: none.
   * Out: none; resets and disables the inputs until a new sprite is shown.
   * Why: switches and closes do not preserve temporary inspection transforms. */
  function reset() {
    zoom.value = "100";
    rotation.value = "0";
    enable(false);
  }

  /** In: enabled boolean.
   * Out: none; updates availability of both transform inputs.
   * Why: there is no target for a preview transform when the stage is empty. */
  function enable(enabled) {
    zoom.disabled = rotation.disabled = !enabled;
  }

  return { reset, enable, zoomAt, panBy, centre };
}

/** In: host element, visible label text and dataset key.
 * Out: native number input, appended inside its label.
 * Why: expose both transforms without prescribing their final UI. */
function numberInput(host, text, key) {
  // PLACEHOLDER: not designed (native label and number input).
  const label = document.createElement("label");
  const input = document.createElement("input");
  input.type = "number";
  input.step = "any";
  input.dataset[key] = "";
  label.append(text, input);
  host.append(label);
  return input;
}
