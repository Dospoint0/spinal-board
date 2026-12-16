/**
 * icons.js: the layers list's icons (B-057): Pixelarticons SVGs from
 * `assets/icons/` (MIT, see assets/icons/README.md), drawn as a CSS mask over
 * `currentColor`, so they follow the text colour and theme.
 *
 * INDEX
 *   ICONS      icon name -> SVG URL (relative to the editor page)
 *   iconSpan   build one icon element with an accessible name
 *
 * NOTES
 *   The URLs are relative to the page: the editor, the Pages artifact and
 *   Electron (served over http) all serve assets/ beside index.html.
 *   CSS masks are fetched in CORS mode; same-origin http is fine, file:// is not.
 */

/** Icon names in assets/icons/ that the layers list uses. */
export const ICONS = Object.freeze(
  Object.fromEntries(["image", "images", "video", "human", "message", "brush", "grid-3x3"].map((n) => [n, `assets/icons/${n}.svg`]))
);

/** In: icon name (a key of ICONS), label (accessible name), className (extra classes, optional).
 * Out: a `<span role="img">` masked with that SVG.
 * Why: the owner asked for icons instead of type text (B-057); a mask keeps
 *   `currentColor` without fetching and inlining the SVG markup. */
export function iconSpan(name, label, className = "") {
  const span = document.createElement("span");
  span.className = `layers-icon ${className}`.trim();
  span.setAttribute("role", "img");
  span.setAttribute("aria-label", label);
  span.title = label;
  const url = `url("${ICONS[name]}")`;
  span.style.maskImage = url;
  span.style.webkitMaskImage = url;
  return span;
}
