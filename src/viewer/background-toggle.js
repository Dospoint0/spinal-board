/**
 * background-toggle.js: the configurer's background colour and transparent
 * toggle. PLACEHOLDER: not designed.
 *
 * INDEX
 *   createBackgroundToggle   add the colour input and checkbox to the bar
 *     apply                  push the controls' state to the scene
 *     value                  current background { mode, color }
 */

/**
 * In:   { bar (element to append to), scene (SceneController) }.
 * Out:  { value }.
 * Why:  an asset is checked against a plain colour or against transparency;
 *       starts from the runtime default (transparent, #000000).
 * Side effects / errors: sets scene.bgMode / bgColor and calls applyBackground
 *       (no persistence: the configurer's scene runs with persist: false).
 */
export function createBackgroundToggle({ bar, scene }) {
  // PLACEHOLDER: not designed (browser-default colour input and checkbox).
  const colorLabel = document.createElement("label");
  colorLabel.append("Background ");
  const color = document.createElement("input");
  color.type = "color";
  color.dataset.viewerBgColor = "";
  color.value = scene.bgColor;
  colorLabel.appendChild(color);
  const transparentLabel = document.createElement("label");
  const transparent = document.createElement("input");
  transparent.type = "checkbox";
  transparent.dataset.viewerBgTransparent = "";
  transparent.checked = scene.bgMode === "transparent";
  transparentLabel.append(transparent, " Transparent");
  bar.append(colorLabel, transparentLabel);

  color.addEventListener("input", () => {
    transparent.checked = false;
    apply();
  });
  transparent.addEventListener("change", apply);

  /**
   * In:   none (reads the two controls).
   * Out:  none.
   * Why:  "custom" is the runtime's plain-colour background mode.
   */
  function apply() {
    scene.bgMode = transparent.checked ? "transparent" : "custom";
    scene.bgColor = color.value;
    scene.applyBackground();
  }

  /**
   * In:   none.
   * Out:  { mode: "transparent" | "custom", color: "#rrggbb" }.
   * Why:  tests and the later embedded mode read the choice without the DOM.
   */
  function value() {
    return { mode: scene.bgMode, color: scene.bgColor };
  }

  return { value };
}
