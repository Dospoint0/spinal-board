/**
 * site-chrome.js: site chrome that is independent of the stage: the header
 * theme and sound toggles, the credits dialog and the "No AI-generated
 * assets" disclaimer dialog.
 *
 * INDEX
 *   THEME_KEY, DISCLAIMER_KEY   localStorage keys
 *   storageGet, storageSet      internal: localStorage access that never throws
 *   normalizeTheme              internal: fall back to the default theme
 *   setTheme                    apply and remember a theme
 *   currentTheme                the theme on <html> now
 *   initTheme                   wire the header theme toggle
 *   initSoundToggle             wire the header sound toggle (../sfx.js)
 *   initCredits                 wire the credits dialog
 *   initDisclaimer              show the disclaimer once; wire its buttons
 *
 * NOTES
 *   The theme attribute itself is applied by a tiny inline script in the page
 *   <head> (before the stylesheet) so there is no flash of the wrong theme;
 *   initTheme() only keeps it in sync and wires the header toggle.
 */
import { isSfxOn, setSfxOn } from "../sfx.js";

export const THEME_KEY = "spinalBoard.theme";
export const DISCLAIMER_KEY = "spinalBoard.disclaimerSeen";

const THEMES = ["crimson", "pastel"];
const DEFAULT_THEME = "crimson";

/** In: key. Out: the stored string, or null when missing or storage is blocked.
 * Why: private modes can throw on any localStorage access. */
function storageGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** In: key, value. Out: false when storage is unavailable (private mode, blocked, …).
 * Why: remembering a choice is best effort. */
function storageSet(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** In: any value. Out: a known theme name (the default for anything else).
 * Why: stored or markup values may be stale. */
function normalizeTheme(value) {
  return THEMES.includes(value) ? value : DEFAULT_THEME;
}

/** In: theme name. Out: the theme actually applied.
 * Why: applies it to <html data-theme> and remembers it. */
export function setTheme(theme) {
  const t = normalizeTheme(theme);
  document.documentElement.dataset.theme = t;
  storageSet(THEME_KEY, t);
  return t;
}

/** In: none. Out: the theme on <html data-theme> (normalized).
 * Why: the toggle label and cycling start from what is shown. */
export function currentTheme() {
  return normalizeTheme(document.documentElement.dataset.theme);
}

/** In: none (looks up #sfx-toggle).
 * Out: no return value; wires the header sound toggle and paints its pressed state.
 * Why: called once at boot, after ../sfx.js initSound; the choice is stored by sfx.js.
 *   B-045: the button's label is a fixed ♪ in the markup; on/off shows only through
 *   aria-pressed (toggle styling and the accessible state). */
export function initSoundToggle() {
  const sfxBtn = document.getElementById("sfx-toggle");
  const paint = () => sfxBtn.setAttribute("aria-pressed", String(isSfxOn()));
  sfxBtn.addEventListener("click", () => {
    setSfxOn(!isSfxOn());
    paint();
  });
  paint();
}

/** In: none (looks up the credits dialog nodes).
 * Out: no return value; wires open, close, backdrop click and Escape.
 * Why: called once at boot; adds a document keydown listener (Escape closes). The
 *   Escape stops there, so it doesn't also close a menu behind the dialog (one at a time). */
export function initCredits() {
  const dialog = document.getElementById("credits-dialog");
  const close = () => dialog.classList.add("hidden");
  document.getElementById("credits-btn").addEventListener("click", () => dialog.classList.remove("hidden"));
  document.getElementById("credits-close").addEventListener("click", close);
  dialog.addEventListener("click", (ev) => {
    if (ev.target === dialog) close();
  });
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape" || dialog.classList.contains("hidden")) return;
    ev.stopPropagation(); // main.js onKeyDown (on window) must not close the More menu too
    close();
  });
}

/** In: none. Out: no return value; wires the header "Theme: …" toggle (crimson ⇄ pastel).
 * Why: called once at boot; repeats the <head> script's work in case it did not run. */
export function initTheme() {
  // The inline <head> script normally did this already; repeat it in case the
  // page was opened without it.
  document.documentElement.dataset.theme = normalizeTheme(
    document.documentElement.dataset.theme || storageGet(THEME_KEY),
  );
  const btn = document.getElementById("theme-toggle");
  if (!btn) return;
  const paint = () => {
    btn.textContent = `Theme: ${currentTheme()}`;
  };
  btn.addEventListener("click", () => {
    const i = THEMES.indexOf(currentTheme());
    setTheme(THEMES[(i + 1) % THEMES.length]);
    paint();
  });
  paint();
}

/** In: none (looks up the dialog nodes). Out: no return value.
 * Why: the "No AI-generated assets" dialog shows once per browser on first load
 *   (remembered in localStorage; if storage is unavailable it shows on every
 *   load), and can be reopened from the Credits dialog. */
export function initDisclaimer() {
  const dialog = document.getElementById("disclaimer-dialog");
  if (!dialog) return;
  const okBtn = document.getElementById("disclaimer-ok");
  const creditsLink = document.getElementById("disclaimer-credits");
  const reopenBtn = document.getElementById("credits-disclaimer-btn");
  const credits = document.getElementById("credits-dialog");
  let returnFocus = null;

  const isOpen = () => !dialog.classList.contains("hidden");

  // While open the dialog owns the keyboard: Esc closes it, and the editor's
  // single-key shortcuts (A/E/F/G, Delete, arrows…) must not act behind it.
  const onKey = (ev) => {
    if (!isOpen()) return;
    if (ev.key === "Escape") {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      close();
      return;
    }
    if (ev.key === "Tab") {
      // Keep focus inside the dialog.
      const items = [...dialog.querySelectorAll("a[href], button:not([disabled])")];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (!dialog.contains(document.activeElement)) {
        ev.preventDefault();
        first.focus();
      } else if (ev.shiftKey && document.activeElement === first) {
        ev.preventDefault();
        last.focus();
      } else if (!ev.shiftKey && document.activeElement === last) {
        ev.preventDefault();
        first.focus();
      }
      return;
    }
    if (ev.key === "Enter" || ev.key === " ") return; // activate focused control
    ev.stopImmediatePropagation();
  };

  function open() {
    if (isOpen()) return;
    returnFocus = document.activeElement;
    dialog.classList.remove("hidden");
    window.addEventListener("keydown", onKey, true);
    (okBtn || dialog).focus();
  }

  function close({ restoreFocus = true } = {}) {
    if (!isOpen()) return;
    dialog.classList.add("hidden");
    window.removeEventListener("keydown", onKey, true);
    storageSet(DISCLAIMER_KEY, "1");
    if (restoreFocus && returnFocus && typeof returnFocus.focus === "function" && document.contains(returnFocus)) {
      returnFocus.focus();
    }
    returnFocus = null;
  }

  okBtn?.addEventListener("click", () => close());
  dialog.addEventListener("click", (ev) => {
    if (ev.target === dialog) close();
  });
  creditsLink?.addEventListener("click", (ev) => {
    ev.preventDefault();
    close({ restoreFocus: false });
    if (credits) {
      credits.classList.remove("hidden");
      document.getElementById("credits-close")?.focus();
    }
  });
  reopenBtn?.addEventListener("click", () => {
    credits?.classList.add("hidden");
    open();
  });

  if (storageGet(DISCLAIMER_KEY) !== "1") open();
}
