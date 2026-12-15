/**
 * sprite-size-section.js: the "Size & height" section in the settings
 * panel for the selected sprite: how it is sized, its character and sprite
 * heights, head/feet markers and the eye-test button.
 *
 * INDEX
 *   createSpriteSizeSection   factory; inserts the section, returns syncSpritePanel
 *   syncSpritePanel           rebuild the section for the selected sprite
 */
import { clampCharScale } from "../../../guides/perspective.js";
import { formatHeight } from "./height-text.js";
import { h, heightField } from "./panel-fields.js";

/** In: deps { scene, panelAnchor (section to insert after), charactersById, getActiveSprite,
 *   state, model, sizing (auto-sizing.js), setPanelOpen(open), and late-bound
 *   startCalibration(sprite), startEyeTest() }.
 * Out: { syncSpritePanel }.
 * Why: per-sprite height settings sit with the other sprite settings, not in
 *   the floating panel.
 * Side effects / errors: inserts the section after panelAnchor. */
export function createSpriteSizeSection(deps) {
  const { charactersById, state, model, sizing } = deps;
  const { heightInfo, profileFor, setProfile } = model;
  const { isAutoFor, isDepthOrdering, applyAll } = sizing;

  // PLACEHOLDER: not designed. Collapsible like the other right-panel sections (B-056);
  // replaceChildren keeps the <details> element, so its open state survives rebuilds.
  const spriteSection = h("details", { class: "panel-section persp-sprite", id: "persp-sprite-section", open: true });
  deps.panelAnchor.after(spriteSection);

  /** In: none (selected sprite).
   * Out: no return value.
   * Why: height options remain editable while off, but interactive calibration needs the overlay.
   * Side effects / errors: replaces the section's children (empty without a selection). */
  function syncSpritePanel() {
    const sprite = deps.getActiveSprite();
    spriteSection.replaceChildren();
    if (!sprite) return;
    const settings = state.settings;
    const units = state.units;
    const character = charactersById.get(sprite.characterId);
    const info = heightInfo(sprite);
    const prof = profileFor(sprite.characterId);
    spriteSection.append(h("summary", {}, h("h3", { text: "Size & height" })));
    let note;
    const auto = isAutoFor(sprite);
    if (!settings.enabled) {
      note = "Perspective is off."; // PLACEHOLDER: not designed
    } else if (auto) {
      note = sprite.perspInvalid
        ? "Feet are above the horizon: size kept. Move the character lower."
        : `Auto-sized by the guides (${formatHeight(info.cm, units)} × ${clampCharScale(sprite.charScale ?? 1).toFixed(2)} scale × ${settings.override.toFixed(2)} overall).`;
    } else if (state.eyeTest && state.eyeTest.spriteId === sprite.id) {
      note = "Eye test in progress: size it by eye.";
    } else if (!settings.auto) {
      note = "Auto-size is off for this scene (Perspective panel).";
    } else {
      note = "Not auto-sized: add perspective guides (Guides button) to size characters by where they stand.";
    }
    spriteSection.append(h("div", { class: `panel-hint${auto && sprite.perspInvalid ? " persp-warn" : ""}`, id: "persp-sprite-note", text: note }));
    if (isDepthOrdering()) {
      spriteSection.append(
        h("div", {
          class: "panel-hint",
          id: "persp-depth-note",
          text: "Layered by depth: drawn in front of characters standing farther back in the same layer.",
        })
      );
    }
    spriteSection.append(
      h(
        "label",
        { class: "field persp-field" },
        h("span", { text: "Character height" }),
        heightField({
          units,
          cm: Number(prof.heightCm) > 0 ? prof.heightCm : null,
          placeholderCm: settings.defaultHeightCm,
          allowEmpty: true,
          title: `Real height of ${character?.name || "this character"} — used in every scene. Empty: scene default (${formatHeight(settings.defaultHeightCm, units)}).`,
          onCommit: (v) => {
            setProfile(sprite.characterId, { heightCm: v });
            applyAll();
          },
        })
      )
    );
    spriteSection.append(
      h(
        "label",
        { class: "field persp-field" },
        h("span", { text: "This sprite only" }),
        heightField({
          units,
          cm: Number(sprite.heightCm) > 0 ? sprite.heightCm : null,
          placeholderCm: Number(prof.heightCm) > 0 ? prof.heightCm : settings.defaultHeightCm,
          allowEmpty: true,
          title: "Override the height for this one sprite. Empty: use the character height.",
          onCommit: (v) => {
            sprite.heightCm = v;
            applyAll();
            deps.scene.persistStage();
          },
        })
      )
    );
    spriteSection.append(
      h("div", {
        class: "panel-hint",
        text: `Using ${formatHeight(info.cm, units)} (${info.from === "sprite" ? "this sprite" : info.from === "character" ? "character height" : "scene default"}).${Number.isFinite(prof.head) ? " Head/feet markers set." : ""}`,
      })
    );
    spriteSection.append(
      h(
        "div",
        { class: "field-row" },
        h("button", { type: "button", id: "persp-calibrate", disabled: !settings.enabled, title: "Mark where this character's head and feet are (props, hair or effects can make its box taller)", text: "Mark head & feet", onclick: () => deps.startCalibration(sprite) }),
        Number.isFinite(prof.head)
          ? h("button", {
              type: "button",
              text: "Reset markers",
              disabled: !settings.enabled,
              onclick: () => {
                if (!state.settings.enabled) return;
                setProfile(sprite.characterId, { head: null, foot: null });
                applyAll();
                syncSpritePanel();
              },
            })
          : null,
        h("button", {
          type: "button",
          title: "Use this character, sized by eye, as a height reference for the guides",
          text: "Eye test",
          disabled: !settings.enabled,
          onclick: () => {
            if (!state.settings.enabled) return;
            deps.setPanelOpen(true);
            deps.startEyeTest();
          },
        })
      )
    );
  }

  return { syncSpritePanel };
}
