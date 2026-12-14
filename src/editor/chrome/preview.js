/**
 * preview.js: fullscreen preview (view the wallpaper without the editor UI).
 *
 * INDEX
 *   createPreview   build this part from the chrome context
 *   setPreview      enter or leave preview
 */

/** In: ctx (chrome context: inspector, stageInteraction, picker, sprites, viewZoom,
 *   elements.previewBtn/previewHint/layersPanel/scenesPanel).
 * Out: { setPreview }
 * Why: preview hides the editor chrome and must leave every editing mode first. */
export function createPreview(ctx) {
  const { inspector, stageInteraction, picker, sprites, viewZoom } = ctx;
  const { previewBtn, previewHint, layersPanel, scenesPanel } = ctx.elements;

  /** In: on (truthy = enter preview).
   * Out: no return value; toggles body.preview, the button and the hint.
   * Why: preview is a viewing mode: dragging/removing sprites via the edit
   *   overlays must not be possible in it, so it leaves edit mode on the way in
   *   (which also clears any drag/resize and the overlays) and closes popovers.
   *   Preview ignores the view zoom (shows 100%); leaving it brings the zoom back. */
  function setPreview(on) {
    if (on) {
      inspector.stopBubblePlacement();
      if (stageInteraction.isEditMode()) stageInteraction.setEditMode(false);
    }
    document.body.classList.toggle("preview", !!on);
    previewBtn.textContent = on ? "Exit preview" : "Preview";
    previewBtn.classList.toggle("active", !!on);
    previewHint.classList.toggle("hidden", !on);
    viewZoom.applyView();
    if (on) {
      picker.closePicker();
      layersPanel.classList.add("hidden");
      scenesPanel.classList.add("hidden");
    } else {
      stageInteraction.updateEditOverlays();
    }
    sprites.updateStageEmpty();
  }

  return { setPreview };
}
