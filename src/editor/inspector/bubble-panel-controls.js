/**
 * bubble-panel-controls.js: the bubble panel's own controls for the selected
 * speech-bubble element (B-056): eye (Visible), lock (Locked), size, fill colour
 * (with Theme colour back to the theme fill) and opacity. Placement (Position on
 * stage / Auto position) is ./bubble-controls.js.
 *
 * INDEX
 *   createBubblePanelControls   build this part from the inspector context
 *   selectedBubbleSprite        internal: the selected bubble's sprite, or null
 *   syncBubblePanel             show the selected bubble's flags and look
 *   showScale                   internal: show a scale on the slider and the number
 *   applyLook                   internal: send one look change to the runtime
 *   wireBubblePanelControls     connect the panel's listeners
 *
 * NOTES
 *   Every edit goes through the runtime (`setSpriteBubbleLook`, `setBubbleHidden`,
 *   `setBubbleLocked`), which persists and emits bubbleElementsChanged; main.js then
 *   calls syncBubblePanel. With the theme fill (colour null) the colour input shows
 *   white and Theme colour is disabled. PLACEHOLDER: not designed: labels (editor.html).
 */
import { BUBBLE_SCALE_RANGE } from "../../runtime/bubble-config.js";

/** In: ctx (inspector context: scene, getSelectedBubble(), elements).
 * Out: { syncBubblePanel, wireBubblePanelControls }
 * Why: the bubble panel edits one bubble element; it reads the selection at call time. */
export function createBubblePanelControls(ctx) {
  const { scene, getSelectedBubble } = ctx;
  const {
    bubbleVisible, bubbleLocked, bubbleScaleRange, bubbleScaleNumber,
    bubbleColour, bubbleColourReset, bubbleOpacityRange, bubbleOpacityValue,
  } = ctx.elements;

  /** In: none. Out: the sprite whose bubble is selected (with a bubble), or null.
   * Why: every control acts on that sprite's bubble. */
  function selectedBubbleSprite() {
    const id = getSelectedBubble();
    const sprite = id === null ? null : scene.sprites.get(id);
    return sprite?.bubble ? sprite : null;
  }

  /** In: scale (number). Out: none; sets both size inputs (the number keeps focus edits).
   * Why: the slider and the number always show the same size. */
  function showScale(scale) {
    bubbleScaleRange.value = String(scale);
    if (document.activeElement !== bubbleScaleNumber) bubbleScaleNumber.value = scale.toFixed(2);
  }

  /** In: none (reads the selected bubble). Out: none; the controls show its flags and look.
   * Why: called on bubble selection, bubble element changes and inspector refreshes. */
  function syncBubblePanel() {
    const bubble = selectedBubbleSprite()?.bubble;
    if (!bubble) return;
    bubbleVisible.checked = !bubble.hidden;
    bubbleLocked.checked = !!bubble.locked;
    showScale(bubble.scale ?? 1);
    bubbleColour.value = bubble.colour ?? "#ffffff";
    bubbleColourReset.disabled = !bubble.colour;
    const pct = Math.round((bubble.opacity ?? 1) * 100);
    bubbleOpacityRange.value = String(pct);
    bubbleOpacityValue.textContent = `${pct}%`;
  }

  /** In: look ({ colour? , opacity?, scale? }). Out: none.
   * Why: one path to the runtime; a refused value (invalid) shows the saved look again. */
  function applyLook(look) {
    const sprite = selectedBubbleSprite();
    if (!sprite) return;
    if (!scene.setSpriteBubbleLook(sprite.id, look)) syncBubblePanel();
  }

  /** In: none (uses ctx.elements). Out: none; adds the panel's input listeners.
   * Why: called from the inspector's wireControls. */
  function wireBubblePanelControls() {
    for (const input of [bubbleScaleRange, bubbleScaleNumber]) {
      input.min = String(BUBBLE_SCALE_RANGE.min);
      input.max = String(BUBBLE_SCALE_RANGE.max);
    }
    bubbleVisible.addEventListener("change", () => {
      const sprite = selectedBubbleSprite();
      if (sprite) scene.setBubbleHidden(sprite.id, !bubbleVisible.checked);
    });
    bubbleLocked.addEventListener("change", () => {
      const sprite = selectedBubbleSprite();
      if (sprite) scene.setBubbleLocked(sprite.id, bubbleLocked.checked);
    });
    bubbleScaleRange.addEventListener("input", () => applyLook({ scale: Number(bubbleScaleRange.value) }));
    bubbleScaleNumber.addEventListener("change", () => {
      const value = Number(bubbleScaleNumber.value);
      if (bubbleScaleNumber.value !== "" && Number.isFinite(value) && value > 0) applyLook({ scale: value });
      bubbleScaleNumber.value = (selectedBubbleSprite()?.bubble.scale ?? 1).toFixed(2);
    });
    bubbleColour.addEventListener("input", () => applyLook({ colour: bubbleColour.value }));
    bubbleColourReset.addEventListener("click", () => applyLook({ colour: null }));
    bubbleOpacityRange.addEventListener("input", () => {
      bubbleOpacityValue.textContent = `${bubbleOpacityRange.value}%`;
      applyLook({ opacity: Number(bubbleOpacityRange.value) / 100 });
    });
  }

  return { syncBubblePanel, wireBubblePanelControls };
}
