/**
 * asset-position.js: restore the reading position for one model variant.
 * INDEX
 *   rememberAssetPosition   bind a session entry to the mounted preview
 *     updateBreadcrumb      follow animation changes
 *     remember              save positions and disconnect before unload
 *   restoreScroll           wait for asynchronously loaded rows before scrolling
 *     restore               apply the saved offset once the list is ready
 *     stop                  release visibility and row observers
 */

/** In: editor root, viewer, opening target and session positions by draft key.
 * Out: a function to call before unloading the asset.
 * Why: the viewer reuses the filter input but replaces the lists on each opening.
 * Side effects: updates the breadcrumb, restores filters and observes list changes. */
export function rememberAssetPosition(app, viewer, { character, options }, positions) {
  const { draftKey, variantId } = options;
  const saved = positions.get(draftKey);
  const breadcrumb = app.querySelector("#asset-breadcrumb");
  const side = viewer.element.querySelector("[data-viewer-side]");
  const animations = side.querySelector("[data-viewer-animation]");
  const parts = viewer.tools.querySelector("[data-viewer-spine-parts]");
  const filter = viewer.tools.querySelector("[data-viewer-spine-parts-filter]");
  const used = viewer.tools.querySelector("[data-viewer-animation-parts]");
  if (used) {
    used.checked = saved?.used ?? false;
    used.dispatchEvent(new Event("change", { bubbles: true }));
  }
  if (filter) {
    filter.value = saved?.filter ?? "";
    filter.dispatchEvent(new Event("input", { bubbles: true }));
  }
  const observer = new MutationObserver(updateBreadcrumb);
  if (animations) observer.observe(animations, {
    childList: true, subtree: true, attributeFilter: ["aria-selected"],
  });
  updateBreadcrumb();

  // The animation browser owns its list scroll, including filtered and grouped views.
  const scrollers = { side, tools: viewer.tools, parts };
  const pending = Object.entries(scrollers).map(([name, node]) =>
    restoreScroll(node, saved?.[name] ?? 0));
  return remember;

  /** In: none. Out: none, updates model, variant and current preview animation.
   * Why: selecting a preview animation need not change the scene's playback settings. */
  function updateBreadcrumb() {
    const selected = animations?.querySelector('[aria-selected="true"]');
    const animation = selected?.dataset.viewerAnimationOption ?? viewer.inspect().animation;
    breadcrumb.textContent = [character.name, variantId, animation]
      .filter(Boolean).join(" / ");
    breadcrumb.title = breadcrumb.textContent;
  }

  /** In: none. Out: none, captures scroll and filter before leaving.
   * Why: after unload the browser can report zero for detached or hidden elements. */
  function remember() {
    observer.disconnect();
    const next = { filter: filter?.value, used: used?.checked };
    for (const [name, node] of Object.entries(scrollers)) {
      next[name] = node?.getClientRects().length ? node.scrollTop : saved?.[name] ?? 0;
    }
    for (const stop of pending) stop?.();
    positions.set(draftKey, next);
  }
}

/** In: scrolling element and previous offset. Out: optional observer cleanup.
 * Why: assigning scrollTop before a list has rows clamps the offset to zero.
 * Side effects: waits for the list to be visible and populated, then restores once. */
function restoreScroll(node, offset) {
  if (!node) return;
  node.scrollTop = 0;
  if (!offset) return;
  const visibility = new ResizeObserver(restore);
  const rows = new MutationObserver(restore);
  visibility.observe(node);
  rows.observe(node, { childList: true, subtree: true });
  return stop;

  /** In: list changes. Out: none, restores scroll once.
   * Why: row insertion can change scroll height without resizing the container. */
  function restore() {
    if (!node.clientHeight || node.scrollHeight <= node.clientHeight) return;
    node.scrollTop = offset;
    stop();
  }

  /** In: none. Out: none, releases observers.
   * Why: subsequent edits and scrolling belong to the user. */
  function stop() {
    rows.disconnect();
    visibility.disconnect();
  }
}
