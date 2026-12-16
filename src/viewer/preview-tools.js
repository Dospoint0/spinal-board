/**
 * preview-tools.js: the placeholder D4 tool sections for the active asset type.
 *
 * INDEX
 *   createPreviewTools   prepare the reusable controls and show one set of tools
 *     show               attach only the sections for the current asset (plus the host's bubble menu)
 *     showKindTools      attach the sections for the asset kind (D4 order; Animations on the left side)
 *     clear              detach tools and clear the active control bindings
 *   toolSection          make a named placeholder menu (collapsible <details>)
 */
import { isPngAsset } from "../runtime/png-replay.js";
import { createAnimationList } from "./animation-list.js";
import { createBubbleMenu } from "./bubble-menu.js";
import { createColourDraft } from "./colour-draft.js";
import { createPngAuthoring } from "./png-authoring.js";
import { createSpineAuthoring } from "./spine-authoring.js";

/** In: tools host element (right side), side host element (left side, B-081), isolated preview scene,
 *   stage, canvas and pointer tools { current, select }.
 * Out: { prepareColour, show, clear, inspectPng, inspectSpine, toolChanged } for the asset lifecycle.
 * Why: override neither shared preview behavior nor the approved D4 section order by host. */
export function createPreviewTools({ tools, side, scene, stage, canvas, pointerTools }) {
  const animation = createAnimationList({ scene, onChange: () => authoring.animationChanged() });
  const colour = createColourDraft({ scene });
  const image = createPngAuthoring({ scene });
  const authoring = createSpineAuthoring({ scene, stage, canvas, pointerTools });
  const bubble = createBubbleMenu({ scene });
  const bubbleSection = toolSection("bubble", "Speech bubble", bubble.element);
  const animations = toolSection("animations", "Animations", animation.element);
  const spine = [
    toolSection("parts", "Parts", authoring.parts),
    toolSection("hitboxes", "Hitboxes", authoring.hitboxes),
    toolSection("actions", "Actions", authoring.actions),
    toolSection("colour", "Colour", colour.element),
  ];
  const png = [
    ["crop", "Crop"], ["resize", "Resize"], ["rotate-flip", "Rotate/Flip"],
    ["colour-adjust", "Colour adjust"], ["colour-key", "Colour key"], ["fill", "Fill"],
  ].map(([id, name]) => toolSection(id, name, image.controls[id]));

  /** In: preview sprite, logical URL, draft record and host options { onImageEdits, hasCompanion,
   *   spineEdits, onSpineEdits, voiceClips, bubble, onBubble } (all optional).
   * Out: none; attaches the corresponding sections in D4 order, then the Spine or PNG reset button,
   *   then the Speech bubble menu when the host passes onBubble (any asset kind, B-056).
   * Why: PNG tools must not appear on other still image formats or animated media; the bubble
   *   belongs to the opening sprite, so the standalone viewer (no host) has none. */
  function show(sprite, url, draft, { onImageEdits, hasCompanion, spineEdits, onSpineEdits, voiceClips, bubble: seed, onBubble } = {}) {
    showKindTools(sprite, url, draft, { onImageEdits, hasCompanion, spineEdits, onSpineEdits, voiceClips });
    if (sprite && onBubble) {
      tools.append(bubbleSection);
      bubble.show(sprite, { bubble: seed ?? null, onBubble });
    }
  }

  /** In: as show, without the bubble options. Out: none; attaches the asset kind's sections; a model's
   *   Animations menu goes on the left side (B-081, owner 2026-12-16), the rest on the right.
   * Why: keeps the per-kind D4 routing apart from the host-only bubble menu. */
  function showKindTools(sprite, url, draft, { onImageEdits, hasCompanion, spineEdits, onSpineEdits, voiceClips }) {
    const kind = sprite?.kind;
    side.replaceChildren(...(kind === "spine" || kind === "live2d" ? [animations] : []));
    if (kind === "spine") {
      tools.replaceChildren(...spine, authoring.resetButton);
      authoring.show(sprite, draft, hasCompanion, { spineEdits, onSpineEdits, voiceClips });
    } else if (kind === "live2d") tools.replaceChildren();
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
    side.replaceChildren();
    animation.reset();
    colour.clear();
    image.clear();
    authoring.clear();
    bubble.clear();
  }

  return { prepareColour: colour.prepare, show, clear, inspectPng: image.inspect, inspectSpine: authoring.inspect,
    toolChanged: authoring.toolChanged };
}

/** In: stable tool ID, approved tool name, optional control element.
 * Out: a native collapsible menu (<details>, open) with its heading as the summary.
 * Why: both hosts present the same controls in the approved section order; the right
 *   side is divided into collapsible menus (B-056); the open state is view-only. */
function toolSection(id, name, control) {
  // PLACEHOLDER: not designed (native details, summary and heading).
  const section = document.createElement("details");
  section.dataset.viewerTool = id;
  section.open = true;
  const summary = document.createElement("summary");
  const heading = document.createElement("h2");
  heading.textContent = name;
  summary.append(heading);
  section.append(summary);
  if (control) section.append(control);
  return section;
}
