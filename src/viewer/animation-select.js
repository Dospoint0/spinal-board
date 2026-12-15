/**
 * animation-select.js: the configurer's animation select (Spine and other
 * models with animations). PLACEHOLDER: not designed.
 *
 * INDEX
 *   createAnimationSelect   create the select and keep it in sync
 *     fill                  list the model's animations and select the playing one
 *     reset                 empty and hide the select
 */

/**
 * In:   { scene (isolated preview SceneController), onChange() (optional) }.
 * Out:  { element, reset }.
 * Why:  preview playback uses the model's own animation list and controls.
 * Side effects / errors: calls onChange after the playing animation is listed, restored or switched.
 */
export function createAnimationSelect({ scene, onChange = () => {} }) {
  // PLACEHOLDER: not designed (browser-default label and select).
  const label = document.createElement("label");
  label.append("Animation ");
  const select = document.createElement("select");
  select.dataset.viewerAnimation = "";
  label.appendChild(select);
  label.hidden = true;

  scene.on("animationsChanged", (sprite, names, selected) => {
    if (sprite === scene.getActiveSprite()) fill(names, selected ?? sprite.model.currentAnimation);
  });
  scene.on("settingsApplied", (sprite) => {
    // Initial playback settings are restored after the animation list event.
    if (sprite === scene.getActiveSprite() && sprite.model.currentAnimation != null) {
      select.value = sprite.model.currentAnimation;
      onChange();
    }
  });
  select.addEventListener("change", () => {
    scene.getActivePlayer()?.setAnimation(select.value);
    onChange();
  });

  /**
   * In:   names (animation names), current (the playing name or null).
   * Out:  none; replaces the options; hides the select when there are none.
   * Why:  media assets have no animations, so the control only shows for models.
   */
  function fill(names, current) {
    select.replaceChildren(...names.map((name) => new Option(name, name)));
    if (current != null && names.includes(current)) select.value = current;
    label.hidden = !names.length;
    onChange();
  }

  /**
   * In:   none.
   * Out:  none.
   * Why:  a newly opened asset must not show the previous model's animations.
   */
  function reset() {
    fill([], null);
  }

  return { element: label, reset };
}
