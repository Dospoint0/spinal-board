/**
 * asset-configurer-dialog.js: host the shared viewer over the editor scene.
 *
 * INDEX
 *   createConfigurerDialog   create the editor host without mounting a viewer yet
 *     openConfigurer         preview the source asset for a scene sprite
 *     isOpen                 whether the dialog owns editor input
 *     handleToggleKey        Shift+E: open on the selected sprite, or close (B-077)
 *     handleHelpKey          "?" toggles the configurer's shortcut help; Escape closes it first (B-076)
 *     onClose                unload the preview and restore opener focus
 *     wireControls           connect the dialog and selected-asset button
 *   isToggleKey              internal: whether a keydown is Shift+E without other modifiers
 *   isHelpKey                internal: whether a keydown is "?" without Ctrl, Meta or Alt
 *
 * NOTES
 *   Keys typed inside the open dialog never reach window listeners (wireControls stops
 *   them), so Shift+E closing is handled here; main.js onKeyDown calls handleToggleKey
 *   for keys that reach the window (after its typing, preview and picker guards).
 *   B-076: the configurer-view shortcut help (`help`, built inside the dialog by main.js) is
 *   routed here from a window capture listener, so its Escape runs before the configurer's own
 *   Escape handlers (part box, pickers, step menu) and the dialog's native cancel.
 */
import { isTypingTarget } from "./typing-target.js";

/** In: the viewer factory, resolveTarget(spriteId), getActiveSprite(), saveAdapter, dialog elements,
 *   optional help { toggle(), close() -> wasOpen } (the configurer-view shortcut help, B-076).
 * Out: { openConfigurer, isOpen, handleToggleKey, wireControls }.
 * Why: a single viewer preserves drafts across openings; edits reach the scene only through
 *   the per-sprite callbacks resolveTarget puts in the options (B-052). */
export function createConfigurerDialog({ createAssetConfigurer, resolveTarget, getActiveSprite, saveAdapter = null, help = null, elements }) {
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

  /** In: a keydown event. Out: true when it was Shift+E outside a text field and was acted on.
   * Why: B-077 (owner): Shift+E opens the configurer on the selected sprite like the
   *   "Configure asset" button (nothing selected or button disabled: no-op), and closes it
   *   again while open. Side effects: preventDefault on a consumed key; opens or closes. */
  function handleToggleKey(ev) {
    if (!isToggleKey(ev) || isTypingTarget(ev.target)) return false;
    ev.preventDefault();
    if (dialog.open) dialog.close();
    else if (!openBtn.disabled) openConfigurer(getActiveSprite()?.id, openBtn);
    return true;
  }

  /** In: a keydown event (window, capture phase). Out: none; with the dialog open, "?" outside a
   *   text field toggles the help and Escape with the help showing closes only the help.
   * Why: B-076: "?" shows the configurer's shortcuts; the open help takes the first Escape, so
   *   neither a configurer Escape handler nor the dialog's cancel runs. Side effects: a consumed
   *   key is prevented and stopped. */
  function handleHelpKey(ev) {
    if (!help || !dialog.open) return;
    if (ev.key === "Escape") {
      if (!help.close()) return;
    } else if (!isHelpKey(ev) || isTypingTarget(ev.target)) return;
    else help.toggle();
    ev.preventDefault();
    ev.stopPropagation();
  }

  /** In: the dialog's close event (including native Escape dismissal).
   * Out: none; unloads the preview and returns focus without discarding drafts.
   * Why: the scene stays mounted, and some browsers do not focus buttons on click. */
  function onClose() {
    if (dialog.open) return; // A queued close event must not clear a reopened preview.
    viewer?.showCharacter(null);
    help?.close();
    if (opener?.isConnected) opener.focus({ preventScroll: true });
    opener = null;
  }

  /** In: none. Out: none; wires both the dialog and the selected-asset button.
   * Why: native modal focus and Escape stay intact, but dialog input must not
   *   bubble to editor shortcuts or trigger the editor's library drop handler;
   *   Shift+E inside the dialog closes it (B-077); "?" and the help's Escape (B-076) are caught
   *   on window in the capture phase, before any configurer key handler. */
  function wireControls() {
    window.addEventListener("keydown", handleHelpKey, true);
    openBtn.addEventListener("click", () => openConfigurer(getActiveSprite()?.id, openBtn));
    closeBtn.addEventListener("click", () => dialog.close());
    dialog.addEventListener("close", onClose);
    dialog.addEventListener("keydown", (ev) => {
      ev.stopPropagation();
      handleToggleKey(ev);
    });
    for (const type of ["dragenter", "dragover", "dragleave", "drop"]) {
      dialog.addEventListener(type, (ev) => {
        ev.stopPropagation();
        if (type === "drop") ev.preventDefault(); // Do not navigate the editor to a dropped file.
      });
    }
  }

  return { openConfigurer, isOpen, handleToggleKey, wireControls };
}

/** In: a keydown event. Out: true for Shift+E with no Ctrl, Meta or Alt.
 * Why: plain E (also Caps Lock "E" without Shift) toggles edit mode, so the Shift key,
 *   not the letter's case, picks the configurer shortcut. */
function isToggleKey(ev) {
  return (ev.key === "e" || ev.key === "E") && ev.shiftKey && !ev.ctrlKey && !ev.metaKey && !ev.altKey;
}

/** In: a keydown event. Out: true for "?" with no Ctrl, Meta or Alt (Shift is how "?" is typed).
 * Why: same key and modifier rule as the editor's "?" in main.js onKeyDown. */
function isHelpKey(ev) {
  return ev.key === "?" && !ev.ctrlKey && !ev.metaKey && !ev.altKey;
}
