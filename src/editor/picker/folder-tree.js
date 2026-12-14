/**
 * folder-tree.js: the picker's folder tree, rebuilt from each asset's place in the library.
 *
 * INDEX
 *   folderLabel           turn a folder name into its display label
 *   getPickerFolder       find or create one folder node among its siblings
 *   indexPickerFolders    rebuild the root folders and each asset's folder
 *   sortedPickerFolders   folders of one level, sorted by name
 *   folderWithin          whether a folder is, or sits below, another folder
 */

/** In: folder name from the scanner, e.g. "bd2_spines".
 * Out: display label, e.g. "Bd2 Spines" (the name itself if nothing is left).
 * Why: folder names are file-system names; tabs and paths show them readably. */
export function folderLabel(name) {
  return name.replace(/[_-]+/g, " ").trim().replace(/\b\w/g, (ch) => ch.toUpperCase()) || name;
}

/** In: siblings (name -> node Map), folder name, parent node (null for a root).
 * Out: the existing or newly added node { name, label, parent, children, path }.
 * Why: placement is reconstructed from the scanner. Older bundled manifests may
 *   only carry `tab`/`subtab` (or neither); those stay usable too. */
export function getPickerFolder(siblings, name, parent = null) {
  if (!siblings.has(name)) {
    const label = folderLabel(name);
    siblings.set(name, {
      name, label, parent, children: new Map(),
      path: parent ? `${parent.path} / ${label}` : label,
    });
  }
  return siblings.get(name);
}

/** In: characters (library list), pickerRoots and assetFolders Maps to refill.
 * Out: no return value; both Maps describe the new tree.
 * Side effects / errors: clears and refills the two Maps in place.
 * Why: the picker keeps one tree per library; callers hold on to the same Maps. */
export function indexPickerFolders(characters, pickerRoots, assetFolders) {
  pickerRoots.clear();
  assetFolders.clear();
  for (const c of characters) {
    let folder = getPickerFolder(pickerRoots, c.tab || "library");
    const path = c.folderPath ?? (c.subtab ? [c.subtab] : []);
    for (const name of path) folder = getPickerFolder(folder.children, name, folder);
    assetFolders.set(c.id, folder);
  }
}

/** In: folders (name -> node Map of one level).
 * Out: the nodes sorted by name.
 * Why: tabs and chips always appear in the same order. */
export function sortedPickerFolders(folders) {
  return [...folders.values()].sort((a, b) => a.name.localeCompare(b.name));
}

/** In: folder and ancestor nodes.
 * Out: true when `folder` is `ancestor` or nested anywhere below it.
 * Why: a folder shows every asset nested below it, not only its own. */
export function folderWithin(folder, ancestor) {
  for (let f = folder; f; f = f.parent) if (f === ancestor) return true;
  return false;
}
