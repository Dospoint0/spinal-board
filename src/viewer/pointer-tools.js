/**
 * pointer-tools.js: the tools field left of the preview; exactly one pointer tool is active.
 *
 * INDEX
 *   createPointerTools   mount the tool buttons and report tool changes
 *     current            the active tool ID
 *     select             activate one available tool
 *     reset              return to Interact and set which tools the asset supports
 */

// Owner-specified tools (2026-12-15), in the owner's order; pixel painting is not built yet.
const TOOLS = [["hitboxes", "Draw hitboxes"], ["select", "Select parts"], ["pan", "Pan"], ["interact", "Interact"]];
const SPINE_ONLY = new Set(["hitboxes", "select"]);
const DEFAULT_TOOL = "interact";

/** In: onChange(next, previous), called only when the active tool changes.
 * Out: { element, current, select, reset }.
 * Why: canvas gestures (audition, drawing, picking, panning) share one pointer and must not overlap. */
export function createPointerTools({ onChange }) {

  const element = document.createElement("div");
  element.dataset.viewerToolField = "";
  // Owner 2026-12-15: a vertical strip (one button per row), not wrapping rows.
  const strip = document.createElement("div");
  strip.dataset.viewerToolButtons = "";
  element.append(strip);
  element.setAttribute("role", "group");
  element.setAttribute("aria-label", "Tools");
  const expand = document.createElement("button");
  expand.type = "button";
  expand.dataset.viewerToolExpand = "";
  expand.title = "Show tool names";
  expand.setAttribute("aria-label", expand.title);
  expand.setAttribute("aria-pressed", "false");
  expand.onclick = () => {
    const expanded = element.toggleAttribute("data-viewer-tool-expanded");
    expand.setAttribute("aria-pressed", String(expanded));
  };
  strip.append(expand);
  const buttons = new Map(TOOLS.map(([id, name]) => {
    const button = Object.assign(document.createElement("button"), { type: "button", textContent: name });
    button.dataset.viewerPointerTool = id;
    button.title = name;
    button.setAttribute("aria-label", name);
    button.addEventListener("click", () => select(id));
    strip.append(button);
    return [id, button];
  }));
  let active = DEFAULT_TOOL;
  reset(false);

  /** In: none. Out: the active tool ID ("interact", "hitboxes", "select" or "pan").
   * Why: each gesture handler checks it before claiming a pointer. */
  function current() {
    return active;
  }

  /** In: tool ID. Out: whether that tool is now active; notifies onChange on a change.
   * Why: hosts and the hitbox form switch tools through the same path as the buttons. */
  function select(id) {
    if (!buttons.has(id) || buttons.get(id).disabled) return false;
    if (id === active) return true;
    const previous = active;
    active = id;
    for (const [key, button] of buttons) button.setAttribute("aria-pressed", String(key === id));
    onChange(id, previous);
    return true;
  }

  /** In: whether the shown asset is a Spine model. Out: none; selects Interact.
   * Why: each opened or switched asset starts in Interact (owner); part tools need a skeleton. */
  function reset(spine) {
    for (const [id, button] of buttons) button.disabled = SPINE_ONLY.has(id) && !spine;
    select(DEFAULT_TOOL);
    for (const [key, button] of buttons) button.setAttribute("aria-pressed", String(key === active));
  }

  return { element, current, select, reset };
}
