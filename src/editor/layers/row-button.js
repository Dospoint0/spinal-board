/**
 * row-button.js: `rowButton`, the small button used by every layers-list row
 * (layer rows in ./layers-list.js, element rows in ./element-rows.js).
 */

/** In: className, text, title (strings).
 * Out: a `type="button"` element.
 * Why: every list button is built the same way. */
export function rowButton(className, text, title) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = className;
  button.textContent = text;
  button.title = title;
  return button;
}
