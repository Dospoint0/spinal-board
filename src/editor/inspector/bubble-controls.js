/**
 * bubble-controls.js: the inspector's speech-bubble section: shape, theme,
 * lines, order, size, duration, anchor bone, preview and on-stage positioning.
 *
 * INDEX
 *   createBubbleControls    build this part from the inspector context
 *   fillSelect              append [value, label] options to a select
 *   populateBubbleBones     fill the anchor menu with the sprite's bones
 *   syncBubbleControls      show a sprite's bubble settings
 *   applyBubbleControls     store the controls as the active sprite's bubble
 *   startBubblePlacement    pin the bubble on stage with drag handles
 *   stopBubblePlacement     leave bubble positioning
 *   initBubbleControls      fill the menus and connect the bubble listeners
 */
import { BUBBLE_SHAPES, BUBBLE_THEMES, BUBBLE_SIZES } from "../../runtime/bubble-config.js";

/** Sample line offered in the editor when a shape is first picked. */
const BUBBLE_SAMPLE_TEXT = Object.freeze({
  speech: "Hey there!",
  box: "Welcome back.",
  thought: "Hmm…",
  shout: "WHAT?!",
  whisper: "psst… over here",
  sfx: "BAM!",
});

/** In: ctx (inspector context: scene, getActiveSprite, setPreview, elements).
 * Out: { fillSelect, populateBubbleBones, syncBubbleControls, applyBubbleControls,
 *   startBubblePlacement, stopBubblePlacement, initBubbleControls }
 * Why: the bubble shown when an element is clicked is one inspector section; it
 *   owns which sprite's bubble is being positioned. */
