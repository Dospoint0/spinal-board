/**
 * top-bar-overflow.js: the top bar's overflow menu (B-067, owner 2026-12-15:
 * "overflow menu for now" instead of wrapping onto two rows).
 *
 * INDEX
 *   createTopBarOverflow   move the top-bar controls that do not fit into the "More" popover; return close and wiring
 *   refit                  put every control back, then move the ones that do not fit (from the end) into the menu (inside createTopBarOverflow)
 *   fits                   internal: true while the bar's children sit on one row (inside createTopBarOverflow)
 *   scheduleRefit          internal: one refit on the next frame (inside createTopBarOverflow)
 *   isOpen, close, toggle  the popover's state (inside createTopBarOverflow)
 *   wireControls           trigger button and the observers that refit (inside createTopBarOverflow)
 *
 * NOTES
 *   Design (owner 2026-12-16: the former placeholder is final): the "More" trigger (label and
 *   look) and the menu layout (the moved controls stacked in a Scenes-style popover).
 *   The existing elements are moved, never cloned, so their ids, listeners and
 *   state (Theme label, Sound aria-pressed, Open folder disabled) stay correct.
 *   Only the desktop layout overflows; the compact layouts keep their scrolling
 *   one-row bar (style.css), so there every control goes back into the bar.
 *   Outside click and entering preview close the menu through chrome's popover
 *   list; Escape is routed by ../main.js onKeyDown.
 */

/** In: deps { elements: { topBarOverflow: { bar, wrap, button, panel, list } } }
 *   (#top-bar, #top-bar-more-wrap, #top-bar-more-btn, #top-bar-more-panel, #top-bar-more-list).
 * Out: { closeTopBarOverflow, wireTopBarOverflow } (close and wireControls below)
 * Why: keeps the top bar on one row at narrow desktop widths while every control
 *   stays reachable; a chrome part like layout-tabs.js and preview.js. */
export function createTopBarOverflow(deps) {
  const { bar, wrap, button, panel, list } = deps.elements.topBarOverflow;
  // The bar's children in markup order (restored on every refit), and the controls
  // that may move (the brand, the spacer and the trigger stay).
  const original = [...bar.children];
  const movable = original.filter(
    (el) => el !== wrap && !el.classList.contains("brand") && !el.classList.contains("bar-spacer"),
  );
  let pending = 0;

  /** In: none. Out: true when no child of the bar starts below the first row.
   * Why: the bar is flex-wrap, so a control that does not fit drops to a second row;
   *   a wrapped child's top is below the bottom of the bar's first child. */
  function fits() {
    const kids = [...bar.children].filter((el) => el.getClientRects().length);
    if (!kids.length) return true;
    const firstBottom = kids[0].getBoundingClientRect().bottom;
    return kids.every((el) => el.getBoundingClientRect().top < firstBottom - 1);
  }

  /** In: none. Out: no return value; moves controls between the bar and the menu.
   * Why: called whenever the bar's width or a control's size may have changed; it
   *   starts from the full bar so controls come back when there is room again.
   * Side effects: reorders DOM nodes in #top-bar and #top-bar-more-list; hides the
   *   trigger (and closes the menu) when nothing overflows. */
  function refit() {
    if (!bar.isConnected || bar.getClientRects().length === 0) return; // hidden (H, preview)
    // Reparenting the switch on a workspace change would blur its focused button.
    const active = document.activeElement;
    const restore = bar.contains(active);
    for (const el of original) bar.append(el);
    wrap.hidden = true;
    if (document.body.dataset.layout !== "desktop" || fits()) {
      close();
    } else {
      wrap.hidden = false;
      for (let i = movable.length - 1; i >= 0 && !fits(); i--) {
        if (movable[i].getClientRects().length) list.prepend(movable[i]);
      }
    }
    if (restore && active.getClientRects().length) active.focus({ preventScroll: true });
  }

  /** In: none. Out: no return value; queues one refit for the next animation frame.
   * Why: refitting inside a ResizeObserver callback would resize observed nodes
   *   in the same frame (a resize-loop error); several triggers collapse into one. */
  function scheduleRefit() {
    if (pending) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      refit();
    });
  }

  /** In: none. Out: true when the menu is showing.
   * Why: the hidden class is the popover's only state, as for Scenes and shortcut help. */
  function isOpen() {
    return !panel.classList.contains("hidden");
  }

  /** In: none. Out: true when the menu was open (and is now closed).
   * Why: Escape closes it and is consumed only when it was showing. */
  function close() {
    const was = isOpen();
    panel.classList.add("hidden");
    return was;
  }

  /** In: none. Out: no return value; opens or closes the menu.
   * Why: the "More" trigger toggles it. */
  function toggle() {
    if (isOpen()) close();
    else panel.classList.remove("hidden");
  }

  /** In: none. Out: no return value; wires the trigger and the refit observers.
   * Why: the trigger's click must not reach chrome's document listener (it would close
   *   the menu it just opened); observing the bar (window resize, layout switch, H/preview
   *   showing it again) and each control (label changes such as Theme) refits it; the
   *   observer's first callback does the boot fit, after layout-tabs has set the layout. */
  function wireControls() {
    button.addEventListener("click", (ev) => {
      ev.stopPropagation();
      toggle();
    });
    const ro = new ResizeObserver(scheduleRefit);
    ro.observe(bar);
    for (const el of movable) ro.observe(el);
    // Controls inside a closed More menu have zero size across view changes.
    new MutationObserver(scheduleRefit).observe(bar.closest("#app"), {
      attributeFilter: ["data-view"],
    });
    document.fonts?.ready.then(scheduleRefit);
  }

  return { closeTopBarOverflow: close, wireTopBarOverflow: wireControls };
}
