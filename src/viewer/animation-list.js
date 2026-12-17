/**
 * animation-list.js: the configurer's animation list (Spine and other models with
 * animations), shown on the configurer's left side (B-081).
 *
 * INDEX
 *   createAnimationList   create the listbox and keep it in sync with the preview
 *     bind                load browser preferences for this asset
 *     fill                receive model IDs
 *     render              display filtered rows and counts
 *     rowElement          make a group heading or playable option
 *     fold                collapse or expand all matching groups
 *     select              synchronize selection with playback
 *     keydown             cycle visible options
 *     persist             save preferences before unload or asset changes
 *     reset               detach shortcuts and forget the model
 */
import { animationRows, highlighted } from "./animation-groups.js";
import { createAnimationControls } from "./animation-controls.js";
import { readPreferences, saveOrganization, savePreferences } from "./animation-preferences.js";

/**
 * In:   { scene (isolated preview SceneController), onChange() (optional) }.
 * Out:  { element, bind, reset }.
 * Why:  preview playback uses the model's own animation list; the selected one loops (owner, B-081).
 * Side effects / errors: calls onChange after the playing animation is listed, restored or switched.
 */
export function createAnimationList({ scene, onChange = () => {} }) {
  const list = document.createElement("ul");
  list.dataset.viewerAnimation = "";
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", "Animation");
  const element = document.createElement("div");
  element.dataset.viewerAnimationBrowser = "";
  element.hidden = true;
  const empty = document.createElement("div");
  empty.dataset.viewerAnimationEmpty = "";
  empty.textContent = "No matches";
  const controls = createAnimationControls({
    render, fold, first: () => options[0]?.click(), savePersonal: () => saveOrganization(key, state),
  });
  const clear = document.createElement("button");
  clear.type = "button";
  clear.textContent = "Clear filters";
  clear.onclick = controls.clearFilters;
  empty.append(" ", clear);
  element.append(controls.element, empty, list);
  let names = [], options = [], groups = new Set(), current = null;
  let tabStop = null;
  let key, state, activeDraft, searchFolds = new Set();
  list.onscroll = () => {
    if (state && !controls.search.value && !state.collection && list.clientHeight) state.scroll = list.scrollTop;
  };

  scene.on("animationsChanged", (sprite, names, selected) => {
    if (sprite === scene.getActiveSprite()) fill(names, selected ?? sprite.model.currentAnimation);
  });
  scene.on("settingsApplied", (sprite) => {
    // Initial playback settings are restored after the animation list event.
    if (sprite === scene.getActiveSprite() && sprite.model.currentAnimation != null) {
      select(sprite.model.currentAnimation, { play: false });
      onChange();
    }
  });
  list.addEventListener("click", (event) => {
    const option = event.target.closest("[role=option]");
    if (option) select(option.dataset.viewerAnimationOption, { focus: true });
  });
  list.addEventListener("keydown", keydown);

  /** In: draft and asset identity. Out: none. Why: keep preferences separate across variants.
   * Side effects / errors: attaches search controls, even if model loading finished synchronously. */
  function bind(draft, identity) {
    key = "spinalBoard.animations." + JSON.stringify(identity);
    activeDraft = draft;
    state = readPreferences(key, draft);
    searchFolds.clear();
    controls.sync(state);
    window.addEventListener("pagehide", persist);
    if (names.length) render(true);
  }

  /** In: model names and playing ID. Out: none. Why: only models have animations.
   * Side effects / errors: refreshes the browser and notifies dependent tools. */
  function fill(ids, playing) {
    names = ids;
    current = names.includes(playing) ? playing : null;
    element.hidden = !names.length;
    if (state) render();
    onChange();
  }

  /** In: whether the filter changed. Out: none. Why: search folds must leave ordinary folds intact.
   * Side effects / errors: replaces rows and restores selection without starting playback. */
  function render(changed = false) {
    const query = controls.search.value.trim();
    if (changed) searchFolds.clear();
    const collapsed = query ? searchFolds : state.collapsed;
    const result = animationRows(names, state, query, collapsed);
    groups = result.groups;
    controls.count.value = result.count + " / " + names.length;
    empty.hidden = result.count !== 0;
    if (!empty.hidden) {
      const constraints = [query, state.collection].filter(Boolean).join(" / ");
      empty.firstChild.textContent = constraints ? "No matches for " + constraints : "No animations";
    }
    list.replaceChildren(...result.rows.map(row => rowElement(row, collapsed)));
    options = [...list.querySelectorAll("[role=option]")];
    select(current, { play: false });
    if (query || state.collection) {
      if (changed) list.scrollTop = 0;
    } else list.scrollTop = state.scroll ?? list.scrollTop;
  }

  /** In: display row and active folds. Out: list item. Why: navigation must skip group headings.
   * Side effects / errors: group buttons toggle the corresponding fold. */
  function rowElement(row, collapsed) {
    const item = document.createElement("li");
    item.style.setProperty("--depth", row.depth);
    if (!row.id) {
      item.setAttribute("role", "option");
      item.dataset.viewerAnimationOption = row.name;
      item.tabIndex = -1;
      item.setAttribute("aria-selected", "false");
      item.title = row.name;
      item.append(highlighted(row));
      return item;
    }
    item.setAttribute("role", "presentation");
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.viewerAnimationGroup = row.id;
    button.setAttribute("aria-expanded", String(!collapsed.has(row.id)));
    button.append(highlighted(row), " (" + row.count + ")");
    button.onclick = () => {
      if (collapsed.has(row.id)) collapsed.delete(row.id);
      else collapsed.add(row.id);
      render();
      list.querySelector('[data-viewer-animation-group="' + CSS.escape(row.id) + '"]')?.focus();
    };
    item.append(button);
    return item;
  }

  /** In: collapse flag. Out: none. Why: all matching descendants must change together.
   * Side effects / errors: redraws with new folds. */
  function fold(close) {
    const collapsed = controls.search.value.trim() ? searchFolds : state.collapsed;
    for (const id of groups) {
      if (close) collapsed.add(id);
      else collapsed.delete(id);
    }
    render();
  }

  /**
   * In:   animation name (or null for none); { play (default true): start it looping in the
   *       preview, focus (default false): move keyboard focus to it }.
   * Out:  none; sets aria-selected and the roving tabindex (the first option when none is selected).
   * Why:  one option is always reachable with Tab; choosing plays the animation on loop.
   */
  function select(name, { play = true, focus = false } = {}) {
    current = name;
    controls.selected(name);
    const chosen = options.find((option) => option.dataset.viewerAnimationOption === name) ?? null;
    // Keep arrow navigation from mutating every option on large rigs.
    if (tabStop && tabStop !== chosen) {
      tabStop.setAttribute("aria-selected", "false");
      tabStop.tabIndex = -1;
    }
    tabStop = chosen ?? options[0];
    if (tabStop) tabStop.tabIndex = 0;
    if (chosen) chosen.setAttribute("aria-selected", "true");
    if (!chosen) return;
    if (focus) chosen.focus();
    if (focus || (state?.scroll === null && !controls.search.value)) chosen.scrollIntoView({ block: "nearest" });
    if (play) {
      scene.getActivePlayer()?.setAnimation(name, true);
      onChange();
    }
  }

  /**
   * In:   keydown inside the list.
   * Out:  none; ArrowUp/ArrowDown move the selection one entry (wrapping at the ends), Home/End
   *       to the first/last; the newly selected animation plays.
   * Why:  the owner cycles animations with the arrow keys while the list has focus (B-081).
   */
  function keydown(event) {
    if (!event.target.matches("[role=option]") || event.altKey || event.ctrlKey || event.metaKey || !options.length) return;
    const index = options.findIndex((option) => option.getAttribute("aria-selected") === "true");
    const last = options.length - 1;
    const next = { ArrowDown: index < 0 || index === last ? 0 : index + 1,
      ArrowUp: index <= 0 ? last : index - 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(options[next].dataset.viewerAnimationOption, { focus: true });
  }

  /** In: none. Out: none. Why: reloading should preserve scroll and completed searches.
   * Side effects / errors: writes this asset’s session preferences when available. */
  function persist() {
    if (state) savePreferences(key, state);
  }

  /**
   * In:   none.
   * Out:  none.
   * Why:  a newly opened asset must not show the previous model's animations.
   */
  function reset() {
    window.removeEventListener("pagehide", persist);
    persist();
    if (state) {
      activeDraft.animationQuery = state.query;
      activeDraft.animationCollection = state.collection;
    }
    activeDraft = state = null;
    controls.sync(null);
    list.replaceChildren();
    options = [];
    tabStop = null;
    fill([], null);
  }

  return { element, bind, reset };
}
