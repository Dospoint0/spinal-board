/**
 * Site chrome that is independent of the stage: the colour-theme switch and
 * the "No AI-generated assets" disclaimer dialog.
 *
 * The theme attribute itself is applied by a tiny inline script in the page
 * <head> (before the stylesheet) so there is no flash of the wrong theme;
 * initTheme() only keeps it in sync and wires the header toggle.
 */

export const THEME_KEY = "spinalBoard.theme";
export const DISCLAIMER_KEY = "spinalBoard.disclaimerSeen";

const THEMES = ["crimson", "pastel"];
const DEFAULT_THEME = "crimson";

function storageGet(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Returns false when storage is unavailable (private mode, blocked, …). */
function storageSet(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function normalizeTheme(value) {
  return THEMES.includes(value) ? value : DEFAULT_THEME;
}

/** Apply a theme to <html data-theme> and remember it. */
export function setTheme(theme) {
  const t = normalizeTheme(theme);
  document.documentElement.dataset.theme = t;
  storageSet(THEME_KEY, t);
  return t;
}

export function currentTheme() {
  return normalizeTheme(document.documentElement.dataset.theme);
}

/** Wire the header "Theme: …" toggle (crimson ⇄ pastel). */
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

/**
 * "No AI-generated assets" dialog: shown once per browser on first load
 * (remembered in localStorage; if storage is unavailable it shows on every
 * load), and reopenable from the Credits dialog.
 */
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
