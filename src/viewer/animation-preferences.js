/** animation-preferences.js: tab browsing state and device-local animation organization. */

/** In: asset and variant key, mount draft. Out: validated browser state.
 * Why: unavailable or stale session storage should leave the model usable. */
export function readPreferences(key, draft) {
  let stored;
  try { stored = JSON.parse(sessionStorage.getItem(key)); } catch { /* Storage disabled. */ }
  const personal = draft.animationOrganization ??= readOrganization(key);
  const { aliases, collections } = personal;
  return {
    mode: ["paths", "prefix", "families", "flat"].includes(stored?.mode) ? stored.mode : "paths",
    sort: stored?.sort === true,
    history: strings(stored?.history),
    aliases,
    collections,
    query: draft.animationQuery ?? "",
    collection: collections.has(draft.animationCollection) ? draft.animationCollection : "",
    collapsed: new Set(strings(stored?.collapsed)),
    scroll: Number.isFinite(stored?.scroll) ? stored.scroll : null,
  };
}

/** In: persisted value. Out: string entries only.
 * Why: partial records should use defaults for missing lists. */
function strings(value) {
  return Array.isArray(value) ? value.filter(item => typeof item === "string") : [];
}

/** In: storage key and browser state. Out: none.
 * Why: filters are temporary, while organization should survive reopening an asset.
 * Side effects / errors: writes session storage when available. */
export function savePreferences(key, state) {
  const { mode, sort, history, collapsed, scroll } = state;
  try {
    sessionStorage.setItem(key, JSON.stringify({ mode, sort, history, collapsed: [...collapsed], scroll }));
  } catch { /* In-memory controls remain available. */ }
}

/** In: asset and variant storage key. Out: display aliases and collection membership.
 * Why: only string identifiers are valid, even if browser data was edited or damaged.
 * Side effects: reads local storage when enabled. */
function readOrganization(key) {
  const aliases = new Map();
  const collections = new Map();
  let record;
  try { record = JSON.parse(localStorage.getItem(key)); } catch { /* Invalid or blocked. */ }
  if (Array.isArray(record?.aliases)) {
    for (const pair of record.aliases) {
      if (Array.isArray(pair) && pair.length === 2 && strings(pair).length === 2) aliases.set(...pair);
    }
  }
  if (Array.isArray(record?.collections)) {
    for (const pair of record.collections) {
      if (!Array.isArray(pair) || typeof pair[0] !== "string") continue;
      const members = strings(pair[1]);
      if (members.length) collections.set(pair[0], new Set(members));
    }
  }
  return { aliases, collections };
}

/** In: asset key and browser state. Out: whether the personal edits were stored.
 * Why: personal names must persist independently of scene and companion saves.
 * Side effects: writes only on an organization edit, keeping the draft if storage fails. */
export function saveOrganization(key, { aliases, collections }) {
  try {
    if (!aliases.size && !collections.size) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify({
      aliases: [...aliases],
      collections: Array.from(collections, ([name, members]) => [name, [...members]]),
    }));
    return true;
  } catch { return false; }
}
