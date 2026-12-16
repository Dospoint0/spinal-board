/**
 * asset-configurer-dialog.js: host the shared viewer over the editor scene.
 *
 * INDEX
 *   createConfigurerDialog   create the editor host without mounting a viewer yet
 *     openConfigurer         preview the source asset for a scene sprite
 *     isOpen                 whether the dialog owns editor input
 *     onClose                unload the preview and restore opener focus
 *     wireControls           connect the dialog and selected-asset button
 */

/** In: the viewer factory, resolveTarget(spriteId), getActiveSprite(), saveAdapter, dialog elements.
 * Out: { openConfigurer, isOpen, wireControls }.
 * Why: a single viewer preserves drafts across openings; edits reach the scene only through
 *   the per-sprite callbacks resolveTarget puts in the options (B-052). */
export function createConfigurerDialog({ createAssetConfigurer, resolveTarget, getActiveSprite, saveAdapter = null, elements }) {
  const { dialog, host, closeBtn, openBtn } = elements;
  let viewer = null;
  let opener = null;

  /** In: scene sprite ID and the button that opened the preview.
   * Out: none; opens and loads the preview if the current asset is available.
   * Why: both entry points target an asset without activating its scene sprite. */
  function openConfigurer(spriteId, trigger) {
    if (dialog.open) return;
    const target = resolveTarget(spriteId);
    if (!target) return;
    opener = trigger;
    dialog.showModal();
    viewer ??= createAssetConfigurer({ host, saveAdapter });
    viewer.showCharacter(target.character, target.options);
  }

  /** In: none. Out: whether the native dialog is open.
   * Why: window-level shortcuts still see input when a native dialog is modal. */
  function isOpen() {
    return dialog.open;
  }

  /** In: the dialog's close event (including native Escape dismissal).
   * Out: none; unloads the preview and returns focus without discarding drafts.
   * Why: the scene stays mounted, and some browsers do not focus buttons on click. */
  function onClose() {
    if (dialog.open) return; // A queued close event must not clear a reopened preview.
    viewer?.showCharacter(null);
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    opener = null;
  }

  /** In: none. Out: none; wires both the dialog and the selected-asset button.
   * Why: native modal focus and Escape stay intact, but dialog input must not
   *   bubble to editor shortcuts or trigger the editor's library drop handler. */
  function wireControls() {
    openBtn.addEventListener("click", () => openConfigurer(getActiveSprite()?.id, openBtn));
    closeBtn.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", onClose);
    dialog.addEventListener("keydown", (ev) => ev.stopPropagation());
    for (const type of ["dragenter", "dragover", "dragleave", "drop"]) {
      dialog.addEventListener(type, (ev) => {
        ev.stopPropagation();
        if (type === "drop") ev.preventDefault(); // Do not navigate the editor to a dropped file.
      });
    }
  }

  return { openConfigurer, isOpen, wireControls };
}
