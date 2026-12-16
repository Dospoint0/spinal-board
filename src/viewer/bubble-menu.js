/**
 * bubble-menu.js: the embedded configurer's "Speech bubble" menu (B-056): shape, theme,
 * lines, order, size, duration, anchor bone and preview for the sprite the host opened
 * the configurer from. Only shown when the host passes onBubble (absent standalone).
 *
 * INDEX
 *   createBubbleMenu   build the native controls; returns { element, show, clear }
 *     show             seed the controls and the preview sprite from the host's bubble
 *     clear            unbind the host and the preview sprite
 *     sync             internal: show the preview sprite's bubble in the controls
 *     populateBones    internal: fill the anchor menu with the preview sprite's bones
 *     readControls     internal: the bubble settings the controls describe (or null)
 *     apply            internal: preview a change and hand it to the host; revert if refused
 *   fillSelect         append [value, label] options to a select
 *
 * NOTES
 *   The host owns the scene write and the on-stage placement (`place`); the preview
 *   sprite carries the seeded `place` only so the preview bubble sits where the stage one does.
 *   Preview shows the bubble on the configurer's own preview (the editor stage is behind the dialog).
 */
import { BUBBLE_SHAPES, BUBBLE_THEMES, BUBBLE_SIZES } from "../runtime/bubble-config.js";

/** Sample line offered when a shape is first picked (moved from the editor inspector). */
const BUBBLE_SAMPLE_TEXT = Object.freeze({
  speech: "Hey there!",
  box: "Welcome back.",
  thought: "Hmm…",
  shout: "WHAT?!",
  whisper: "psst… over here",
  sfx: "BAM!",
});
const SECONDS = [["0", "Auto"], ["2", "2 s"], ["3", "3 s"], ["5", "5 s"], ["8", "8 s"], ["12", "12 s"]];

/** In: { scene } the isolated preview SceneController.
 * Out: { element, show(sprite, { bubble, onBubble }), clear() }.
 * Why: bubble content is edited where the asset is configured; the edit lands on the
 *   opening sprite only through the host's onBubble (B-056, DECISIONS 2026-12-15 Option A). */
