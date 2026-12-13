/**
 * scale-control.js: keep typed and slider scale values in sync.
 * INDEX
 *   createScaleControl   bind both inputs to the active scale and render its mode
 */

/** In: the range, numeric input and pose description elements.
 * Out: render and listen functions for the editor's scale control.
 * Why: manual and perspective sizing share one control but use different limits. */
export function createScaleControl(range, number, description) {
  /** In: scale plus optional upper bound, slider title and pose description.
   * Out: no return value; updates both inputs and the separate pose readout.
   * Why: changing the description must not change the range track's width. */
  function render(scale, { max = 5, title = "Scale the sprite (0.1–5×)", pose = "" } = {}) {
    range.max = number.max = String(max);
    range.title = title;
    range.value = String(scale);
    number.value = Number(range.value).toFixed(2);
    description.hidden = !pose;
    description.textContent = pose;
  }

  /** In: callback applying a valid scale to the selected sprite.
   * Out: no return value; installs range and numeric input listeners.
   * Why: typed values use the same limits and step as pointer or keyboard slider edits. */
  function listen(setScale) {
    range.addEventListener("input", () => setScale(Number(range.value)));
    number.addEventListener("change", () => {
      const value = number.valueAsNumber;
      if (Number.isFinite(value)) {
        // The range's value sanitizer clamps and rounds to the current step.
        range.value = String(value);
        setScale(Number(range.value));
      }
      number.value = Number(range.value).toFixed(2);
    });
    number.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") number.blur();
    });
  }

  return { render, listen };
}
