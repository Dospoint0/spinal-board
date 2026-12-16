/**
 * element-rows.js: the element rows of the docked layers list (B-007, owner
 * D3): one row per stage sprite under its layer, with a type icon (B-057)
 * and the name on the left and the visibility, lock and edit buttons on the right.
 *
 * INDEX
 *   layerElements     a layer's sprites in stage draw order, bottom to top, optionally of one category
 *   elementsKey       text that changes whenever the rows' content would
 *   elementRow        build one element row
 *   syncElementRow    set a row's pressed / current state from its sprite
 *   elementName       the name shown for a sprite (internal)
 *
 * NOTES
 *   Spine slots and Live2D parts are not listed here (asset configurer, B-008).
 *   PLACEHOLDER: not designed: button glyphs and all titles / type icon names.
 */

import { spriteCategory } from "../../runtime/group-flags.js";
import { rowButton } from "./row-button.js";
import { iconSpan } from "./icons.js";

/** Type icon (assets/icons/README.md) and accessible name by `sprite.kind`.
 * PLACEHOLDER: not designed: the names. Unknown kinds load as Spine, so they use its icon. */
const KIND_ICONS = {
  spine: ["human", "Spine model"],
  live2d: ["human", "Live2D model"],
  image: ["image", "Image"],
  gif: ["images", "GIF"],
  video: ["video", "Video"],
};

/** In: scene (SceneController), layerId, category (runtime category id, or null for every element).
 * Out: that layer's sprite records (of that category), bottom to top as drawn on the stage.
 * Why: the list follows the stage order (`spriteDrawOrder`); sprites missing
 *   from it (none expected) follow in scene order so no element is lost.
 *   Category panels (B-057) list only their category's elements. */
export function layerElements(scene, layerId, category = null) {
  const order = scene.spriteDrawOrder().filter((id) => id != null);
  const sprites = [...scene.sprites.values()];
  const ordered = order.map((id) => scene.sprites.get(id)).filter(Boolean);
  for (const s of sprites) if (!order.includes(s.id)) ordered.push(s);
  return ordered.filter((s) => s.layer === layerId && (!category || spriteCategory(s) === category));
}

/** In: scene, charactersById (Map id -> library entry), category (or null for all).
 * Out: a string naming the category, every layer and, under each, its listed elements' ids, names and kinds.
 * Why: rows are rebuilt only when this changes; flag and selection changes then
 *   update the rows in place, so focus and an open rename form survive. */
export function elementsKey(scene, charactersById, category = null) {
  return JSON.stringify([
    category,
    ...scene.layers.map((l) => [
      l.id,
      l.name,
      layerElements(scene, l.id, category).map((s) => [s.id, elementName(s, charactersById), s.kind]),
    ]),
  ]);
}

/** In: sprite record, deps { scene, charactersById, openConfigurer(spriteId, trigger),
 *   selectSprite(spriteId) (selects the sprite itself, dropping a selected bubble) }.
 * Out: the row element (`.layer-item.element-item`, `data-sprite-id`, `data-layer-id`).
 * Why: one place builds an element row; buttons read the sprite's current
 *   flags at click time; Edit opens the asset without selecting the sprite. */
export function elementRow(sprite, { scene, charactersById, openConfigurer, selectSprite }) {
  const row = document.createElement("div");
  row.className = "layer-item element-item";
  row.dataset.spriteId = sprite.id;
  row.dataset.layerId = sprite.layer;

  const [icon, label] = KIND_ICONS[sprite.kind] ?? KIND_ICONS.spine;
  const kind = iconSpan(icon, label, "element-kind");

  // PLACEHOLDER: not designed: titles and glyphs below.
  const name = rowButton("element-name", elementName(sprite, charactersById), "Select");
  name.addEventListener("click", () => selectSprite(sprite.id));

  const eye = rowButton("element-eye", "👁", "Hide");
  eye.addEventListener("click", () => {
    const s = scene.sprites.get(sprite.id);
    if (s) scene.setSpriteHidden(s.id, !s.hidden);
  });
  const lock = rowButton("element-lock", "🔒", "Lock");
  lock.addEventListener("click", () => {
    const s = scene.sprites.get(sprite.id);
    if (s) scene.setSpriteLocked(s.id, !s.locked);
  });
  const edit = rowButton("element-edit", "✎", "Edit");
  edit.setAttribute("aria-haspopup", "dialog");
  edit.addEventListener("click", () => openConfigurer(sprite.id, edit));
  for (const b of [eye, lock, edit]) b.setAttribute("aria-label", b.title);

  const actions = document.createElement("span");
  actions.className = "element-actions";
  actions.append(eye, lock, edit);
  row.append(kind, name, actions);
  return row;
}

/** In: row (from elementRow), sprite record, activeId (string or null; null while a bubble is selected).
 * Out: no return value; sets the eye/lock `aria-pressed` and the row's `aria-current`.
 * Why: flags and selection change often; updating in place keeps focus on the clicked button. */
export function syncElementRow(row, sprite, activeId) {
  row.querySelector(".element-eye").setAttribute("aria-pressed", String(!!sprite.hidden));
  row.querySelector(".element-lock").setAttribute("aria-pressed", String(!!sprite.locked));
  if (sprite.id === activeId) row.setAttribute("aria-current", "true");
  else row.removeAttribute("aria-current");
}

/** In: sprite record, charactersById.
 * Out: the library entry's name, or the character id when it has none.
 * Why: same name as the bottom strip's selected-element read-out. */
function elementName(sprite, charactersById) {
  return charactersById.get(sprite.characterId)?.name ?? sprite.characterId;
}
