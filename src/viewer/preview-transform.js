/**
 * preview-transform.js: zoom and rotation of the isolated preview sprite.
 *
 * INDEX
 *   createPreviewTransform   mount the controls for preview-only transforms
 *     applyZoom              relayout with the preview scale
 *     applyRotation          rotate the preview model
 *     reset                  restore the inputs to their untransformed values
 *     enable                 toggle availability of the preview inputs
 *   numberInput              append a labelled placeholder input
 */
// Keep pathological input from producing an unusably small projection.
const MAX_ZOOM_PERCENT = 10_000;

/** In: bar element and isolated preview scene.
 * Out: { reset, enable }.
 * Why: inspection transforms are neither drafts nor edits to the owning scene. */
export function createPreviewTransform({ bar, scene }) {
  const zoom = numberInput(bar, "Zoom (%) ", "viewerZoom");
  zoom.min = "1";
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
    if (!model || !Number.isFinite(percent) || percent < 1 || percent > MAX_ZOOM_PERCENT) return;
    model.layoutConfig.scale = percent / 100;
    scene.relayout();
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

  return { reset, enable };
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
