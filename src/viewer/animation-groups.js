/** animation-groups.js: derive animation groups and search matches from the model's IDs.
 *
 * INDEX
 *   animationRows   filter, group and order display rows
 *   groupPath       derive folder and optional name groups
 *   matchTerms      find every search term in the searchable fields
 *   positions       prefer contiguous hits, then ordered letters
 *   addRow          count matching descendants along a path
 *   flatten         emit open branches in display order
 *   highlighted     mark matched runs without parsing asset text as markup
 */
const natural = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** In: model IDs, browser preferences, query, collapsed group IDs.
 * Out: ordered rows, matching animation count and all matching group IDs.
 * Why: hidden descendants must count even when navigation skips them. */
export function animationRows(names, state, query, collapsed) {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const root = { children: new Map(), count: 0 };
  const groups = new Set();
  const members = state.collections.get(state.collection);
  for (const name of names) {
    if (members && !members.has(name)) continue;
    const path = groupPath(name, state.mode);
    const alias = state.aliases.get(name);
    const leaf = state.mode === "flat" ? name : name.split(/[\\/]/).pop() || name;
    const label = alias ? `${alias} (${leaf})` : leaf;
    const hits = matchTerms(terms, [label, ...path, name]);
    if (hits) addRow(root, groups, path, { name, label, hits: hits[0] }, hits);
  }
  return { rows: flatten(root, state.sort, collapsed), count: root.count, groups };
}

/** In: original ID and grouping mode. Out: parent labels in path order.
 * Why: grouping is display-only, so playback never sees a shortened name. */
function groupPath(name, mode) {
  if (mode === "flat") return [];
  const parts = name.split(/[\\/]/);
  const leaf = parts.pop();
  const prefix = mode === "prefix" ? leaf.match(/^([^_.\s-]+)[_.\s-]/)?.[1]
    : mode === "families" ? leaf.match(/^(.+?)[_.\s-]*\d+$/)?.[1] : null;
  if (prefix) parts.push(prefix);
  return parts.filter(Boolean);
}

/** In: lowercase terms and display strings. Out: highlighted character sets or null.
 * Why: independently matching each term allows arbitrary order across parents and aliases. */
function matchTerms(terms, fields) {
  const hits = fields.map(() => new Set());
  for (const term of terms) {
    let found = false;
    for (const [index, field] of fields.entries()) {
      const match = positions(field.toLowerCase(), term);
      if (!match) continue;
      found = true;
      for (const position of match) hits[index].add(position);
    }
    if (!found) return null;
  }
  return hits;
}

/** In: lowercase text and one term. Out: offsets in text or null.
 * Why: abbreviations such as atkl should find attack_left. */
function positions(text, term) {
  const start = text.indexOf(term);
  const indices = [];
  let cursor = 0;
  for (let i = 0; i < term.length; i++) {
    const index = start >= 0 ? start + i : text.indexOf(term[i], cursor);
    if (index < 0) return null;
    indices.push(index);
    cursor = index + 1;
  }
  return indices;
}

/** In: tree, group IDs, folder labels, matched option and field hits. Out: none.
 * Why: the same folder name may appear under unrelated paths.
 * Side effects / errors: inserts the option and updates ancestor counts. */
function addRow(root, groups, path, option, hits) {
  let parent = root;
  parent.count++;
  for (const [depth, label] of path.entries()) {
    const id = JSON.stringify(path.slice(0, depth + 1));
    groups.add(id);
    if (!parent.children.has(id)) {
      parent.children.set(id, { id, depth, label, hits: hits[depth + 1], count: 0, children: new Map() });
    }
    parent = parent.children.get(id);
    parent.count++;
  }
  parent.children.set("option:" + option.name, { ...option, depth: path.length });
}

/** In: group, natural sort flag and closed IDs. Out: visible rows.
 * Why: the keyboard sequence must match the displayed order. */
function flatten(parent, sort, collapsed) {
  const children = [...parent.children.values()];
  if (sort) children.sort((a, b) => natural.compare(a.label, b.label));
  return children.flatMap(row => row.children && !collapsed.has(row.id)
    ? [row, ...flatten(row, sort, collapsed)] : [row]);
}

/** In: display row. Out: text and mark nodes in a fragment.
 * Why: highlights must preserve the original text including punctuation. */
export function highlighted({ label, hits }) {
  const fragment = document.createDocumentFragment();
  let start = 0;
  while (start < label.length) {
    const hit = hits.has(start);
    let end = start + 1;
    while (end < label.length && hits.has(end) === hit) end++;
    const node = hit ? document.createElement("mark") : document.createTextNode("");
    node.textContent = label.slice(start, end);
    fragment.append(node);
    start = end;
  }
  return fragment;
}
