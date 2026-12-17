/**
 * preview-tools.js: the placeholder D4 tool sections for the active asset type.
 *
 * INDEX
 *   createPreviewTools   prepare the reusable controls and show one set of tools
 *     show               attach only the sections for the current asset (plus the host's playback and bubble menus)
 *     showKindTools      attach the sections for the asset kind (D4 order; Animations on the left side)
 *     clear              detach tools and clear the active control bindings
 *   toolSection          make a named placeholder menu (collapsible <details>; open state per menu-open-state.js)
 *   hasPlaybackHooks     whether the host passed usable playback hooks (B-085)
 */
import { isPngAsset } from "../runtime/png-replay.js";
import { createAnimationList } from "./animation-list.js";
import { createBubbleMenu } from "./bubble-menu.js";
import { createColourDraft } from "./colour-draft.js";
import { createMenuOpenState } from "./menu-open-state.js";
import { createPlaybackMenu } from "./playback-menu.js";
import { createPngAuthoring } from "./png-authoring.js";
import { createSpineAuthoring } from "./spine-authoring.js";

/** In: tools host element (right side), side host element (left side, B-081), isolated preview scene,
 *   stage, canvas and pointer tools { element, current, select }.
 * Out: { prepareColour, show, clear, inspectPng, inspectSpine, toolChanged } for the asset lifecycle.
 * Why: override neither shared preview behavior nor the approved D4 section order by host. */
export function createPreviewTools({ tools, side, scene, stage, canvas, pointerTools }) {
  const menus = createMenuOpenState();
  const section = (group, id, name, control) => toolSection(menus, `${group}:${id}`, id, name, control);
  const animation = createAnimationList({ scene, onChange: () => authoring.animationChanged() });
  const colour = createColourDraft({ scene });
  const image = createPngAuthoring({ scene });
  const authoring = createSpineAuthoring({ scene, stage, canvas, pointerTools });
  const bubble = createBubbleMenu({ scene });
  const bubbleSection = section("host", "bubble", "Speech bubble", bubble.element);
  const playback = createPlaybackMenu({ scene });
  // PLACEHOLDER: not designed (menu name and its place: right side, before Speech bubble).
  const playbackSection = section("host", "playback", "Playback", playback.element);
  const animations = section("model", "animations", "Animations", animation.element);
  const spine = [
    section("spine", "parts", "Parts", authoring.parts),
    section("spine", "hitboxes", "Hitboxes", authoring.hitboxes),
    section("spine", "actions", "Actions", authoring.actions),
    section("spine", "colour", "Colour", colour.element),
    // PLACEHOLDER: not designed (B-078 Spine crop menu: name and place after Colour).
    section("spine", "crop", "Crop", authoring.crop),
  ];
  const png = [
    ["crop", "Crop"], ["resize", "Resize"], ["rotate-flip", "Rotate/Flip"],
    ["colour-adjust", "Colour adjust"], ["colour-key", "Colour key"], ["fill", "Fill"],
  ].map(([id, name]) => section("png", id, name, image.controls[id]));

  /** In: preview sprite, logical URL, draft record and host options { assetIdentity, onImageEdits, hasCompanion,
   *   spineEdits, onSpineEdits, voiceClips, playback, bubble, onBubble } (all optional).
   * Out: none; attaches the corresponding sections in D4 order, then the Spine or PNG reset button,
   *   then the Playback menu for a model when the host passes playback hooks (B-085), then the
   *   Speech bubble menu when the host passes onBubble (any asset kind, B-056).
   * Why: PNG tools must not appear on other still image formats or animated media; playback and
   *   the bubble belong to the opening sprite, so the standalone viewer (no host) has neither. */
  function show(sprite, url, draft, { assetIdentity, onImageEdits, hasCompanion, spineEdits, onSpineEdits, voiceClips,
    playback: playbackHooks, bubble: seed, onBubble } = {}) {
    showKindTools(sprite, url, draft, { onImageEdits, hasCompanion, spineEdits, onSpineEdits, voiceClips });
    if (side.contains(animations)) animation.bind(draft, assetIdentity);
    if ((sprite?.kind === "spine" || sprite?.kind === "live2d") && hasPlaybackHooks(playbackHooks)) {
      tools.append(playbackSection);
      playback.show(sprite, playbackHooks);
    }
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
    playback.clear();
    bubble.clear();
  }

  return { prepareColour: colour.prepare, show, clear, inspectPng: image.inspect, inspectSpine: authoring.inspect,
    toolChanged: authoring.toolChanged };
}

/** In: the host's playback option (anything).
 * Out: true when it has get() and set() functions (onChange is optional).
 * Why: the menu only makes sense when the host can read and write the sprite's settings. */
function hasPlaybackHooks(playback) {
  return !!playback && typeof playback.get === "function" && typeof playback.set === "function";
}

/** In: the menu open-state tracker, its key ("<group>:<id>"), stable tool ID, approved tool name,
 *   optional control element.
 * Out: a native collapsible menu (<details>) with its heading as the summary, open or collapsed
 *   as remembered for the session, else per the owner's defaults (Q3: Animations and Parts open).
 * Why: both hosts present the same controls in the approved section order; the right
 *   side is divided into collapsible menus (B-056). */
function toolSection(menus, key, id, name, control) {
  // PLACEHOLDER: not designed (native details, summary and heading).
  const section = document.createElement("details");
  section.dataset.viewerTool = id;
  menus.track(section, key);
  const summary = document.createElement("summary");
  const heading = document.createElement("h2");
  heading.textContent = name;
  summary.append(heading);
  section.append(summary);
  if (control) section.append(control);
  return section;
}
