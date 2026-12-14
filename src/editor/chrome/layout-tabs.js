/**
 * layout-tabs.js: screen layouts and the panel tabs that show or hide the top
 * bar, the bottom bar and the settings panel (remembered per layout).
 *
 * INDEX
 *   createLayoutTabs     build this part from the chrome context
 *   currentLayout        "desktop" | "portrait" | "landscape" for the current screen
 *   readUiTabs           saved tab state of every layout
 *   uiTabsFor            { top, bottom, panel } visibility for one layout
 *   afterChromeChange    refit the stage after the chrome changed size
 *   syncChromeMetrics    expose bar heights and the board's box to CSS
 *   applyUiTabs          show or hide the parts and paint the tab buttons
 *   setUiPart            show or hide one part in the current layout and remember it
 *   toggleAllUiParts     H key: hide every part, or show them all again
 *   setPanelCollapsed    collapse or open the settings panel
 *   restoreLayoutTabs    apply the saved state at boot and follow layout changes
 *
 * NOTES
 *  - desktop:   bars above/below, settings panel docked on the right.
 *  - portrait:  phones/tablets held upright: the bars become single scrolling
 *               rows above and below the board and the settings panel sits
 *               under the board (style.css, same queries).
 *  - landscape: short landscape screens (phones on their side): compact rows
 *               and a narrower side panel; the panel tabs win the board its room back.
 *  The tab strip (#ui-tabs) works in every layout. Visibility is remembered per
 *  layout, so hiding everything on a phone leaves the desktop editor alone.
 */

const PANEL_KEY = "spineViewer.panelCollapsed";
const UI_TABS_KEY = "spinalBoard.uiTabs";
const LAYOUT_QUERIES = {
  // Keep in sync with the @media blocks at the end of style.css.
  portrait: "(orientation: portrait) and (max-width: 900px)",
  landscape: "(orientation: landscape) and (max-height: 560px)",
};
const UI_PARTS = ["top", "bottom", "panel"];

/** In: none (reads window.matchMedia).
 * Out: the name of the first matching layout, else "desktop".
 * Why: tab state is remembered per layout. */
function currentLayout() {
  for (const [name, query] of Object.entries(LAYOUT_QUERIES)) {
    if (window.matchMedia?.(query).matches) return name;
  }
  return "desktop";
}

/** In: none (reads localStorage).
 * Out: { [layout]: { top, bottom, panel } }, or {} when missing or unreadable.
 * Why: storage may be blocked or hold junk; the editor must still start. */
function readUiTabs() {
  try {
    const v = JSON.parse(localStorage.getItem(UI_TABS_KEY) || "{}");
    return v && typeof v === "object" ? v : {};
  } catch {
    return {};
  }
}

/** In: layout name.
 * Out: { top, bottom, panel } visibility (true = shown).
 * Why: the desktop panel falls back to the older single collapse flag. */
function uiTabsFor(layout) {
  const saved = readUiTabs()[layout] || {};
  const out = {};
  for (const part of UI_PARTS) out[part] = saved[part] !== false;
  if (layout === "desktop" && saved.panel == null) {
    try {
      if (localStorage.getItem(PANEL_KEY) === "1") out.panel = false;
    } catch {}
  }
  return out;
}

/** In: ctx (chrome context: scene, guideTools, stageInteraction, elements.stage).
 * Out: { toggleAllUiParts, setPanelCollapsed, restoreLayoutTabs }
 * Why: one place decides which chrome parts are shown in which layout. */
