/**
 * bubble-rows.js: the speech-bubble element rows of the docked layers list
 * (B-056): one row per bubble element (a sprite's bubble with lines), in its
 * sprite's layer, shown on the Overlays and All panels; type icon and name on the
 * left, eye, lock and edit on the right like the sprite element rows.
 *
 * INDEX
 *   BUBBLE_CATEGORY     the layers panel category that lists bubbles ("overlays")
 *   layerBubbles        a layer's bubble elements by sprite id, if the panel lists bubbles
 *   bubblesKey          text that changes whenever the bubble rows' content would
 *   bubbleRow           build one bubble row
 *   syncBubbleRow       set a row's pressed / current / shown state from its element
 *
 * NOTES
 *   Rows are `.layer-item.element-item.bubble-item` with `data-bubble-id` (the
 *   sprite id) and `data-layer-id`; they have no `data-sprite-id`, so sprite-row
 *   selectors never match them. On All a bubble row follows its sprite's row.
 *   PLACEHOLDER: not designed: the row name ("Speech bubble"), titles and glyphs.
 */
import { rowButton } from "./row-button.js";
import { iconSpan } from "./icons.js";

/** Bubbles belong to the Overlays category (owner B-056: "row in Overlays (and All)"). */
export const BUBBLE_CATEGORY = "overlays";

/** In: scene (SceneController), layerId, category (runtime category id, or null for All).
 * Out: Map sprite id -> bubble element (`scene.bubbleElements()` entry) of that layer;
 *   empty on panels that do not list bubbles.
 * Why: the list asks per layer; the element list itself is the runtime's. */
export function layerBubbles(scene, layerId, category = null) {
  if (category && category !== BUBBLE_CATEGORY) return new Map();
  return new Map(scene.bubbleElements().filter((e) => e.layer === layerId).map((e) => [e.spriteId, e]));
}

/** In: scene, category (or null).
 * Out: a string naming every listed bubble element's sprite id and layer.
 * Why: adding or removing a bubble element (or moving its sprite) redraws the rows;
 *   flag changes only refresh them in place. */
export function bubblesKey(scene, category = null) {
  if (category && category !== BUBBLE_CATEGORY) return "";
  return JSON.stringify(scene.bubbleElements().map((e) => [e.spriteId, e.layer]));
}

/** In: element (bubble element), deps { scene, selectBubble(spriteId), openConfigurer(spriteId, trigger) }.
 * Out: the row element.
 * Why: one place builds a bubble row; buttons read the bubble's current flags at
 *   click time; Edit opens the sprite's configurer (its Speech bubble menu holds the
 *   content) without selecting anything. */
export function bubbleRow(element, { scene, selectBubble, openConfigurer }) {
  const id = element.spriteId;
  const row = document.createElement("div");
  row.className = "layer-item element-item bubble-item";
  row.dataset.bubbleId = id;
  row.dataset.layerId = element.layer;

  // PLACEHOLDER: not designed: icon name, row name, titles and glyphs below.
  const kind = iconSpan("message", "Speech bubble", "element-kind");
  const name = rowButton("element-name", "Speech bubble", "Select");
  name.addEventListener("click", () => selectBubble(id));
  const eye = rowButton("element-eye", "👁", "Hide");
  eye.addEventListener("click", () => {
    const bubble = scene.sprites.get(id)?.bubble;
    if (bubble) scene.setBubbleHidden(id, !bubble.hidden);
  });
  const lock = rowButton("element-lock", "🔒", "Lock");
  lock.addEventListener("click", () => {
    const bubble = scene.sprites.get(id)?.bubble;
    if (bubble) scene.setBubbleLocked(id, !bubble.locked);
  });
  const edit = rowButton("element-edit", "✎", "Edit");
  edit.setAttribute("aria-haspopup", "dialog");
  edit.addEventListener("click", () => openConfigurer(id, edit));
  for (const b of [eye, lock, edit]) b.setAttribute("aria-label", b.title);

  const actions = document.createElement("span");
  actions.className = "element-actions";
  actions.append(eye, lock, edit);
  row.append(kind, name, actions);
  return row;
}

/** In: row (from bubbleRow), element (bubble element), selectedId (selected bubble's sprite id or null).
 * Out: no return value; sets eye/lock `aria-pressed`, `aria-current`, and `data-shown`
 *   ("false" while the bubble cannot show, e.g. its sprite is hidden).
 * Why: flags and selection change often; updating in place keeps focus on the clicked button. */
export function syncBubbleRow(row, element, selectedId) {
  row.querySelector(".element-eye").setAttribute("aria-pressed", String(element.hidden));
  row.querySelector(".element-lock").setAttribute("aria-pressed", String(element.locked));
  row.dataset.shown = String(element.visible);
  if (element.spriteId === selectedId) row.setAttribute("aria-current", "true");
  else row.removeAttribute("aria-current");
}
