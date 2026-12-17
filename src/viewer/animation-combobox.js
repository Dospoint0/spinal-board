/**
 * animation-combobox.js: an action step's animation picker (B-084). A select-only combobox
 * whose hovered or keyboard-highlighted entry is auditioned in the preview, which a native
 * <select> cannot do (browsers fire no hover events for its options).
 * PLACEHOLDER: not designed (read-only input, unstyled popup list, highlight marking).
 *
 * INDEX
 *   createAnimationCombobox   build the input and its popup listbox
 *     setValue                show a value (name or "" for None) without auditioning
 *     open / close            show or hide the popup; closing ends the audition
 *     place                   put the popup below (or above) the input
 *     highlight               mark one entry (aria-activedescendant), optionally audition it
 *     choose                  close and hand the highlighted value to the row
 *     keydown                 Down/Up/Home/End/Enter/Space/Escape/Tab on the input
 *
 * NOTES
 *   The input is read-only with role="combobox"; its value is the step's animation name, or ""
 *   (shown as the "None" placeholder). The list is a manual popover, so the right side's scroll box
 *   cannot clip it. Hooks: `data-viewer-action-animation` (input),
 *   `data-viewer-action-animation-list` (popup), `data-viewer-action-animation-option="<name>"`.
 */

let comboboxSeq = 0;

/**
 * In:   { key (input dataset key), names (model animation names), value (name|null),
 *       emptyLabel ("None" entry text), onChoose(name|null), onAudition(name|null) }.
 * Out:  { element (wrapper), setValue(name|null) }.
 * Why:  hovering or arrowing through animations previews each one (owner, B-084); leaving,
 *       Escape or choosing returns the preview (onAudition(null)), choosing sets the step.
 */
export function createAnimationCombobox({ key, names, value, emptyLabel, onChoose, onAudition }) {
  const id = `viewer-animation-combobox-${++comboboxSeq}`;
  const element = document.createElement("span");
  const input = document.createElement("input");
  input.dataset[key] = "";
  input.readOnly = true;
  input.placeholder = emptyLabel;
  input.setAttribute("role", "combobox");
  input.setAttribute("aria-haspopup", "listbox");
  input.setAttribute("aria-expanded", "false");
  input.setAttribute("aria-controls", id);
  const list = document.createElement("ul");
  list.id = id;
  list.popover = "manual";
  list.setAttribute("role", "listbox");
  list.dataset.viewerActionAnimationList = "";
  const values = ["", ...new Set([...(value ? [value] : []), ...names])];
  const options = values.map((name, index) => {
    const option = document.createElement("li");
    option.id = `${id}-${index}`;
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", "false");
    option.dataset.viewerActionAnimationOption = name;
    option.textContent = name || emptyLabel;
    return option;
  });
  list.append(...options);
  element.append(input, list);
  let highlighted = null;
  let auditioning = false;
  setValue(value);

  input.addEventListener("click", () => (list.matches(":popover-open") ? close() : open()));
  input.addEventListener("keydown", keydown);
  input.addEventListener("blur", () => close());
  // Keep focus on the input while the pointer works the list.
  list.addEventListener("mousedown", (event) => event.preventDefault());
  // pointermove, not pointerover: when the keyboard scrolls the list under a still pointer the
  // browser fires pointerover for the entry that slid beneath it, which stole the keyboard highlight.
  list.addEventListener("pointermove", (event) => {
    const option = event.target.closest("[role=option]");
    if (option && (option !== highlighted || !auditioning)) highlight(option, { audition: true });
  });
  list.addEventListener("pointerleave", () => endAudition());
  list.addEventListener("click", (event) => {
    const option = event.target.closest("[role=option]");
    if (option) {
      highlight(option);
      choose();
    }
  });

  /** In: name or null. Out: none; shows it in the input (None = empty with the placeholder).
   *  Why: a refused change must show the kept value again. */
  function setValue(name) {
    input.value = name ?? "";
  }

  /** In: none. Out: none; opens the popup with the current value highlighted (not auditioned).
   *  Why: opening alone must not change what the preview plays. */
  function open() {
    if (input.disabled || list.matches(":popover-open")) return;
    list.showPopover();
    input.setAttribute("aria-expanded", "true");
    place();
    highlight(options[Math.max(0, values.indexOf(input.value))]);
  }

  /** In: none. Out: none; hides the popup and returns the preview to what it played.
   *  Why: leaving the picker must never leave an auditioned animation running. */
  function close() {
    endAudition();
    if (list.matches(":popover-open")) list.hidePopover();
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
    highlight(null);
  }

  /** In: none. Out: none; ends a running audition, if any.
   *  Why: the pointer leaving the list returns the preview while the list stays open. */
  function endAudition() {
    if (!auditioning) return;
    auditioning = false;
    onAudition(null);
  }

  /** In: none. Out: none; positions the fixed popup under the input, or above it when the space
   *  below is short. Why: top-layer popovers are not laid out next to their source. */
  function place() {
    const rect = input.getBoundingClientRect();
    const below = innerHeight - rect.bottom;
    const above = below < 160 && rect.top > below;
    Object.assign(list.style, {
      position: "fixed", margin: "0", inset: "auto", left: `${rect.left}px`, minWidth: `${rect.width}px`,
      top: above ? "auto" : `${rect.bottom}px`, bottom: above ? `${innerHeight - rect.top}px` : "auto",
      maxHeight: `${Math.max(above ? rect.top : below, 80)}px`, overflow: "auto",
    });
  }

  /** In: option element or null; { audition } (default false). Out: none; marks it as the active
   *  descendant and, when asked, auditions its animation ("None" ends the audition).
   *  Why: hover and keyboard highlight both preview the entry (B-084). */
  function highlight(option, { audition = false } = {}) {
    highlighted = option;
    for (const each of options) each.setAttribute("aria-selected", String(each === option));
    if (option) {
      input.setAttribute("aria-activedescendant", option.id);
      option.scrollIntoView({ block: "nearest" });
    }
    if (!audition) return;
    const name = option?.dataset.viewerActionAnimationOption;
    if (name) {
      auditioning = true;
      onAudition(name);
    } else endAudition();
  }

  /** In: none. Out: none; closes and passes the highlighted value (null for None) to onChoose.
   *  Why: choosing sets the step; the row decides whether the change is accepted. */
  function choose() {
    const name = highlighted?.dataset.viewerActionAnimationOption ?? input.value;
    close();
    onChoose(name || null);
  }

  /** In: keydown on the input. Out: none; opens, moves the highlight (auditioning), chooses or
   *  closes; Escape is consumed so an embedding dialog stays open.
   *  Why: a listbox must be usable from the keyboard like the native select it replaces. */
  function keydown(event) {
    if (event.ctrlKey || event.metaKey) return;
    const isOpen = list.matches(":popover-open");
    if (!isOpen) {
      if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
        event.preventDefault();
        open();
      }
      return;
    }
    const index = options.indexOf(highlighted);
    const last = options.length - 1;
    const next = { ArrowDown: Math.min(index + 1, last), ArrowUp: Math.max(index - 1, 0), Home: 0, End: last }[event.key];
    if (next !== undefined) {
      event.preventDefault();
      highlight(options[next], { audition: true });
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose();
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === "Tab") close();
  }

  return { element, setValue };
}
