/**
 * menu-open-state.js: which configurer menus start open, remembered for the browser session.
 *
 * INDEX
 *   OPEN_BY_DEFAULT       the menus that start open (owner Q3, 2026-12-16)
 *   createMenuOpenState   track the open/closed state of the configurer's collapsible menus
 *     track               apply the remembered (or default) state to one menu and follow its toggles
 *   readStore             internal: the remembered states, {} when unreadable
 *
 * NOTES
 *   DECISIONS 2026-12-16 (Q3): Animations and Parts start open, every other menu starts
 *   collapsed, and open/closed is remembered for the session (sessionStorage, one tab).
 *   Keys are "<group>:<tool id>" so the Spine and PNG Crop menus are remembered apart.
 */

/** The menus (by key) that start open when nothing is remembered. */
export const OPEN_BY_DEFAULT = new Set(["model:animations", "spine:parts"]);

const STORE_KEY = "spinalBoard.configurerMenus";

/** In: optional storage (sessionStorage by default; tests may pass another Storage).
 * Out: { track(section, key) }.
 * Why: Q3: show only the most-used menus at first and keep the user's choice while they work,
 *   so the panel isn't a wall of open forms. Storage failures (private mode) fall back to defaults. */
export function createMenuOpenState(storage = globalThis.sessionStorage) {
  /** In: a <details> menu and its key ("<group>:<id>").
   * Out: none; sets section.open from the remembered state, else OPEN_BY_DEFAULT, and saves
   *   every later toggle.
   * Why: the menus are built once per mount and reused, so one listener per menu suffices. */
  function track(section, key) {
    const remembered = readStore(storage)[key];
    section.open = typeof remembered === "boolean" ? remembered : OPEN_BY_DEFAULT.has(key);
    section.addEventListener("toggle", () => {
      const states = readStore(storage);
      states[key] = section.open;
      try {
        storage?.setItem(STORE_KEY, JSON.stringify(states));
      } catch {
        // Not remembered (storage full or blocked); the menu still works.
      }
    });
  }

  return { track };
}

/** In: a Storage or nothing. Out: the remembered { key: open } map, {} when absent or unreadable.
 * Why: a corrupt or blocked entry must not stop the configurer from opening. */
function readStore(storage) {
  try {
    const parsed = JSON.parse(storage?.getItem(STORE_KEY) ?? "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}