export function createBubbleControls(ctx) {
  const { scene, getActiveSprite, setPreview } = ctx;
  const {
    bubbleShape, bubbleOptions, bubbleTheme, bubbleLines, bubbleOrder, bubbleSize, bubbleSeconds,
    bubblePreview, bubblePlaceBtn, bubblePlaceReset, bubbleBoneField, bubbleBone, bubblePlaceHint,
  } = ctx.elements;

  let bubbleEditSprite = null; // sprite whose bubble is being positioned

  /** In: select (HTMLSelectElement), entries ([value, label] pairs).
   * Out: no return value; appends one option per entry.
   * Why: the bubble menus are filled from the runtime's setting lists. */
  function fillSelect(select, entries) {
    for (const [value, label] of entries) {
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = label;
      select.appendChild(opt);
    }
  }

  /** In: sprite (the active Spine sprite, or null).
   * Out: no return value; refills the anchor menu ("Element" = no bone) when the
   *   bone list changed, and selects the sprite's bone.
   * Why: bones are known only once the skeleton loaded; a missing bone stays visible. */
  function populateBubbleBones(sprite) {
    const bones = scene.spriteBones(sprite);
    bubbleBoneField.classList.toggle("hidden", !bones.length);
    const key = `${sprite?.id}|${bones.length}`;
    if (bubbleBone.dataset.key !== key) {
      bubbleBone.dataset.key = key;
      bubbleBone.replaceChildren();
      fillSelect(bubbleBone, [["", "Element"], ...bones.map((name) => [name, `Bone: ${name}`])]);
    }
    const bone = sprite?.bubble?.bone ?? "";
    if (bone && !bones.includes(bone)) fillSelect(bubbleBone, [[bone, `Bone: ${bone} (missing)`]]);
    bubbleBone.value = bone;
  }

  /** In: sprite (or null).
   * Out: no return value; shows the sprite's bubble settings, or hides the options.
   * Why: positioning stops when the sprite loses its bubble or another sprite is shown. */
  function syncBubbleControls(sprite) {
    const b = sprite?.bubble;
    if (bubbleEditSprite && (!b || bubbleEditSprite !== sprite?.id)) stopBubblePlacement();
    bubbleShape.value = b?.shape ?? "";
    bubbleOptions.classList.toggle("hidden", !b);
    if (!b) return;
    populateBubbleBones(sprite);
    bubblePlaceReset.disabled = !b.place;
    bubbleTheme.value = b.theme;
    if (document.activeElement !== bubbleLines) bubbleLines.value = b.lines.join("\n");
    bubbleOrder.value = b.order;
    bubbleSize.value = b.size;
    bubbleSeconds.value = [...bubbleSeconds.options].some((o) => Number(o.value) === b.seconds) ? String(b.seconds) : "0";
  }

  /** In: { preview } (true: show the bubble once after the change).
   * Out: no return value; stores the controls as the active sprite's bubble (or clears it).
   * Why: a new bubble without text gets the shape's sample line; while positioning,
   *   the pinned bubble reflects every change. */
  function applyBubbleControls({ preview = false } = {}) {
    const sprite = getActiveSprite();
    if (!sprite) return;
    const shape = bubbleShape.value;
    if (!shape) {
      scene.setSpriteBubble(sprite.id, null);
      syncBubbleControls(sprite);
      return;
    }
    let lines = bubbleLines.value.split(/\r?\n/);
    if (!sprite.bubble && !lines.some((l) => l.trim())) lines = [BUBBLE_SAMPLE_TEXT[shape] ?? "Hello!"];
    scene.setSpriteBubble(sprite.id, {
      shape,
      theme: bubbleTheme.value,
      lines,
      order: bubbleOrder.value,
      size: bubbleSize.value,
      seconds: Number(bubbleSeconds.value),
      place: sprite.bubble?.place ?? null,
      bone: sprite.bubble ? bubbleBone.value : "",
    });
    syncBubbleControls(sprite);
    // While positioning, the pinned bubble reflects every change.
    if (bubbleEditSprite === sprite.id) scene.editSpriteBubble(sprite, BUBBLE_SAMPLE_TEXT[shape]);
    else if (preview) scene.showSpriteBubble(sprite);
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
    scene.editSpriteBubble(sprite, BUBBLE_SAMPLE_TEXT[sprite.bubble.shape]);
  }

  /** In: none.
   * Out: no return value; ends positioning and restores the button, if positioning.
   * Why: called on "Done", Escape, entering preview and changing sprite. */
  function stopBubblePlacement() {
    if (!bubbleEditSprite) return;
    bubbleEditSprite = null;
    scene.stopBubbleEdit();
    bubblePlaceBtn.textContent = "Position on stage";
    bubblePlaceBtn.setAttribute("aria-pressed", "false");
    bubblePlaceBtn.classList.remove("active");
    bubblePlaceHint.classList.add("hidden");
  }

  /** In: none (uses ctx.elements).
   * Out: no return value; fills the shape/theme/size menus and adds the bubble listeners,
   *   a scene "bubbleMoved" listener and an Escape key listener on window.
   * Why: called from wireEvents after onKeyDown is registered, as before. */
  function initBubbleControls() {
    fillSelect(bubbleShape, BUBBLE_SHAPES);
    fillSelect(bubbleTheme, BUBBLE_THEMES);
    fillSelect(bubbleSize, BUBBLE_SIZES);
    bubbleTheme.value = "comic";
    bubbleSize.value = "m";
    bubbleShape.addEventListener("change", () => applyBubbleControls({ preview: true }));
    for (const el of [bubbleTheme, bubbleOrder, bubbleSize]) el.addEventListener("change", () => applyBubbleControls({ preview: true }));
    bubbleSeconds.addEventListener("change", () => applyBubbleControls());
    bubbleLines.addEventListener("input", () => applyBubbleControls());
    bubbleLines.addEventListener("blur", () => syncBubbleControls(getActiveSprite()));
    bubblePreview.addEventListener("click", () => {
      const sprite = getActiveSprite();
      if (!sprite?.bubble) return;
      stopBubblePlacement();
      scene.showSpriteBubble(sprite);
    });
    bubbleBone.addEventListener("change", () => applyBubbleControls({ preview: true }));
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

  return {
    fillSelect,
    populateBubbleBones,
    syncBubbleControls,
    applyBubbleControls,
    startBubblePlacement,
    stopBubblePlacement,
    initBubbleControls,
  };
}
