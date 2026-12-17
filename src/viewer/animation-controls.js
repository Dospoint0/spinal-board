/** animation-controls.js: animation browser search and organization controls.
 *
 * INDEX
 *   createAnimationControls  connect the browser to one reusable set of controls
 *     filter                 start a new search without changing persistent folds
 *     clearFilters           remove a query and collection constraint together
 *     remember               record completed searches
 *     commitOrganization     save personal names separately from model edits
 *     organize               add or remove the playing ID from a collection
 *     sync                   bind preferences to a newly opened model
 *     selected               reflect the current playback ID in the organizer
 *     shortcut               focus search outside editable fields
 *   choices                  rebuild a select from user-defined names
 *   input                    create a labelled text field
 *   button                   create a command
 *   row                      arrange related controls
 */

/** In: render, fold, first-result and local save callbacks. Out: controls and lifecycle methods.
 * Why: changes to search and organization must never start playback by themselves.
 * Side effects / errors: edits browser preferences and requests a redraw. */
export function createAnimationControls({ render, fold, first, savePersonal }) {
  // PLACEHOLDER: not designed (native search, grouping and organization controls).
  const element = document.createElement("div");
  element.dataset.viewerAnimationControls = "";
  const search = input("Search animations");
  search.type = "search";
  search.dataset.viewerAnimationSearch = "";
  search.setAttribute("aria-keyshortcuts", "/");
  const recent = document.createElement("select");
  recent.title = "Recent searches";
  const count = document.createElement("output");
  count.dataset.viewerAnimationCount = "";
  const mode = document.createElement("select");
  mode.dataset.viewerAnimationMode = "";
  mode.setAttribute("aria-label", "Group animations");
  mode.append(new Option("Folders", "paths"), new Option("Prefixes", "prefix"),
    new Option("Numbered families", "families"), new Option("Flat", "flat"));
  const sort = document.createElement("input");
  sort.type = "checkbox";
  const label = document.createElement("label");
  label.append(sort, "Natural sort");
  const collection = document.createElement("select");
  collection.title = "Filter by collection";
  const organizer = document.createElement("details");
  const summary = document.createElement("summary");
  summary.textContent = "Organize";
  const feedback = document.createElement("output");
  const alias = input("Alias");
  const group = input("Collection name");
  let state, current;
  const save = button("Save alias", () => {
    if (alias.value.trim()) state.aliases.set(current, alias.value.trim());
    else state.aliases.delete(current);
    commitOrganization();
  });
  const add = button("Add", () => organize(true));
  const remove = button("Remove", () => organize(false));
  organizer.append(summary, row(alias, save), row(group, add, remove), feedback);
  const expand = button("Expand all", () => fold(false));
  const collapse = button("Collapse all", () => fold(true));
  element.append(row(search, button("Clear", () => filter("")), count), row(recent, collection),
    row(mode, label), row(expand, collapse), organizer);
  search.oninput = () => filter(search.value);
  search.onchange = remember;
  recent.onchange = () => filter(recent.value);
  search.onkeydown = event => {
    if (event.key === "Escape" && !search.value) return;
    if (event.isComposing || !["Escape", "Enter", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape") filter("");
    else { remember(); first(); }
  };
  mode.onchange = () => {
    state.mode = mode.value;
    expand.disabled = collapse.disabled = mode.value === "flat";
    render(true);
  };
  sort.onchange = () => { state.sort = sort.checked; render(); };
  collection.onchange = () => { group.value = state.collection = collection.value; render(true); };

  /** In: new query. Out: none.
   * Why: matching folders should reopen as the query changes.
   * Side effects / errors: updates search and focuses it. */
  function filter(value) {
    state.query = search.value = value;
    recent.value = "";
    render(true);
    search.focus();
  }

  /** In: none. Out: none. Why: keep completed queries instead of intermediate keystrokes.
   * Side effects / errors: refreshes the recent searches menu. */
  function remember() {
    const term = search.value.trim();
    if (!term) return;
    state.history = [term, ...state.history.filter(item => item !== term)].slice(0, 10);
    choices(recent, "Recent searches", state.history);
  }

  /** In: whether to add. Out: none. Why: collections reference real animation IDs.
   * Side effects / errors: changes membership and removes empty collections. */
  function organize(adding) {
    const name = group.value.trim();
    if (!name || !current) return;
    const members = state.collections.get(name) ?? new Set();
    if (adding) members.add(current);
    else members.delete(current);
    if (members.size) state.collections.set(name, members);
    else state.collections.delete(name);
    if (!state.collections.has(state.collection)) state.collection = "";
    choices(collection, "All collections", state.collections.keys(), state.collection);
    commitOrganization();
  }

  /** In: none. Out: none. Why: the user should know if changes will disappear after reload.
   * Side effects: saves locally, reports storage failure and updates the list. */
  function commitOrganization() {
    feedback.value = savePersonal() ? "" : "Browser storage unavailable. Changes kept until reload.";
    render();
  }

  /** In: asset preferences or null. Out: none. Why: restore the active asset’s filters on switches.
   * Side effects / errors: populates controls and installs or removes the document shortcut. */
  function sync(preferences) {
    state = preferences;
    document.removeEventListener("keydown", shortcut);
    if (!state) return;
    document.addEventListener("keydown", shortcut);
    feedback.value = "";
    group.value = state.collection;
    search.value = state.query;
    mode.value = state.mode;
    sort.checked = state.sort;
    expand.disabled = collapse.disabled = mode.value === "flat";
    choices(recent, "Recent searches", state.history);
    choices(collection, "All collections", state.collections.keys(), state.collection);
  }

  /** In: playing ID or null. Out: none. Why: edits target only the selected animation.
   * Side effects / errors: refreshes the alias and enabled buttons. */
  function selected(name) {
    current = name;
    alias.value = state?.aliases.get(name) ?? "";
    alias.disabled = save.disabled = add.disabled = remove.disabled = !name;
  }

  /** In: document key event. Out: none. Why: slash opens search from the preview.
   * Side effects / errors: opens the animation menu and selects its search field. */
  function shortcut(event) {
    if (event.defaultPrevented || event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey ||
      event.target.isContentEditable || event.target.closest?.("input,textarea,select")) return;
    const section = element.closest("details");
    if (!section?.getClientRects().length) return;
    event.preventDefault();
    section.open = true;
    search.focus();
    search.select();
  }

  /** In: none. Out: none. Why: clearing only the query may leave no matches.
   * Side effects: resets both constraints and focuses the search input. */
  function clearFilters() {
    group.value = collection.value = state.collection = "";
    filter("");
  }

  return { element, sync, selected, count, search, clearFilters };
}

/** In: select, label, names, selection. Out: none. Why: names are untrusted user text.
 * Side effects / errors: replaces options. */
function choices(select, title, names, value = "") {
  select.setAttribute("aria-label", title);
  select.replaceChildren(new Option(title, ""), ...Array.from(names, name => new Option(name, name)));
  select.value = value;
}

/** In: field title. Out: labelled input. Why: retain an accessible name after typing. */
function input(title) {
  const field = document.createElement("input");
  field.placeholder = title;
  field.setAttribute("aria-label", title);
  return field;
}

/** In: label and action. Out: command button. Why: avoid submitting host forms. */
function button(label, action) {
  const command = document.createElement("button");
  command.type = "button";
  command.textContent = label;
  command.onclick = action;
  return command;
}

/** In: controls. Out: row. Why: keep related actions together in either host. */
function row(...items) {
  const container = document.createElement("div");
  container.append(...items);
  return container;
}
