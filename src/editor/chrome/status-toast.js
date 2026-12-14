/**
 * status-toast.js: flash the status line for a few seconds per message.
 *
 * INDEX
 *   initStatusToast   watch the status element and toggle its "flash" class
 */

/** In: statusEl, the editor's status line element.
 * Out: no return value; adds a MutationObserver on it.
 * Why: on compact layouts (and whenever the bottom bar is hidden) the status
 *   line floats over the board, so each message shows briefly (style.css). */
export function initStatusToast(statusEl) {
  let timer = 0;
  const flash = () => {
    if (!statusEl.textContent.trim()) {
      statusEl.classList.remove("flash");
      return;
    }
    statusEl.classList.add("flash");
    clearTimeout(timer);
    timer = setTimeout(() => statusEl.classList.remove("flash"), 4000);
  };
  new MutationObserver(flash).observe(statusEl, { childList: true, characterData: true, subtree: true });
}