export function createLayoutTabs(ctx) {
  const { scene, guideTools, stageInteraction } = ctx;
  const { stage } = ctx.elements;
  const uiTabButtons = [...document.querySelectorAll("#ui-tabs .ui-tab")];
  const topBarEl = document.getElementById("top-bar");
  const bottomBarEl = document.getElementById("bottom-bar");
  let uiLayout = currentLayout();

  /** In: none.
   * Out: no return value; on the next frame refits the stage, guides, overlays and metrics.
   * Why: showing or hiding a bar changes the board's size after layout. */
  function afterChromeChange() {
    requestAnimationFrame(() => {
      scene.stageRenderer.resize();
      guideTools.updateGuidesOverlay();
      stageInteraction.updateEditOverlays();
      syncChromeMetrics();
    });
  }

  /** In: none (measures the bars and the stage).
   * Out: no return value; sets CSS custom properties on <html>.
   * Why: popups float above the bottom bar when it is a scrolling row, and the
   *   status toast sits at the bottom of the board. */
  function syncChromeMetrics() {
    const root = document.documentElement.style;
    root.setProperty("--top-bar-h", `${topBarEl?.offsetHeight || 0}px`);
    root.setProperty("--bottom-bar-h", `${bottomBarEl?.offsetHeight || 0}px`);
    const r = stage.getBoundingClientRect();
    root.setProperty("--stage-bottom", `${Math.round(r.bottom)}px`);
    root.setProperty("--stage-cx", `${Math.round(r.left + r.width / 2)}px`);
    root.setProperty("--stage-w", `${Math.round(r.width)}px`);
  }

  /** In: state { top, bottom, panel }.
   * Out: no return value; toggles body classes and the tab buttons' pressed state.
   * Why: CSS hides the parts from the body classes; the stage is refitted afterwards. */
  function applyUiTabs(state) {
    document.body.classList.toggle("hide-top", !state.top);
    document.body.classList.toggle("hide-bottom", !state.bottom);
    document.body.classList.toggle("panel-collapsed", !state.panel);
    for (const btn of uiTabButtons) {
      const shown = state[btn.dataset.ui] !== false;
      btn.setAttribute("aria-pressed", String(shown));
      btn.classList.toggle("active", shown);
    }
    afterChromeChange();
  }

  /** In: part ("top" | "bottom" | "panel"), shown (boolean).
   * Out: no return value; applies and remembers the part's visibility in the current layout.
   * Why: the desktop panel also keeps the older collapse flag in sync. */
  function setUiPart(part, shown) {
    if (!UI_PARTS.includes(part)) return;
    const all = readUiTabs();
    const state = { ...uiTabsFor(uiLayout), [part]: !!shown };
    all[uiLayout] = state;
    try {
      localStorage.setItem(UI_TABS_KEY, JSON.stringify(all));
      if (part === "panel" && uiLayout === "desktop") localStorage.setItem(PANEL_KEY, shown ? "0" : "1");
    } catch {}
    applyUiTabs(state);
  }

  /** In: none.
   * Out: no return value; hides every part, or shows them all if any is hidden.
   * Why: the H shortcut (main.js's onKeyDown) gives the board the whole screen. */
  function toggleAllUiParts() {
    const state = uiTabsFor(uiLayout);
    const show = !UI_PARTS.every((p) => state[p]);
    const all = readUiTabs();
    const next = Object.fromEntries(UI_PARTS.map((p) => [p, show]));
    all[uiLayout] = next;
    try {
      localStorage.setItem(UI_TABS_KEY, JSON.stringify(all));
      if (uiLayout === "desktop") localStorage.setItem(PANEL_KEY, show ? "0" : "1");
    } catch {}
    applyUiTabs(next);
  }

  /** In: collapsed (boolean).
   * Out: no return value; hides or shows the settings panel.
   * Why: the panel's own close and open buttons act on the "panel" part. */
  function setPanelCollapsed(collapsed) {
    setUiPart("panel", !collapsed);
  }

  /** In: none.
   * Out: no return value; applies the saved tabs, wires the tab buttons, follows
   *   layout changes and keeps the CSS metrics current.
   * Why: runs once at boot (chrome.restorePanelState); rotating a phone or
   *   resizing a window switches to that layout's own tab state. */
  function restoreLayoutTabs() {
    uiLayout = currentLayout();
    document.body.dataset.layout = uiLayout;
    applyUiTabs(uiTabsFor(uiLayout));
    for (const btn of uiTabButtons) {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const part = btn.dataset.ui;
        setUiPart(part, !uiTabsFor(uiLayout)[part]);
      });
    }
    for (const query of Object.values(LAYOUT_QUERIES)) {
      window.matchMedia?.(query).addEventListener?.("change", () => {
        const next = currentLayout();
        if (next === uiLayout) return;
        uiLayout = next;
        document.body.dataset.layout = uiLayout;
        applyUiTabs(uiTabsFor(uiLayout));
      });
    }
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(() => syncChromeMetrics());
      if (topBarEl) ro.observe(topBarEl);
      if (bottomBarEl) ro.observe(bottomBarEl);
      ro.observe(stage);
    }
    syncChromeMetrics();
  }

  return { toggleAllUiParts, setPanelCollapsed, restoreLayoutTabs };
}
