/**
 * animation-list.js: the configurer's animation list (Spine and other models with
 * animations), shown on the configurer's left side (B-081). PLACEHOLDER: not designed.
 *
 * INDEX
 *   createAnimationList   create the listbox and keep it in sync with the preview
 *     fill                list the model's animations and select the playing one
 *     select              mark one entry selected (roving tabindex), optionally play it on loop
 *     keydown             Up/Down (wrapping), Home/End while the list has focus
 *     reset               empty and hide the list
 *
 * NOTES
 *   ARIA single-select listbox with roving tabindex: only the selected option is in the tab
 *   order, and selection follows focus. Arrow keys only act while focus is inside the list.
 *   Hooks: `data-viewer-animation` (the listbox), `data-viewer-animation-option="<name>"`.
 */

/**
 * In:   { scene (isolated preview SceneController), onChange() (optional) }.
 * Out:  { element, reset }.
 * Why:  preview playback uses the model's own animation list; the selected one loops (owner, B-081).
 * Side effects / errors: calls onChange after the playing animation is listed, restored or switched.
 */
export function createAnimationList({ scene, onChange = () => {} }) {
  // PLACEHOLDER: not designed (browser-default list; height bounded in style.css).
  const list = document.createElement("ul");
  list.dataset.viewerAnimation = "";
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", "Animation");
  list.hidden = true;
  let options = [];

  scene.on("animationsChanged", (sprite, names, selected) => {
    if (sprite === scene.getActiveSprite()) fill(names, selected ?? sprite.model.currentAnimation);
  });
  scene.on("settingsApplied", (sprite) => {
    // Initial playback settings are restored after the animation list event.
    if (sprite === scene.getActiveSprite() && sprite.model.currentAnimation != null) {
      select(sprite.model.currentAnimation, { play: false });
      onChange();
    }
  });
  list.addEventListener("click", (event) => {
    const option = event.target.closest("[role=option]");
    if (option) select(option.dataset.viewerAnimationOption, { focus: true });
  });
  list.addEventListener("keydown", keydown);

  /**
   * In:   names (animation names), current (the playing name or null).
   * Out:  none; replaces the options; hides the list when there are none.
   * Why:  media assets have no animations, so the control only shows for models.
   */
  function fill(names, current) {
    options = names.map((name) => {
      const option = document.createElement("li");
      option.setAttribute("role", "option");
      option.dataset.viewerAnimationOption = name;
      option.textContent = name;
      return option;
    });
    list.replaceChildren(...options);
    select(names.includes(current) ? current : null, { play: false });
    list.hidden = !names.length;
    onChange();
  }

  /**
   * In:   animation name (or null for none); { play (default true): start it looping in the
   *       preview, focus (default false): move keyboard focus to it }.
   * Out:  none; sets aria-selected and the roving tabindex (the first option when none is selected).
   * Why:  one option is always reachable with Tab; choosing plays the animation on loop.
   */
  function select(name, { play = true, focus = false } = {}) {
    const chosen = options.find((option) => option.dataset.viewerAnimationOption === name) ?? null;
    for (const option of options) {
      option.setAttribute("aria-selected", String(option === chosen));
      option.tabIndex = option === (chosen ?? options[0]) ? 0 : -1;
    }
    if (!chosen) return;
    if (focus) chosen.focus();
    chosen.scrollIntoView({ block: "nearest" });
    if (play) {
      scene.getActivePlayer()?.setAnimation(name, true);
      onChange();
    }
  }

  /**
   * In:   keydown inside the list.
   * Out:  none; ArrowUp/ArrowDown move the selection one entry (wrapping at the ends), Home/End
   *       to the first/last; the newly selected animation plays.
   * Why:  the owner cycles animations with the arrow keys while the list has focus (B-081).
   */
  function keydown(event) {
    if (event.altKey || event.ctrlKey || event.metaKey || !options.length) return;
    const index = options.findIndex((option) => option.getAttribute("aria-selected") === "true");
    const last = options.length - 1;
    const next = { ArrowDown: index < 0 || index === last ? 0 : index + 1,
      ArrowUp: index <= 0 ? last : index - 1, Home: 0, End: last }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    select(options[next].dataset.viewerAnimationOption, { focus: true });
  }

  /**
   * In:   none.
   * Out:  none.
   * Why:  a newly opened asset must not show the previous model's animations.
   */
  function reset() {
    fill([], null);
  }

  return { element: list, reset };
}
