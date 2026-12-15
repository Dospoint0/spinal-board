/**
 * scale-control.js: keep typed and slider scale values in sync.
 * INDEX
 *   SLIDER_MAX           internal: highest value the slider shows (typed values may go beyond it)
 *   createScaleControl   bind both inputs to the active scale and render its mode
 *   render, sanitize, listen   (inside createScaleControl) show a scale, clean a typed one, wire inputs
 */

/** The slider's top end in manual mode (B-044: 10×); the numeric field has no upper limit. */
const SLIDER_MAX = 10;

/** In: the range, numeric input and pose description elements.
 * Out: render and listen functions for the editor's scale control.
 * Why: manual and perspective sizing share one control but use different limits. */
export function createScaleControl(range, number, description) {
  // The hard upper limit of the current mode (Infinity = none) and the shown scale,
  // which the field restores after a blank entry (the slider stops at its max).
  let limit = Infinity;
  let current = 1;

  /** In: scale plus optional hard limit `max` (default: none), slider title and pose description.
   * Out: no return value; updates both inputs and the separate pose readout.
   * Why: the slider stops at min(SLIDER_MAX, max), the field only at `max` (B-044);
   *   changing the description must not change the range track's width. */
  function render(scale, { max = Infinity, title = "Scale the sprite (0.1–10×)", pose = "" } = {}) {
    limit = max;
    current = scale;
    range.max = String(Math.min(SLIDER_MAX, max));
    if (Number.isFinite(max)) number.max = String(max);
    else number.removeAttribute("max");
    range.title = title;
    range.value = String(scale); // the range clamps to its max; the field shows the real value
    number.value = Number(scale).toFixed(2);
    description.hidden = !pose;
    description.textContent = pose;
  }

  /** In: a typed number.
   * Out: the number rounded to the 0.01 step and kept between the field's min and the mode's limit.
   * Why: typed values follow the slider's step and minimum, but not its maximum (B-044). */
  function sanitize(value) {
    const min = Number(number.min) || 0;
    return Math.min(limit, Math.max(min, Math.round(value * 100) / 100));
  }

  /** In: callback applying a valid scale to the selected sprite.
   * Out: no return value; installs range and numeric input listeners.
   * Why: typed values use the same minimum and step as pointer or keyboard slider edits. */
  function listen(setScale) {
    range.addEventListener("input", () => setScale(Number(range.value)));
    number.addEventListener("change", () => {
      const value = number.valueAsNumber;
      if (Number.isFinite(value)) {
        current = sanitize(value);
        range.value = String(current);
        setScale(current);
      }
      number.value = Number(current).toFixed(2);
    });
    number.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") number.blur();
    });
  }

  return { render, listen };
}
