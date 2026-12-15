/**
 * panel-modes.js: which part of the right panel shows (B-039, owner D2): the
 * appearance panel in asset or background mode, and the empty message.
 *
 * INDEX
 *   createPanelModes   factory; returns { sync, setBackgroundMode, isBackgroundShown, wireControls }
 *     sync             show the parts for the current selection and mode
 *     setBackgroundMode  switch the appearance panel (only while an asset is selected)
 *     isBackgroundShown  true while the panel shows the background (switch on, or no selection)
 *     wireControls     the Asset / Background switch buttons
 *
 * NOTES
 *   No selection: background panel + "Select an item to begin editing".
 *   A newly selected asset opens in asset mode; the user may switch to the
 *   background and back while it stays selected.
 */

/** In: deps { getActiveSprite(), elements { modeSwitch, modeAssetBtn, modeBackgroundBtn,
 *   backgroundPanel, panelEmpty, panelContent } }.
 * Out: { sync, setBackgroundMode, isBackgroundShown, wireControls }.
 * Why: one owner for the panel's visible parts, so inspector refreshes never fight it. */
export function createPanelModes({ getActiveSprite, elements }) {
  const { modeSwitch, modeAssetBtn, modeBackgroundBtn, backgroundPanel, panelEmpty, panelContent } = elements;
  let backgroundMode = false;
  let lastActiveId = null;

  /** In: none (reads the active sprite). Out: none; toggles the panel parts.
   * Why: called on every selection change and after scene loads. */
  function sync() {
    const sprite = getActiveSprite();
    if ((sprite?.id ?? null) !== lastActiveId) {
      lastActiveId = sprite?.id ?? null;
      backgroundMode = false; // a new selection opens on the asset
    }
    const showBackground = !sprite || backgroundMode;
    modeSwitch.classList.toggle("hidden", !sprite);
    modeAssetBtn.setAttribute("aria-pressed", String(!showBackground));
    modeBackgroundBtn.setAttribute("aria-pressed", String(showBackground));
    backgroundPanel.classList.toggle("hidden", !showBackground);
    panelContent.classList.toggle("hidden", showBackground);
    panelEmpty.classList.toggle("hidden", !!sprite);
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
    return !getActiveSprite() || backgroundMode;
  }

  /** In: none. Out: none; wires the two switch buttons. */
  function wireControls() {
    modeAssetBtn.addEventListener("click", () => setBackgroundMode(false));
    modeBackgroundBtn.addEventListener("click", () => setBackgroundMode(true));
  }

  return { sync, setBackgroundMode, isBackgroundShown, wireControls };
}
