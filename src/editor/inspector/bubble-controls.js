/**
 * bubble-controls.js: the inspector's speech-bubble placement: "Position on stage"
 * (drag handles on the stage) and "Auto position". The bubble's content (shape,
 * theme, lines, order, size, duration, anchor bone, preview) is edited in the asset
 * configurer's Speech bubble menu (B-056, `src/viewer/bubble-menu.js`).
 *
 * INDEX
 *   createBubbleControls    build this part from the inspector context
 *   syncBubbleControls      show the placement controls for a sprite with a bubble
 *   startBubblePlacement    pin the bubble on stage with drag handles
 *   pin                     show the sprite's current bubble with drag handles
 *   stopBubblePlacement     leave bubble positioning
 *   initBubbleControls      connect the placement listeners
 *
 * NOTES
 *   Placement stays on the editor side until bubble elements get stage selection (B-056).
 */

/** In: ctx (inspector context: scene, getActiveSprite, setPreview, elements).
 * Out: { syncBubbleControls, startBubblePlacement, stopBubblePlacement, initBubbleControls }
 * Why: placing the bubble on the stage needs the stage; it owns which sprite's
 *   bubble is being positioned. */
export function createBubbleControls(ctx) {
  const { scene, getActiveSprite, setPreview } = ctx;
  const { bubbleSection, bubblePlaceBtn, bubblePlaceReset, bubblePlaceHint } = ctx.elements;

  let bubbleEditSprite = null; // sprite whose bubble is being positioned
  let pinnedBubble = null; // the bubble settings object the pinned bubble shows

  /** In: sprite (or null).
   * Out: no return value; shows the placement section only for a sprite with a bubble.
   * Why: positioning stops when the sprite loses its bubble or another sprite is shown;
   *   new settings from the configurer (a new object; drags only change `place`) re-pin it. */
  function syncBubbleControls(sprite) {
    const b = sprite?.bubble;
    if (bubbleEditSprite && (!b || bubbleEditSprite !== sprite?.id)) stopBubblePlacement();
    if (bubbleEditSprite && b !== pinnedBubble) pin(sprite);
    bubbleSection.hidden = !b;
    if (b) bubblePlaceReset.disabled = !b.place;
  }

  /** In: none (reads the active sprite).
   * Out: no return value; leaves preview, pins the bubble with drag handles, marks the button.
   * Why: the bubble stays up until "Done" so it can be dragged into place. */
  function startBubblePlacement() {
    const sprite = getActiveSprite();
    if (!sprite?.bubble) return;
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
   * Why: called on "Done", Escape, entering preview and changing sprite. */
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
      if (!sprite?.bubble) return;
      sprite.bubble.place = null;
      scene.persistStage();
      syncBubbleControls(sprite);
      if (bubbleEditSprite !== sprite.id) scene.showSpriteBubble(sprite);
    });
    scene.on("bubbleMoved", (sprite) => {
      if (sprite === getActiveSprite()) bubblePlaceReset.disabled = !sprite.bubble?.place;
    });
    window.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && bubbleEditSprite) stopBubblePlacement();
    });
  }

  return { syncBubbleControls, startBubblePlacement, stopBubblePlacement, initBubbleControls };
}