export function createBubbleMenu({ scene }) {
  let sprite = null;
  let onBubble = null;
  let seq = 0;

  // PLACEHOLDER: not designed (native labels, selects, textarea and button; wording moved from the inspector).
  const element = document.createElement("div");
  const field = (text, control) => {
    const label = document.createElement("label");
    label.append(`${text} `, control);
    return label;
  };
  const select = (key, title) => {
    const el = document.createElement("select");
    el.dataset[key] = "";
    if (title) el.title = title;
    return el;
  };
  const shape = select("viewerBubbleShape", "Show a speech bubble when this element is clicked");
  fillSelect(shape, [["", "No bubble"], ...BUBBLE_SHAPES]);
  const theme = select("viewerBubbleTheme", "Comic, visual-novel or pixel-art styling");
  fillSelect(theme, BUBBLE_THEMES);
  const lines = document.createElement("textarea");
  lines.dataset.viewerBubbleLines = "";
  Object.assign(lines, { rows: 3, maxLength: 6000, placeholder: "One line per click", title: "Each line is shown on its own click" });
  const order = select("viewerBubbleOrder", "Show lines in turn or at random");
  fillSelect(order, [["cycle", "In turn"], ["random", "Random"]]);
  const size = select("viewerBubbleSize");
  fillSelect(size, BUBBLE_SIZES);
  const seconds = select("viewerBubbleSeconds", "How long the bubble stays up");
  fillSelect(seconds, SECONDS);
  const preview = document.createElement("button");
  preview.type = "button";
  preview.dataset.viewerBubblePreview = "";
  preview.title = "Show the next line now";
  preview.textContent = "▶ Preview";
  const bone = select("viewerBubbleBone", "Spine only: the bubble also follows this bone while the character animates");
  const boneField = field("Moves with", bone);
  const options = document.createElement("div");
  options.append(field("Look", theme), field("Lines", lines), field("Order", order), field("Size", size),
    field("Show for", seconds), preview, boneField);
  element.append(field("On click", shape), options);

  shape.addEventListener("change", () => void apply({ preview: true }));
  for (const el of [theme, order, size, bone]) el.addEventListener("change", () => void apply({ preview: true }));
  seconds.addEventListener("change", () => void apply());
  lines.addEventListener("input", () => void apply());
  lines.addEventListener("blur", sync);
  preview.addEventListener("click", () => { if (sprite?.bubble) scene.showSpriteBubble(sprite); });
  // Bones are known only once the preview skeleton loaded.
  scene.on("animationsChanged", (loaded) => { if (loaded === sprite) populateBones(); });

  /** In: preview sprite, host { bubble (normalised settings or null), onBubble(settings|null) -> Promise<boolean> }.
   * Out: none; the preview sprite carries the host's bubble and the controls show it.
   * Why: every open starts from the opening sprite's own bubble; nothing is kept as a draft. */
  function show(previewSprite, { bubble = null, onBubble: host } = {}) {
    sprite = previewSprite;
    onBubble = host ?? null;
    seq++;
    if (sprite) scene.setSpriteBubble(sprite.id, bubble);
    sync();
  }

  /** In: none. Out: none. Why: closing or switching the preview cannot leave a host bound. */
  function clear() {
    sprite = null;
    onBubble = null;
    seq++;
  }

  /** In: none (reads the preview sprite). Out: none; shows its bubble, or hides the options.
   * Why: the textarea keeps the user's raw text while focused (blank lines are dropped on save). */
  function sync() {
    const b = sprite?.bubble ?? null;
    shape.value = b?.shape ?? "";
    options.hidden = !b;
    if (!b) return;
    populateBones();
    theme.value = b.theme;
    if (document.activeElement !== lines) lines.value = b.lines.join("\n");
    order.value = b.order;
    size.value = b.size;
    seconds.value = SECONDS.some(([v]) => Number(v) === b.seconds) ? String(b.seconds) : "0";
  }

  /** In: none (reads the preview sprite). Out: none; refills the anchor menu ("Element" = no bone)
   *   when the bone list changed and selects the bubble's bone; hidden without bones.
   * Why: a bone the asset no longer has stays visible so it is not silently dropped. */
  function populateBones() {
    const bones = scene.spriteBones(sprite);
    boneField.hidden = !bones.length;
    const key = `${sprite?.id}|${bones.length}`;
    if (bone.dataset.key !== key) {
      bone.dataset.key = key;
      bone.replaceChildren();
      fillSelect(bone, [["", "Element"], ...bones.map((name) => [name, `Bone: ${name}`])]);
    }
    const current = sprite?.bubble?.bone ?? "";
    if (current && !bones.includes(current)) fillSelect(bone, [[current, `Bone: ${current} (missing)`]]);
    bone.value = current;
  }

  /** In: none (reads the controls and the current bubble). Out: bubble settings, or null for "No bubble".
   * Why: a new bubble without text gets the shape's sample line; placement is the host's. */
  function readControls() {
    const current = sprite.bubble;
    if (!shape.value) return null;
    let text = lines.value.split(/\r?\n/);
    if (!current && !text.some((l) => l.trim())) text = [BUBBLE_SAMPLE_TEXT[shape.value] ?? "Hello!"];
    return {
      shape: shape.value, theme: theme.value, lines: text, order: order.value, size: size.value,
      seconds: Number(seconds.value), place: current?.place ?? null, bone: current ? bone.value : "",
    };
  }

  /** In: { preview } (true: show the bubble once after the change).
   * Out: promise; the preview shows the change at once and the host gets it; a refusal
   *   (false or throw) puts the previous bubble back.
   * Why: same contract as onSpineEdits / onColour: the opening sprite decides. */
  async function apply({ preview: show = false } = {}) {
    if (!sprite || !onBubble) return;
    const target = sprite;
    const previous = target.bubble ? structuredClone(target.bubble) : null;
    const next = readControls();
    const mine = ++seq;
    scene.setSpriteBubble(target.id, next);
    sync();
    if (show) scene.showSpriteBubble(target);
    let accepted = false;
    try {
      accepted = await onBubble(next ? structuredClone(target.bubble) : null);
    } catch {
      // A failing host callback counts as a refusal.
    }
    if (accepted || mine !== seq || sprite !== target) return;
    scene.setSpriteBubble(target.id, previous);
    sync();
  }

  return { element, show, clear };
}

/** In: select (HTMLSelectElement), entries ([value, label] pairs).
 * Out: none; appends one option per entry.
 * Why: the bubble menus are filled from the runtime's setting lists. */
function fillSelect(select, entries) {
  for (const [value, label] of entries) {
    const opt = document.createElement("option");
    opt.value = value;
    opt.textContent = label;
    select.appendChild(opt);
  }
}
