/**
 * shortcut-help.js: the keyboard-shortcut help popover in the bottom strip (B-055).
 *
 * INDEX
 *   createShortcutHelp   fill the popover from shortcuts.js; return close/toggle and wiring
 *   buildHelpPanel       build a popover like the bottom strip's (for the configurer dialog, B-076)
 *   groupsForContext     the shortcut groups listed in one view (B-076)
 *   renderList           internal: groups -> native headings and description lists
 *
 * NOTES
 *   PLACEHOLDER: not designed: the "?" button, the list markup and grouping.
 *   The "?" and Escape keys are routed by ../main.js onKeyDown (typing guard there);
 *   an outside click closes the popover in ../chrome/ like the Scenes popover.
 *   B-076: the popover lists only its view's groups. The bottom strip's popover is the
 *   "editor" view; main.js builds a second one beside it (buildHelpPanel, context
 *   "configurer") for the Asset view (B-092), routed by ../asset-configurer-view.js. Both share
 *   the strip's "?" button; `isActive` says which one it toggles.
 */
import { SHORTCUT_CONTEXTS, SHORTCUT_GROUPS } from "./shortcuts.js";

/** In: deps { elements: { button?, panel, list } } (#shortcut-help-btn, #shortcut-help-panel,
 *   #shortcut-help-list), optional context ("editor" by default; see SHORTCUT_CONTEXTS),
 *   optional isActive() -> boolean (default always: whether the button toggles this help now).
 * Out: { close, toggle, wireControls }
 * Why: one place owns the shortcut list and its popover; main.js routes the keys. Only the
 *   groups of the given view are listed (B-076). */
export function createShortcutHelp(deps) {
  const { button, panel, list } = deps.elements;
  renderList(list, groupsForContext(SHORTCUT_GROUPS, deps.context ?? "editor"));

  /** In: none. Out: true when the popover is showing.
   * Why: toggle and close need the current state; the hidden class is the only state. */
  function isOpen() {
    return !panel.classList.contains("hidden");
  }

  /** In: none. Out: no return value; shows the popover.
   * Why: opened by the "?" key or the button. */
  function open() {
    panel.classList.remove("hidden");
  }

  /** In: none. Out: true when the popover was open (and is now closed).
   * Why: Escape closes it and is consumed only when it was showing. */
  function close() {
    const was = isOpen();
    panel.classList.add("hidden");
    return was;
  }

  /** In: none. Out: no return value; opens or closes the popover.
   * Why: "?" and the button both toggle it. */
  function toggle() {
    if (isOpen()) close();
    else open();
  }

  /** In: none. Out: no return value; wires the "?" button (none: nothing to wire).
   * Why: the click must not reach chrome's document listener, which would close it again
   *   (same as the Scenes button). */
  function wireControls() {
    button?.addEventListener("click", (ev) => {
      ev.stopPropagation();
      if (deps.isActive?.() ?? true) toggle();
    });
  }

  return { close, toggle, wireControls };
}

/** In: container element (the strip's "?" wrapper), id for the popover (the list gets `${id}-list`).
 * Out: { panel, list }, appended hidden to the container.
 * Why: B-076: the Asset view has its own list (its shortcuts only); same markup and
 *   classes as the bottom strip's #shortcut-help-panel (PLACEHOLDER: not designed; placed by
 *   style.css next to the #shortcut-help-panel rules). */
export function buildHelpPanel(container, id) {
  const panel = document.createElement("div");
  panel.id = id;
  panel.className = "multiselect-panel hidden";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Keyboard shortcuts");
  const list = document.createElement("div");
  list.id = `${id}-list`;
  list.className = "multiselect-options";
  panel.append(list);
  container.append(panel);
  return { panel, list };
}

/** In: groups [{ title, contexts, items }], context (one of SHORTCUT_CONTEXTS).
 * Out: the groups whose `contexts` include it, in their original order.
 * Why: B-076: the help shows only shortcuts that work in the current view.
 * Errors: throws on an unknown context, so a typo cannot silently empty the list. */
export function groupsForContext(groups, context) {
  if (!SHORTCUT_CONTEXTS.includes(context)) throw new Error(`Unknown shortcut context: ${context}`);
  return groups.filter((group) => group.contexts.includes(context));
}

/** In: list element, groups [{ title, items: [{ keys, action }] }].
 * Out: no return value; replaces the list's children with one heading and <dl> per group.
 * Why: native unstyled elements (PLACEHOLDER: not designed); keys as <kbd>. */
function renderList(list, groups) {
  const nodes = groups.map(({ title, items }) => {
    const section = document.createElement("section");
    const heading = document.createElement("h3");
    heading.textContent = title;
    const dl = document.createElement("dl");
    for (const { keys, action } of items) {
      const dt = document.createElement("dt");
      const kbd = document.createElement("kbd");
      kbd.textContent = keys;
      dt.append(kbd);
      const dd = document.createElement("dd");
      dd.textContent = action;
      dl.append(dt, dd);
    }
    section.append(heading, dl);
    return section;
  });
  list.replaceChildren(...nodes);
}
