/**
 * animation-select.js: the configurer's animation select (Spine and other
 * models with animations). PLACEHOLDER: not designed.
 *
 * INDEX
 *   createAnimationSelect   add the select to the bar and keep it in sync
 *     fill                  list the model's animations and select the playing one
 *     reset                 empty and hide the select
 */

/**
 * In:   { bar (element to append to), scene (SceneController) }.
 * Out:  { reset }.
 * Why:  choosing the playing animation is the one Spine control the page needs
 *       now; it only calls public runtime members (animationsChanged,
 *       getActivePlayer().setAnimation).
 */
export function createAnimationSelect({ bar, scene }) {
  // PLACEHOLDER: not designed (browser-default label and select).
  const label = document.createElement("label");
  label.append("Animation ");
  const select = document.createElement("select");
  select.dataset.viewerAnimation = "";
  label.appendChild(select);
  label.hidden = true;
  bar.appendChild(label);

  scene.on("animationsChanged", (sprite, names, selected) => fill(names, selected ?? sprite.model.currentAnimation));
  select.addEventListener("change", () => scene.getActivePlayer()?.setAnimation(select.value));

  /**
   * In:   names (animation names), current (the playing name or null).
   * Out:  none; replaces the options; hides the select when there are none.
   * Why:  media assets have no animations, so the control only shows for models.
   */
  function fill(names, current) {
    select.replaceChildren(...names.map((name) => new Option(name, name)));
    if (current != null && names.includes(current)) select.value = current;
    label.hidden = !names.length;
  }

  /**
   * In:   none.
   * Out:  none.
   * Why:  a newly opened asset must not show the previous model's animations.
   */
  function reset() {
    fill([], null);
  }

  return { reset };
}
