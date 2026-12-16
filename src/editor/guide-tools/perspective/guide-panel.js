/**
 * guide-panel.js: the floating "Perspective" panel and its footer button:
 * solve status, scene settings, the add-guide buttons, the guide list and
 * backdrop-default actions, the master switch and the preset select on
 * empty backdrops (B-011); also placing / eye-test / calibration step views.
 *
 * INDEX
 *   createGuidePanel   factory; builds the button and panel, returns the functions below
 *   startPanelMove     drag the panel by its header
 *   setPanelOpen       open or close the panel (closing ends any placing mode)
 *   statusLine         solve status text and its style class
 *   renderPanel        rebuild the panel for the current state
 *   presetSelect       PLACEHOLDER preset select (exact match on an empty backdrop)
 *   elementRow         one guide in the list: heights/lengths, notes, Redo/Remove
 *   elementTitle       display title of a guide element
 *   backdropLabel      display name of a backdrop key
 */
import { clampCharScale, clampOverride, OVERRIDE_MIN, OVERRIDE_MAX } from "../../../guides/perspective.js";
import { formatLength } from "./height-text.js";
import { needsText, noteText } from "./solver-text.js";
import { h, heightField } from "./panel-fields.js";
import { RECIPES } from "./placement-recipes.js";
import { PERSPECTIVE_PRESETS } from "../../../guides/presets.js";
import { PRESET_LABELS, PRESET_SELECT_LABEL } from "./preset-text.js";
import { UNITS_KEY, BACKDROP_GUIDES_KEY, KEEP_VISIBLE_KEY, writeJson, clone } from "./tool-state.js";

/** In: el, a guide element.
 * Out: its title for the guide list.
 * Why: eye-test references are posts but read differently to the user. */
function elementTitle(el) {
  if (el.type === "side") return el.side === "right" ? "Right side lines" : "Left side lines";
  if (el.type === "post") return el.eyeTest ? `Eye test: ${el.label || "character"}` : "Height post";
  if (el.type === "rect") return "Ground rectangle";
  return el.type;
}

/** In: backdrop key (perspective-model.js backdropKey) or null.
 * Out: a readable backdrop name ("" for none).
 * Why: the panel names the backdrop whose default guides are in use. */
function backdropLabel(key) {
  if (!key) return "";
  if (key.startsWith("anime:")) return key.slice(6).replace(/^bg-/, "").replace(/\.[a-z0-9]+$/i, "").replace(/[-_]/g, " ");
  return key.slice(5).split("|")[0];
}

/** In: deps { stage, scene, statusEl, footerAnchor, aspectControl (optional), charactersById, getActiveSprite,
 *   state, model, sizing (auto-sizing.js), presets, setEnabled(enabled), recompute(), guidesChanged(),
 *   renderOverlay(), syncSpritePanel(), and late-bound calibration-interaction.js
 *   functions startPlacing, cancelPlacing, startEyeTest, endEyeTest, finishEyeTest, endCalibration }.
 * Out: { panel (element), renderPanel, setPanelOpen }.
 * Why: the panel is the tool's main control surface.
 * Side effects / errors: inserts the footer button and appends the panel to the stage. */
