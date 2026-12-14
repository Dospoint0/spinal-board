/**
 * aspect-guides.js: the aspect-ratio frame over the stage (guides select in
 * the footer, remembered in localStorage).
 *
 * INDEX
 *   createAspectGuides    build this part from the guide-tools context
 *   restoreGuides         select the remembered ratio, then apply it
 *   applyGuides           remember the selected ratio and redraw the frame
 *   updateGuidesOverlay   size the frame to the stage, or hide it
 *   cycleGuides           select the next ratio (G key)
 */

const GUIDES_KEY = "spineViewer.guides";

/** In: ctx (guide-tools context: elements.stageCanvas, guidesSelect, guidesOverlay).
 * Out: { restoreGuides, applyGuides, updateGuidesOverlay, cycleGuides }
 * Why: the frame shows how the wallpaper crops on screens of another shape. */
export function createAspectGuides(ctx) {
  const { stageCanvas, guidesSelect, guidesOverlay } = ctx.elements;

  /** In: none (reads localStorage).
   * Out: no return value; sets the select if the saved value is still offered, then applies.
   * Why: the chosen frame survives reloads; unknown saved values are ignored. */
  function restoreGuides() {
    try {
      const v = localStorage.getItem(GUIDES_KEY);
      if (v && [...guidesSelect.options].some((o) => o.value === v)) guidesSelect.value = v;
    } catch {}
    applyGuides();
  }

  /** In: none (reads the guides select).
   * Out: no return value; saves the value and redraws the frame.
   * Why: every way of changing the ratio (select, G key, test hook) persists it. */
  function applyGuides() {
    try {
      localStorage.setItem(GUIDES_KEY, guidesSelect.value);
    } catch {}
    updateGuidesOverlay();
  }

  /** In: none (reads the select value "w/h" or "off" and the stage size in stage px).
   * Out: no return value; sizes the frame to the largest w:h box that fits, or hides it.
   * Why: the stage changes size with the window and the editor chrome; the frame sits in
   *   #stage-content with the canvas, so it is sized in the canvas's own px (any zoom). */
  function updateGuidesOverlay() {
    const [rw, rh] = (guidesSelect.value || "off").split("/").map(Number);
    if (!rw || !rh) {
      guidesOverlay.classList.add("hidden");
      return;
    }
    const w = stageCanvas.clientWidth || 1;
    const h = stageCanvas.clientHeight || 1;
    const gw = Math.min(w, (h * rw) / rh);
    const gh = (gw * rh) / rw;
    guidesOverlay.style.width = `${gw}px`;
    guidesOverlay.style.height = `${gh}px`;
    guidesOverlay.classList.remove("hidden");
  }

  /** In: none.
   * Out: no return value; selects the next option (wrapping) and applies it.
   * Why: the G shortcut steps through the ratios without opening the select. */
  function cycleGuides() {
    const options = [...guidesSelect.options].map((o) => o.value);
    const idx = options.indexOf(guidesSelect.value);
    guidesSelect.value = options[(idx + 1) % options.length];
    applyGuides();
  }

  return { restoreGuides, applyGuides, updateGuidesOverlay, cycleGuides };
}
