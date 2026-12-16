/**
 * panel-modes.js: the context-based right panel (B-039, B-056): the current
 * selection context picks which panel part shows.
 *
 * INDEX
 *   PANEL_CONTEXTS     selection context -> { panel, empty, modeSwitch } (one line per context)
 *   createPanelModes   factory; returns { sync, setBackgroundMode, isBackgroundShown, wireControls }
 *     currentContext   internal: the context for the current selection and switch
 *     sync             show the parts for the current context
 *     setBackgroundMode  switch the appearance panel (only while an asset is selected)
 *     isBackgroundShown  true while the panel shows the background (switch on, or no selection)
 *     wireControls     the Asset / Background switch buttons
 *
 * NOTES
 *   Contexts: "none" (nothing selected: background panel + "Select an item to begin
 *   editing"), "sprite" (asset settings), "background" (a selected sprite with the
 *   Background switch on), "bubble" (a selected speech-bubble element: the bubble
 *   panel, no switch; B-056). A newly selected asset or bubble opens in its own
 *   context; the switch moves between sprite and background while the asset stays
 *   selected. Only the Background switch unlocks the backdrop drag (owner 2026-12-15).
 */

/** Selection context -> what the right panel shows. `panel` names a key of `panels`
 *  in createPanelModes, `empty` shows the empty message, `modeSwitch` shows the
 *  Asset / Background switch. Add a context with one line. */
const PANEL_CONTEXTS = Object.freeze({
  none: { panel: "background", empty: true, modeSwitch: false },
  sprite: { panel: "asset", empty: false, modeSwitch: true },
  background: { panel: "background", empty: false, modeSwitch: true },
  bubble: { panel: "bubble", empty: false, modeSwitch: false },
});

/** In: deps { getActiveSprite(), getSelectedBubble() (../bubble-selection/: sprite id or null),
 *   elements { modeSwitch, modeAssetBtn, modeBackgroundBtn, backgroundPanel, panelEmpty,
 *   panelContent, bubblePanel } }.
 * Out: { sync, setBackgroundMode, isBackgroundShown, wireControls }.
 * Why: one owner for the panel's visible parts, so inspector refreshes never fight it. */
export function createPanelModes({ getActiveSprite, getSelectedBubble, elements }) {
  const { modeSwitch, modeAssetBtn, modeBackgroundBtn, backgroundPanel, panelEmpty, panelContent, bubblePanel } = elements;
  /** Panel name (PANEL_CONTEXTS `panel`) -> its element. */
  const panels = { asset: panelContent, background: backgroundPanel, bubble: bubblePanel };
  let backgroundMode = false;
  let lastActiveId = null;

  /** In: none (reads the active sprite, the selected bubble and the switch).
   * Out: a PANEL_CONTEXTS key ("none", "sprite", "background" or "bubble").
   * Why: one place maps the selection to a context, so a new selection kind is one branch here. */
  function currentContext() {
    if (!getActiveSprite()) return "none";
    if (getSelectedBubble() !== null) return "bubble";
    return backgroundMode ? "background" : "sprite";
  }

  /** In: none (reads the active sprite and the selected bubble). Out: none; toggles the panel parts.
   * Why: called on every selection change (sprite or bubble) and after scene loads. */
  function sync() {
    const sprite = getActiveSprite();
    if ((sprite?.id ?? null) !== lastActiveId || getSelectedBubble() !== null) {
      lastActiveId = sprite?.id ?? null;
      backgroundMode = false; // a new selection opens on the asset; so does leaving a bubble
    }
    const context = PANEL_CONTEXTS[currentContext()];
    modeSwitch.classList.toggle("hidden", !context.modeSwitch);
    modeAssetBtn.setAttribute("aria-pressed", String(context.panel === "asset"));
    modeBackgroundBtn.setAttribute("aria-pressed", String(context.panel === "background"));
    for (const [name, el] of Object.entries(panels)) el.classList.toggle("hidden", name !== context.panel);
    panelEmpty.classList.toggle("hidden", !context.empty);
  }

  /** In: on (true = background). Out: none.
   * Why: the appearance panel edits either the selected asset or the background. */
  function setBackgroundMode(on) {
    backgroundMode = !!on;
    sync();
  }

  /** In: none. Out: boolean.
   * Why: background mode also turns stage drags into backdrop moves (../scene-settings/). */
  function isBackgroundShown() {
    return PANEL_CONTEXTS[currentContext()].panel === "background";
  }

  /** In: none. Out: none; wires the two switch buttons.
   * Why: the switch is the only way into the background context while an asset is selected. */
  function wireControls() {
    modeAssetBtn.addEventListener("click", () => setBackgroundMode(false));
    modeBackgroundBtn.addEventListener("click", () => setBackgroundMode(true));
  }

  return { sync, setBackgroundMode, isBackgroundShown, wireControls };
}