export function createGuidePanel(deps) {
  const { stage, scene, statusEl, charactersById, state, model, sizing, presets } = deps;
  const { effective, backdropKey, backdropDefault, ownGuides } = model;
  const { applyAll, syncScaleControl, isDepthOrdering } = sizing;
  const { recompute, guidesChanged, renderOverlay, syncSpritePanel } = deps;

  const toggleBtn = h("button", {
    id: "perspective-btn",
    type: "button",
    class: "toggle-btn",
    title: "Guides: aspect-ratio frame and perspective guides that size characters by where they stand [P]",
    text: "Guides",
    onclick: (ev) => {
      ev.stopPropagation();
      setPanelOpen(!state.panelOpen);
    },
  });
  deps.footerAnchor.parentNode.insertBefore(toggleBtn, deps.footerAnchor);

  const panel = h("div", { id: "perspective-panel", class: "persp-panel hidden", role: "dialog", "aria-label": "Perspective guides" });
  stage.appendChild(panel);
  // B-039 (D1): the aspect-ratio field moves into this panel (kept across re-renders).
  const aspectControl = deps.aspectControl ?? null;
  if (aspectControl) panel.append(aspectControl);
  for (const type of ["pointerdown", "click", "wheel"]) panel.addEventListener(type, (ev) => ev.stopPropagation());

  /** In: pointerdown on the panel header.
   * Out: no return value.
   * Why: the panel may cover the spot you need to mark.
   * Side effects / errors: moves the panel until pointerup (window listeners). */
  function startPanelMove(ev) {
    if (ev.button !== 0 || ev.target.closest("button")) return;
    ev.preventDefault();
    const start = { x: ev.clientX, y: ev.clientY, left: panel.offsetLeft, top: panel.offsetTop };
    const move = (e) => {
      const maxL = Math.max(0, stage.clientWidth - panel.offsetWidth);
      const maxT = Math.max(0, stage.clientHeight - 40);
      panel.style.left = `${Math.min(maxL, Math.max(0, start.left + e.clientX - start.x))}px`;
      panel.style.top = `${Math.min(maxT, Math.max(0, start.top + e.clientY - start.y))}px`;
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  /** In: open (truthy to open).
   * Out: no return value.
   * Why: panel visibility is independent of whether perspective is on;
   *   closing the panel still ends placing, eye test and calibration. */
  function setPanelOpen(open) {
    state.panelOpen = !!open;
    panel.classList.toggle("hidden", !state.panelOpen);
    toggleBtn.classList.toggle("active", state.panelOpen);
    if (!state.panelOpen) {
      deps.cancelPlacing();
      deps.endEyeTest();
      deps.endCalibration(false);
    }
    renderPanel();
    renderOverlay();
  }

  /** In: none (state.solved, settings, frame loading).
   * Out: { cls: "" | "off" | "bad" | "warn" | "ok", text }.
   * Why: one line telling the user whether the guides size anything yet. */
  function statusLine() {
    const solved = state.solved;
    if (!state.settings.enabled) return { cls: "off", text: "Perspective is off." }; // PLACEHOLDER: not designed
    if (!solved) return { cls: "", text: "" };
    if (!state.settings.auto) return { cls: "off", text: "Auto-size is off for this scene." };
    if (state.frameInfo.url && !state.frameInfo.ready) return { cls: "", text: "Loading backdrop…" };
    switch (solved.status) {
      case "empty":
        return { cls: "", text: "No guides yet. Add one below." };
      case "insufficient":
        return { cls: "bad", text: `Not solved yet: ${needsText(solved)}` };
      case "relative":
        return { cls: "warn", text: "Relative scale (no real size yet)." };
      default: {
        let text = "Solved: calibrated to real heights.";
        if (solved.fit.rms != null && solved.fit.rms > 0.08 && solved.fit.posts > 2) {
          text += ` The guides disagree by about ${Math.round(solved.fit.rms * 100)}%. Check the points.`;
        }
        return { cls: "ok", text };
      }
    }
  }

  /** In: none.
   * Out: no return value.
   * Why: the master switch remains reachable in every mode; guide edits require it on.
   * Side effects / errors: replaces the panel's children; no-op while closed. */
  function renderPanel() {
    if (!state.panelOpen) return;
    const { guides, source } = effective();
    const key = backdropKey();
    const st = statusLine();
    const enabled = state.settings.enabled;
    const solved = enabled ? state.solved : null;
    panel.replaceChildren();

    const header = h(
      "div",
      { class: "persp-header", title: "Drag to move the panel", onpointerdown: startPanelMove },
      h("span", { class: "persp-title", text: "Perspective" }),
      h("button", { type: "button", class: "persp-close", title: "Close (guides hide unless kept visible)", text: "✕", onclick: () => setPanelOpen(false) })
    );
    // PLACEHOLDER: not designed (native unstyled toggle button and wording).
    const enableButton = h("button", {
      id: "persp-enabled",
      type: "button",
      "aria-pressed": String(enabled),
      // B-082: names what pressing it does (owner 2026-12-16).
      text: enabled ? "Disable perspective" : "Enable perspective",
      onclick: () => {
        deps.setEnabled(!state.settings.enabled);
        panel.querySelector("#persp-enabled")?.focus();
      },
    });
    panel.append(header);
    if (aspectControl) panel.append(aspectControl);
    panel.append(enableButton);
    panel.append(h("div", { class: `persp-status ${st.cls}`, role: "status", id: "persp-status" }, st.text));
    if (solved && solved.needs && (solved.status === "absolute" || solved.status === "relative")) {
      panel.append(h("div", { class: "persp-hint", text: needsText(solved) }));
    }
    if (solved?.references?.length) {
      const worst = Math.max(...solved.references.map((r) => Math.abs(r.error)));
      panel.append(
        h("div", {
          class: `persp-hint ${worst > 0.1 ? "warn" : ""}`,
          text:
            solved.references.length === 1
              ? "1 eye-test reference."
              : `${solved.references.length} eye-test references agree within ${Math.max(1, Math.round(worst * 100))}%.`,
        })
      );
    }

    if (state.placing) {
      const placing = state.placing;
      const recipe = RECIPES[placing.kind];
      panel.append(
        h(
          "div",
          { class: "persp-placing" },
          h("div", { class: "persp-step", text: `${recipe.title} — step ${placing.points.length + 1} of ${recipe.steps.length}` }),
          h("div", { class: "persp-step-text", id: "persp-step-text", text: recipe.steps[placing.points.length] }),
          h("button", { type: "button", text: "Cancel (Esc)", onclick: deps.cancelPlacing })
        )
      );
      return;
    }

    if (state.eyeTest) {
      const eyeTest = state.eyeTest;
      const sprite = scene.sprites.get(eyeTest.spriteId);
      const name = sprite ? charactersById.get(sprite.characterId)?.name || "character" : "character";
      panel.append(
        h(
          "div",
          { class: "persp-placing" },
          h("div", { class: "persp-step", text: `Eye test: ${name}` }),
          h("div", {
            class: "persp-step-text",
            text: "Move and size this character by eye so it looks right standing there (Edit mode: drag it and use the resize handle, or +/−). Auto-size leaves it alone meanwhile. Then enter its real height and press Use as reference.",
          }),
          h(
            "label",
            { class: "persp-row" },
            h("span", { text: "Real height" }),
            heightField({ units: state.units, cm: eyeTest.heightCm, onCommit: (v) => (state.eyeTest.heightCm = v), title: "How tall this character really is" })
          ),
          h(
            "div",
            { class: "persp-actions" },
            h("button", { type: "button", id: "persp-eyetest-use", text: "Use as reference", onclick: deps.finishEyeTest }),
            h("button", { type: "button", text: "Cancel", onclick: () => deps.endEyeTest() })
          )
        )
      );
      return;
    }

    if (state.calibrating) {
      panel.append(
        h(
          "div",
          { class: "persp-placing" },
          h("div", { class: "persp-step", text: "Head & feet markers" }),
          h("div", { class: "persp-step-text", text: "Drag the two lines on the character: HEAD to the top of the head, FEET to the soles. Saved for this character in every scene." }),
          h(
            "div",
            { class: "persp-actions" },
            h("button", { type: "button", id: "persp-calib-done", text: "Done", onclick: () => deps.endCalibration(true) }),
            h("button", { type: "button", text: "Cancel", onclick: () => deps.endCalibration(false) })
          )
        )
      );
      return;
    }

    // Scene settings.
    const autoBox = h("input", { type: "checkbox", id: "persp-auto", checked: state.settings.auto });
    autoBox.addEventListener("change", () => {
      state.settings.auto = autoBox.checked;
      scene.persistStage();
      recompute();
      applyAll();
      syncScaleControl();
    });
    const unitsBtn = h("button", {
      type: "button",
      class: "persp-units",
      title: "Switch height units",
      text: state.units === "metric" ? "Units: cm" : "Units: ft/in",
      onclick: () => {
        state.units = state.units === "metric" ? "imperial" : "metric";
        writeJson(UNITS_KEY, state.units);
        renderPanel();
        renderOverlay();
        syncSpritePanel();
      },
    });
    panel.append(
      h(
        "div",
        { class: "persp-row" },
        h("label", { class: "persp-check" }, autoBox, h("span", { text: "Auto-size characters" })),
        unitsBtn
      )
    );

    const depthBox = h("input", { type: "checkbox", id: "persp-depth", checked: state.settings.depthOrder });
    depthBox.addEventListener("change", () => {
      state.settings.depthOrder = depthBox.checked;
      applyAll({ persist: false });
      scene.persistStage();
      renderPanel();
      syncSpritePanel();
    });
    panel.append(
      h(
        "label",
        {
          class: "persp-check",
          title: "Draw characters nearer the camera in front of those farther away, re-stacking as they move (only within each layer)",
        },
        depthBox,
        h("span", { text: "Layer by depth (nearer in front)" })
      )
    );
    if (enabled && state.settings.depthOrder && !isDepthOrdering()) {
      panel.append(h("div", { class: "persp-hint warn", id: "persp-depth-hint", text: "Depth layering starts once the guides are solved." }));
    }

    const ov = h("input", { type: "range", id: "persp-override", min: String(OVERRIDE_MIN), max: String(OVERRIDE_MAX), step: "0.05", value: String(state.settings.override), title: "Overall size of every auto-sized character in this scene (0.25–4×)" });
    const ovOut = h("output", { text: `${state.settings.override.toFixed(2)}×` });
    ov.addEventListener("input", () => {
      state.settings.override = clampOverride(ov.value);
      ovOut.textContent = `${state.settings.override.toFixed(2)}×`;
      applyAll({ persist: false });
    });
    ov.addEventListener("change", () => scene.persistStage());
    panel.append(h("label", { class: "persp-row slider-field" }, h("span", { text: "Overall size" }), ov, ovOut));

    panel.append(
      h(
        "label",
        { class: "persp-row" },
        h("span", { text: "Default height" }),
        heightField({
          units: state.units,
          cm: state.settings.defaultHeightCm,
          title: "Height of characters with no height of their own",
          onCommit: (v) => {
            state.settings.defaultHeightCm = v;
            scene.persistStage();
            applyAll();
            renderOverlay();
          },
        })
      )
    );

    // Guides source.
    let srcText = "Guides: none yet";
    if (source === "scene") srcText = "Guides: this scene's own";
    if (source === "backdrop") srcText = `Guides: default for backdrop “${backdropLabel(key)}”`;
    const srcRow = h("div", { class: "persp-source" }, h("span", { text: srcText }));
    if (guides && guides.frame && guides.frame.key !== key && source === "scene") {
      srcRow.append(h("span", { class: "persp-warn", text: " (marked on a different background)" }));
    }
    panel.append(srcRow);
    const presetId = presets.matchingPresetId();
    if (presetId) panel.append(presetSelect(presetId));

    const visBox = h("input", { type: "checkbox", id: "persp-visible", checked: state.keepVisible });
    visBox.addEventListener("change", () => {
      state.keepVisible = visBox.checked;
      writeJson(KEEP_VISIBLE_KEY, state.keepVisible);
      renderOverlay();
    });
    panel.append(h("label", { class: "persp-check" }, visBox, h("span", { text: "Show guides when this panel is closed" })));

    // Add buttons.
    const addBtn = (kind, label, title) =>
      h("button", { type: "button", "data-add": kind, disabled: !enabled, title, text: label, onclick: () => deps.startPlacing(kind) });
    panel.append(
      h("div", { class: "persp-subtitle", text: "Add a guide" }),
      h(
        "div",
        { class: "persp-add" },
        addBtn("side-left", "Left side lines", "Left boundary: 2 points along the ground edge, then 2 points at the guide height (default 6 ft)"),
        addBtn("side-right", "Right side lines", "Right boundary: 2 points along the ground edge, then 2 points at the guide height (default 6 ft)"),
        addBtn("two-posts", "Two 6 ft posts", "4 points: foot and head of a 6 ft post on each side"),
        addBtn("post", "Height post", "One upright of known height: its foot, then its top"),
        addBtn("rect", "Ground rectangle", "4 corners of a rectangle lying on the ground (pool, rug, tiles…); real size optional"),
        h("button", {
          type: "button",
          "data-add": "eyetest",
          disabled: !enabled,
          title: "Use a character of known height, sized by eye, as a height reference",
          text: "Eye test…",
          onclick: deps.startEyeTest,
        })
      )
    );

    // Element list.
    const list = h("div", { class: "persp-list", id: "persp-list" });
    for (const el of guides?.elements || []) list.append(elementRow(el, source));
    if (!(guides?.elements || []).length) list.append(h("div", { class: "persp-hint", text: "Nothing marked yet." }));
    panel.append(list);

    // Backdrop default + misc.
    const actions = h("div", { class: "persp-actions" });
    if (key && source === "scene") {
      actions.append(
        h("button", {
          type: "button",
          id: "persp-save-default",
          disabled: !enabled,
          title: "Every scene using this backdrop gets these guides unless it has its own",
          text: "Save as backdrop default",
          onclick: () => {
            state.userBackdropGuides[key] = clone(state.settings.guides);
            writeJson(BACKDROP_GUIDES_KEY, state.userBackdropGuides);
            statusEl.textContent = "Saved as the backdrop's default guides";
            renderPanel();
          },
        })
      );
    }
    if (key && state.settings.guides && backdropDefault(key)) {
      actions.append(
        h("button", {
          type: "button",
          id: "persp-revert-default",
          disabled: !enabled,
          title: "Drop this scene's own guides and use the backdrop's default",
          text: "Use backdrop default",
          onclick: () => {
            state.settings.guides = null;
            scene.persistStage();
            guidesChanged();
          },
        })
      );
    }
    if (key && state.userBackdropGuides[key] && source === "backdrop") {
      actions.append(
        h("button", {
          type: "button",
          title: "Forget the default you saved for this backdrop",
          text: "Forget saved default",
          disabled: !enabled,
          onclick: () => {
            delete state.userBackdropGuides[key];
            writeJson(BACKDROP_GUIDES_KEY, state.userBackdropGuides);
            guidesChanged();
          },
        })
      );
    }
    if (solved?.status === "relative" && state.settings.relK) {
      actions.append(
        h("button", {
          type: "button",
          id: "persp-reanchor",
          title: "Make the selected character's current size its standing (1×) size; every other character follows",
          text: "Set scale from selected",
          onclick: () => {
            const active = deps.getActiveSprite();
            if (!active) {
              statusEl.textContent = "Select a character first: size it with the Scale slider, then press this.";
              return;
            }
            state.settings.relK *= clampCharScale(active.charScale ?? 1);
            active.charScale = 1;
            applyAll();
            syncScaleControl(active);
            scene.persistStage();
          },
        })
      );
    }
    if ((guides?.elements || []).length) {
      actions.append(
        h("button", {
          type: "button",
          class: "danger",
          text: source === "scene" ? "Clear guides" : "Clear (this scene)",
          disabled: !enabled,
          title: "Remove every guide from this scene",
          onclick: () => {
            if (!window.confirm("Remove all guides from this scene?")) return;
            state.settings.guides = { frame: ownGuides().frame, elements: [] };
            scene.persistStage();
            guidesChanged();
          },
        })
      );
    }
    if (actions.childNodes.length) panel.append(actions);
  }

  /** In: current, the preset id exactly matched by the scene's guides.
   * Out: a native preset select, read-only while perspective is off.
   * Why: a different preset can replace the matched set, never custom guides. */
  function presetSelect(current) {
    // PLACEHOLDER: not designed (native unstyled select; wording in preset-text.js).
    const select = h(
      "select",
      {
        id: "persp-preset",
        "aria-label": PRESET_SELECT_LABEL,
        disabled: !state.settings.enabled,
        onchange: () => {
          if (!presets.matchingPresetId() || !presets.applyPreset(select.value)) return;
          guidesChanged({ persist: false });
          scene.persistStage();
        },
      },
      PERSPECTIVE_PRESETS.map((p) => h("option", { value: p.id, text: PRESET_LABELS[p.id] }))
    );
    select.value = current;
    return select;
  }

  /** In: guide element el, source of the guides ("scene" | "backdrop").
   * Out: the list row element.
   * Why: enabled guide edits apply in place; editing a backdrop default copies
   *   it into the scene first (ownGuides). */
  function elementRow(el, source) {
    const enabled = state.settings.enabled;
    const info = enabled ? state.solved?.elementInfo?.[el.id] : null;
    const units = state.units;
    const row = h("div", { class: `persp-item${info && !info.ok ? " bad" : ""}`, "data-el": el.id });
    row.append(h("div", { class: "persp-item-title" }, h("span", { class: `persp-swatch ${el.type}${el.eyeTest ? " eye" : ""}` }), h("span", { text: elementTitle(el) })));
    const editEl = (fn) => {
      if (!state.settings.enabled) return;
      const g = ownGuides();
      const target = g.elements.find((e) => e.id === el.id);
      if (!target) return;
      fn(target);
      scene.persistStage();
      guidesChanged();
    };
    if (el.type === "side" || el.type === "post") {
      row.append(
        h(
          "label",
          { class: "persp-row" },
          h("span", { text: el.type === "side" ? "Top line height" : "Height" }),
          heightField({ units, cm: el.heightCm, disabled: !enabled, onCommit: (v) => editEl((t) => (t.heightCm = v)) })
        )
      );
    }
    if (el.type === "rect") {
      const lenField = (prop, label) =>
        h(
          "label",
          { class: "persp-row" },
          h("span", { text: label }),
          heightField({
            units,
            cm: el[prop],
            disabled: !enabled,
            allowEmpty: true,
            title: "Optional real length; with both sides set, the camera is solved for true heights",
            onCommit: (v) => editEl((t) => (t[prop] = v)),
          })
        );
      row.append(lenField("widthCm", "Width (1→2)"), lenField("lengthCm", "Length (2→3)"));
      if (el.widthCm && el.lengthCm) row.append(h("div", { class: "persp-hint", text: `${formatLength(el.widthCm, units)} × ${formatLength(el.lengthCm, units)}` }));
    }
    if (info?.note) row.append(h("div", { class: `persp-hint${info.ok ? "" : " warn"}`, text: noteText(info) }));
    row.append(
      h(
        "div",
        { class: "persp-item-actions" },
        el.type !== "post" || !el.eyeTest
          ? h("button", {
              type: "button",
              text: "Redo",
              disabled: !enabled,
              title: "Mark this guide's points again",
              onclick: () => deps.startPlacing(el.type === "side" ? `side-${el.side || "left"}` : el.type, el.id),
            })
          : null,
        h("button", {
          type: "button",
          class: "danger",
          text: "Remove",
          disabled: !enabled,
          onclick: () =>
            editEl(() => {
              const g = ownGuides();
              g.elements = g.elements.filter((e) => e.id !== el.id);
            }),
        })
      )
    );
    if (source === "backdrop") row.title = "From the backdrop default — editing makes a copy for this scene";
    return row;
  }

  return { panel, renderPanel, setPanelOpen };
}
