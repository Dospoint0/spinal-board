/**
 * bubble-controls.js: the bubble panel's placement controls: "Position on stage"
 * (drag handles on the stage) and "Auto position", for the selected speech-bubble
 * element (B-056). The bubble's content (shape, theme, lines, order, size, duration,
 * anchor bone, preview) is edited in the asset configurer's Speech bubble menu
 * (`src/viewer/bubble-menu.js`); its look and eye/lock in ./bubble-panel-controls.js.
 *
 * INDEX
 *   createBubbleControls    build this part from the inspector context
 *   syncBubbleControls      update the placement controls for a sprite (stop positioning when it no longer applies)
 *   startBubblePlacement    pin the bubble on stage with drag handles
 *   pin                     show the sprite's current bubble with drag handles
 *   stopBubblePlacement     leave bubble positioning
 *   initBubbleControls      connect the placement listeners
 *
 * NOTES
 *   A locked bubble cannot be positioned or reset (buttons disabled; the runtime's
 *   setBubblePlace refuses it too). Positioning ends when the bubble is deselected.
 */

/** In: ctx (inspector context: scene, getActiveSprite, getSelectedBubble, setPreview, elements).
 * Out: { syncBubbleControls, startBubblePlacement, stopBubblePlacement, initBubbleControls }
 * Why: placing the bubble on the stage needs the stage; it owns which sprite's
 *   bubble is being positioned. */
export function createBubbleControls(ctx) {
  const { scene, getActiveSprite, getSelectedBubble, setPreview } = ctx;
  const { bubblePlaceBtn, bubblePlaceReset, bubblePlaceHint } = ctx.elements;

  let bubbleEditSprite = null; // sprite whose bubble is being positioned
  let pinnedBubble = null; // the bubble settings object the pinned bubble shows

  /** In: sprite (the active sprite, or null).
   * Out: no return value; enables the buttons for the selected, unlocked bubble.
   * Why: positioning stops when the sprite loses its bubble, the bubble is deselected or
   *   locked, or another sprite is shown; new settings from the configurer (a new object;
   *   drags only change `place`) re-pin it. */
  function syncBubbleControls(sprite) {
    const b = sprite?.bubble;
    const selected = !!b && getSelectedBubble() === sprite.id;
    if (bubbleEditSprite && (!selected || b.locked || bubbleEditSprite !== sprite.id)) stopBubblePlacement();
    if (bubbleEditSprite && b !== pinnedBubble) pin(sprite);
    if (!selected) return;
    bubblePlaceBtn.disabled = !!b.locked;
    bubblePlaceReset.disabled = !b.place || !!b.locked;
  }

  /** In: none (reads the active sprite).
   * Out: no return value; leaves preview, pins the bubble with drag handles, marks the button.
   * Why: the bubble stays up until "Done" so it can be dragged into place. */
  function startBubblePlacement() {
    const sprite = getActiveSprite();
    if (!sprite?.bubble || sprite.bubble.locked) return;
    if (document.body.classList.contains("preview")) setPreview(false);
    bubbleEditSprite = sprite.id;
    bubblePlaceBtn.textContent = "Done";
    bubblePlaceBtn.setAttribute("aria-pressed", "true");
    bubblePlaceBtn.classList.add("active");
    bubblePlaceHint.classList.remove("hidden");
    pin(sprite);
  }

  /** In: sprite with a bubble. Out: none; shows its current bubble with drag handles.
   * Why: the pinned bubble must show the settings it will be saved with. */
  function pin(sprite) {
    pinnedBubble = sprite.bubble;
    scene.editSpriteBubble(sprite);
  }

  /** In: none.
   * Out: no return value; ends positioning and restores the button, if positioning.
   * Why: called on "Done", Escape, entering preview, deselecting and changing sprite. */
  function stopBubblePlacement() {
    if (!bubbleEditSprite) return;
    bubbleEditSprite = null;
    pinnedBubble = null;
    scene.stopBubbleEdit();
    bubblePlaceBtn.textContent = "Position on stage";
    bubblePlaceBtn.setAttribute("aria-pressed", "false");
    bubblePlaceBtn.classList.remove("active");
    bubblePlaceHint.classList.add("hidden");
  }

  /** In: none (uses ctx.elements).
   * Out: no return value; adds the placement listeners, a scene "bubbleMoved" listener
   *   and an Escape key listener on window.
   * Why: called from wireEvents after onKeyDown is registered, as before. */
  function initBubbleControls() {
    bubblePlaceBtn.addEventListener("click", () => (bubbleEditSprite ? stopBubblePlacement() : startBubblePlacement()));
    bubblePlaceReset.addEventListener("click", () => {
      const sprite = getActiveSprite();
      if (!sprite?.bubble || !scene.setBubblePlace(sprite.id, null)) return;
      // Not on screen (not pinned, not positioning): show where it goes now.
      if (!scene.bubbleBox(sprite.id)) scene.showSpriteBubble(sprite);
    });
    scene.on("bubbleMoved", (sprite) => {
      if (sprite === getActiveSprite()) syncBubbleControls(sprite);
    });
    window.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && bubbleEditSprite) stopBubblePlacement();
    });
  }

  return { syncBubbleControls, startBubblePlacement, stopBubblePlacement, initBubbleControls };
}
