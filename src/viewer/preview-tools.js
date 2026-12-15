/**
 * preview-tools.js: the placeholder D4 tool sections for the active asset type.
 *
 * INDEX
 *   createPreviewTools   prepare the reusable controls and show one set of tools
 *     show               attach only the sections for the current asset
 *     clear              detach tools and clear the active control bindings
 *   toolSection          make a named placeholder section
 */
import { isPngAsset } from "../runtime/png-replay.js";
import { createAnimationSelect } from "./animation-select.js";
import { createColourDraft } from "./colour-draft.js";
import { createPngAuthoring } from "./png-authoring.js";

/** In: tools host element and isolated preview scene.
 * Out: { prepareColour, show, clear, inspectPng } for the asset lifecycle.
 * Why: override neither shared preview behavior nor the approved D4 section order by host. */
export function createPreviewTools({ tools, scene }) {
  const animation = createAnimationSelect({ scene });
  const colour = createColourDraft({ scene });
  const image = createPngAuthoring({ scene });
  const animations = toolSection("animations", "Animations", animation.element);
  const spine = [
    animations,
    toolSection("parts", "Parts"),
    toolSection("hitboxes", "Hitboxes"),
    toolSection("actions", "Actions"),
    toolSection("colour", "Colour", colour.element),
  ];
  const png = [
    ["crop", "Crop"], ["resize", "Resize"], ["rotate-flip", "Rotate/Flip"],
    ["colour-adjust", "Colour adjust"], ["colour-key", "Colour key"], ["fill", "Fill"],
  ].map(([id, name]) => toolSection(id, name, image.controls[id]));

  /** In: preview sprite, logical asset URL (before Blob resolution), optional PNG commit callback.
   * Out: none; attaches the corresponding sections in D4 order.
   * Why: PNG tools must not appear on other still image formats or animated media. */
  function show(sprite, url, onImageEdits) {
    const kind = sprite?.kind;
    if (kind === "spine") tools.replaceChildren(...spine);
    else if (kind === "live2d") tools.replaceChildren(animations);
    else if (kind === "image" && isPngAsset(url)) {
      tools.replaceChildren(...png, image.resetButton, image.status);
      image.show(sprite, onImageEdits);
    } else tools.replaceChildren();
  }

  /** In: none.
   * Out: none; resets the controls but keeps stored drafts.
   * Why: closing or switching the preview cannot leave the previous tools active. */
  function clear() {
    tools.replaceChildren();
    animation.reset();
    colour.clear();
    image.clear();
  }

  return { prepareColour: colour.prepare, show, clear, inspectPng: image.inspect };
}

/** In: stable tool ID, approved tool name, optional control element.
 * Out: a native section with its heading.
 * Why: later authoring work needs a section without inventing inactive tool controls. */
function toolSection(id, name, control) {
  // PLACEHOLDER: not designed (native section and heading).
  const section = document.createElement("section");
  section.dataset.viewerTool = id;
  const heading = document.createElement("h2");
  heading.textContent = name;
  section.append(heading);
  if (control) section.append(control);
  return section;
}
