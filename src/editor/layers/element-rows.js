/**
 * element-rows.js: the element rows of the docked layers list (B-007, owner
 * D3): one row per stage sprite under its layer, with a type mark and the
 * name on the left and the visibility, lock and edit buttons on the right.
 *
 * INDEX
 *   layerElements     a layer's sprites in stage draw order, bottom to top
 *   elementsKey       text that changes whenever the rows' content would
 *   elementRow        build one element row
 *   syncElementRow    set a row's pressed / current state from its sprite
 *   elementName       the name shown for a sprite (internal)
 *
 * NOTES
 *   Spine slots and Live2D parts are not listed here (asset configurer, B-008).
 *   PLACEHOLDER: not designed: type marks, button glyphs and all titles.
 */

import { rowButton } from "./row-button.js";

/** PLACEHOLDER: not designed: short type marks by `sprite.kind`. */
const KIND_MARKS = { spine: "Spine", live2d: "L2D", image: "Img", gif: "GIF", video: "Vid" };

/** In: scene (SceneController), layerId.
 * Out: that layer's sprite records, bottom to top as drawn on the stage.
 * Why: the list follows the stage order (`spriteDrawOrder`); sprites missing
 *   from it (none expected) follow in scene order so no element is lost. */
export function layerElements(scene, layerId) {
  const order = scene.spriteDrawOrder().filter((id) => id != null);
  const sprites = [...scene.sprites.values()];
  const ordered = order.map((id) => scene.sprites.get(id)).filter(Boolean);
  for (const s of sprites) if (!order.includes(s.id)) ordered.push(s);
  return ordered.filter((s) => s.layer === layerId);
}

/** In: scene, charactersById (Map id -> library entry).
 * Out: a string naming every layer and, under each, its elements' ids, names and kinds.
 * Why: rows are rebuilt only when this changes; flag and selection changes then
 *   update the rows in place, so focus and an open rename form survive. */
export function elementsKey(scene, charactersById) {
  return JSON.stringify(
    scene.layers.map((l) => [
      l.id,
      l.name,
      layerElements(scene, l.id).map((s) => [s.id, elementName(s, charactersById), s.kind]),
    ])
  );
}

/** In: sprite record, deps { scene, charactersById, openConfigurer(spriteId, trigger) }.
 * Out: the row element (`.layer-item.element-item`, `data-sprite-id`, `data-layer-id`).
 * Why: one place builds an element row; buttons read the sprite's current
 *   flags at click time; Edit opens the asset without selecting the sprite. */
export function elementRow(sprite, { scene, charactersById, openConfigurer }) {
  const row = document.createElement("div");
  row.className = "layer-item element-item";
  row.dataset.spriteId = sprite.id;
  row.dataset.layerId = sprite.layer;

  const kind = document.createElement("span");
  kind.className = "element-kind";
  kind.textContent = KIND_MARKS[sprite.kind] ?? sprite.kind; // PLACEHOLDER: not designed

  // PLACEHOLDER: not designed: titles and glyphs below.
  const name = rowButton("element-name", elementName(sprite, charactersById), "Select");
  name.addEventListener("click", () => scene.activateSprite(sprite.id));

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

/** In: row (from elementRow), sprite record, activeId (string or null).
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
