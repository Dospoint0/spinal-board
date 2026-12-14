/**
 * picker-cards.js: build the picker's asset cards and folder buttons.
 *
 * INDEX
 *   buildPickerCards   one card per asset, registered in gridCells with its search text
 *   makeFolderButton   a button that shows one folder (tab, chip or breadcrumb)
 */

/** In: { characters, assetFolders (id -> folder node), gridCells (Map to fill),
 *   previews: { thumbnailer, customThumbnailer }, onPick(id) }.
 * Out: DocumentFragment holding every card, in library order.
 * Side effects / errors: adds one record per card to gridCells.
 * Why: cards are built once per library; the view only shows or hides them. */
export function buildPickerCards({ characters, assetFolders, gridCells, previews, onPick }) {
  const cards = document.createDocumentFragment();
  for (const c of characters) {
    const folder = assetFolders.get(c.id);
    const cellPreviews = c.kind === "live2d" ? null
      : ["image", "video", "gif"].includes(c.kind) ? previews.customThumbnailer : previews.thumbnailer;
    const cell = document.createElement("button");
    cell.type = "button";
    cell.className = "picker-cell";
    cell.dataset.id = c.id;
    cell.title = `${c.name} — ${folder.path}`;

    const thumb = document.createElement("div");
    thumb.className = "picker-thumb";
    const placeholder = document.createElement("div");
    placeholder.className = "thumb-placeholder";
    placeholder.textContent = cellPreviews ? "…" : "Live2D";
    placeholder.setAttribute("aria-hidden", "true");
    thumb.appendChild(placeholder);

    const check = document.createElement("span");
    check.className = "picker-check";
    check.textContent = "✓";
    thumb.appendChild(check);

    const name = document.createElement("div");
    name.className = "picker-name";
    name.textContent = c.name;

    const variants = document.createElement("div");
    variants.className = "picker-variants";
    if (c.kind === "image") variants.textContent = "image";
    else if (c.kind === "video") variants.textContent = "video";
    else if (c.kind === "gif") variants.textContent = "gif";
    else if (c.kind === "live2d") variants.textContent = c.live2dVersion === 2 ? "cubism 2" : "live2d";
    else {
      const n = Object.keys(c.variants || {}).length;
      variants.textContent = `${n} variant${n === 1 ? "" : "s"}`;
    }

    const location = document.createElement("div");
    location.className = "picker-location";
    location.textContent = folder.path;
    cell.append(thumb, name, variants, location);

    cell.addEventListener("click", () => onPick(c.id));
    cards.appendChild(cell);

    const text = `${c.id} ${c.name} ${folder.path}`.toLowerCase();
    const searchText = `${text} ${text.replace(/[_-]+/g, " ")}`;
    gridCells.set(c.id, { root: cell, placeholder, folder, previews: cellPreviews, searchText });
  }
  return cards;
}

/** In: folder node, CSS class name, click handler.
 * Out: a new <button> labelled with the folder (full path as its tooltip).
 * Why: tabs, chips and breadcrumbs share one look and one accessible label. */
export function makeFolderButton(folder, className, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = folder.label;
  button.setAttribute("aria-label", folder.label);
  button.title = folder.path;
  button.addEventListener("click", onClick);
  return button;
}
