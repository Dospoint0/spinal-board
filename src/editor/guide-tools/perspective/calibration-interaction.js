/**
 * calibration-interaction.js: the tool's interactive modes and their input:
 * placing guide points, the eye test, head/feet marker calibration,
 * dragging handles on the overlay, and the Esc / P keys.
 *
 * INDEX
 *   createCalibrationInteraction   factory; adds the listeners, returns the functions below
 *   startPlacing, cancelPlacing    enter / leave guide placement
 *   placePoint                     take one placement click; add the guide when complete
 *   startEyeTest, endEyeTest       enter / leave the eye test for the selected sprite
 *   finishEyeTest                  add the eye-test sprite as a height reference
 *   startCalibration               enter head/feet marker calibration for a sprite
 *   endCalibration                 leave calibration, saving the markers or not
 *   cancelInteractions             drop transient placement, calibration and drag state
 *   localPoint                     pointer event -> canvas px (any view zoom)
 *   endHandleDrag                  finish dragging a guide or marker handle
 *   onKeyDown                      capture Esc/P unless a scene modal owns input
 */
import { canvasToUv } from "../../../guides/backdrop-frame.js";
import { setGuidePoint, guideElementsFromPoints } from "../../../guides/guide-elements.js";
import { dragMarker, isDefaultMarkers } from "../../../guides/auto-size.js";
import { RECIPES } from "./placement-recipes.js";
import { guideId } from "./guide-id.js";

/** In: deps { scene, stage, clientToStage, isSceneModalOpen, statusEl, charactersById, getActiveSprite,
 *   pinSprite, updateEditOverlays, playSound, state, model, sizing (auto-sizing.js),
 *   svg, panel (elements), renderPanel, setPanelOpen (guide-panel.js),
 *   renderOverlay, scheduleOverlay (guide-overlay.js), recompute(), guidesChanged(),
 *   syncSpritePanel() (late-bound) }.
 * Out: { startPlacing, cancelPlacing, placePoint, startEyeTest, endEyeTest,
 *   finishEyeTest, startCalibration, endCalibration, cancelInteractions }.
 * Why: each mode changes what a click on the stage means.
 * Side effects / errors: adds pointer listeners to the overlay and stage and a
 *   capturing keydown listener on window. */
export function createCalibrationInteraction(deps) {
  const { scene, stage, clientToStage, statusEl, charactersById, state, model, sizing, svg, panel } = deps;
  const { renderPanel, renderOverlay, scheduleOverlay, recompute, guidesChanged } = deps;
  const { canvasSize, frame, ownGuides, markers, heightInfo, setProfile } = model;
  const { applyAll, syncScaleControl } = sizing;
  let dragHandle = null; // { elId, path } | { calib: "head"|"foot" }

  /* ---------------- placement ---------------- */

  /** In: placement kind (RECIPES key), id of a guide to replace (Redo) or null.
   * Out: no return value.
   * Why: clicks on the stage place points only while perspective is enabled. */
  function startPlacing(kind, replaceId = null) {
    if (!state.settings.enabled) return;
    endEyeTest(false);
    state.placing = { kind, points: [], replaceId };
    svg.classList.add("placing");
    renderPanel();
    renderOverlay();
    statusEl.textContent = RECIPES[kind].steps[0];
  }

  /** In: none.
   * Out: no return value.
   * Why: Esc, Cancel, or closing the panel abandons the points so far. */
  function cancelPlacing() {
    if (!state.placing) return;
    state.placing = null;
    svg.classList.remove("placing");
    renderPanel();
    renderOverlay();
  }

  /** In: canvas px (x, y) of a placement click.
   * Out: no return value.
   * Why: the last step of an active recipe turns points into guides;
   *   Redo keeps the replaced guide's id and real sizes.
   * Side effects / errors: plays a click; persists the stage when the guide is added. */
  function placePoint(x, y) {
    const placing = state.placing;
    if (!state.settings.enabled || !placing) return;
    const recipe = RECIPES[placing.kind];
    placing.points.push(canvasToUv(x, y, frame()));
    deps.playSound("click");
    if (placing.points.length < recipe.steps.length) {
      statusEl.textContent = recipe.steps[placing.points.length];
      renderPanel();
      renderOverlay();
      return;
    }
    const made = guideElementsFromPoints(placing.kind, placing.points, guideId);
    const g = ownGuides();
    if (placing.replaceId && made.length === 1) {
      const idx = g.elements.findIndex((e) => e.id === placing.replaceId);
      const old = g.elements[idx];
      if (idx >= 0) {
        made[0].id = old.id;
        if (old.heightCm) made[0].heightCm = old.heightCm;
        if (old.type === "rect") {
          made[0].widthCm = old.widthCm ?? null;
          made[0].lengthCm = old.lengthCm ?? null;
        }
        g.elements[idx] = made[0];
      } else g.elements.push(...made);
    } else {
      g.elements.push(...made);
    }
    state.placing = null;
    svg.classList.remove("placing");
    statusEl.textContent = "Guide added";
    scene.persistStage();
    guidesChanged();
  }

  /* ---------------- eye test ---------------- */

  /** In: none (selected sprite).
   * Out: no return value.
   * Why: the user sizes a selected sprite as a guide only while perspective is enabled. */
  function startEyeTest() {
    if (!state.settings.enabled) return;
    const sprite = deps.getActiveSprite();
    if (!sprite) {
      statusEl.textContent = "Select a character on the stage first, then press Eye test.";
      return;
    }
    cancelPlacing();
    deps.pinSprite(sprite);
    sprite.groundAnchor = null;
    state.eyeTest = { spriteId: sprite.id, heightCm: heightInfo(sprite).cm };
    sprite.perspInvalid = false;
    syncScaleControl(sprite);
    deps.updateEditOverlays();
    renderPanel();
    renderOverlay();
  }

  /** In: rerender (default true).
   * Out: no return value.
   * Why: leaving the eye test hands the sprite back to auto-sizing. */
  function endEyeTest(rerender = true) {
    if (!state.eyeTest) return;
    state.eyeTest = null;
    if (rerender) {
      renderPanel();
      applyAll();
      syncScaleControl();
    }
  }

  /** In: none (state.eyeTest).
   * Out: no return value.
   * Why: an active eye test turns the sprite as sized by eye into a height post;
   *   the sprite is exactly 1× tall from then on.
   * Side effects / errors: persists the stage; may set sprite.heightCm. */
  function finishEyeTest() {
    if (!state.settings.enabled) return;
    const eyeTest = state.eyeTest;
    const sprite = eyeTest && scene.sprites.get(eyeTest.spriteId);
    if (!sprite) return endEyeTest();
    const { w, h: ch } = canvasSize();
    const r = sprite.model.modelRect(w, ch);
    if (!r) return;
    const { head, foot } = markers(sprite);
    const boxH = r.bottom - r.top;
    const x = (r.left + r.right) / 2;
    const g = ownGuides();
    g.elements.push({
      id: guideId("eye"),
      type: "post",
      eyeTest: true,
      label: charactersById.get(sprite.characterId)?.name || "character",
      foot: canvasToUv(x, r.top + foot * boxH, frame()),
      head: canvasToUv(x, r.top + head * boxH, frame()),
      heightCm: eyeTest.heightCm,
    });
    // The reference defines "true size": this sprite is now exactly 1× tall.
    if (Math.abs(eyeTest.heightCm - heightInfo(sprite).cm) > 0.5) sprite.heightCm = eyeTest.heightCm;
    sprite.charScale = 1;
    if (state.settings.override !== 1) statusEl.textContent = "Reference added (note: the overall size is not 1×, so characters are drawn scaled).";
    state.eyeTest = null;
    scene.persistStage();
    guidesChanged();
    syncScaleControl();
  }

  /* ---------------- head/feet calibration ---------------- */

  /** In: sprite.
   * Out: no return value.
   * Why: the user drags HEAD and FEET lines while perspective is enabled;
   *   opening the panel here only reveals Done/Cancel. */
  function startCalibration(sprite) {
    if (!state.settings.enabled) return;
    cancelPlacing();
    endEyeTest(false);
    deps.pinSprite(sprite);
    const m = markers(sprite);
    state.calibrating = { spriteId: sprite.id, head: m.head, foot: m.foot };
    deps.setPanelOpen(true);
    renderOverlay();
  }

  /** In: save (true = store the markers in the character's profile).
   * Out: no return value.
   * Why: only completed, enabled calibration is saved; box-edge markers are defaults. */
  function endCalibration(save) {
    const calibrating = state.calibrating;
    if (!calibrating) return;
    const sprite = scene.sprites.get(calibrating.spriteId);
    if (save && sprite && state.settings.enabled) {
      const isDefault = isDefaultMarkers(calibrating.head, calibrating.foot);
      setProfile(sprite.characterId, isDefault ? { head: null, foot: null } : { head: calibrating.head, foot: calibrating.foot });
    }
    state.calibrating = null;
    renderPanel();
    renderOverlay();
    applyAll();
    deps.syncSpritePanel();
  }

  /** In: none (transient interaction state).
   * Out: no return value; callers refresh the panels and overlay afterward.
   * Why: disabling perspective or loading a scene discards unfinished input without saving or resizing. */
  function cancelInteractions() {
    state.placing = state.eyeTest = state.calibrating = state.mouse = null;
    dragHandle = null;
    svg.classList.remove("placing");
  }

  /* ---------------- pointer handling on the overlay ---------------- */

  /** In: pointer event.
   * Out: { x, y } in canvas px.
   * Why: all tool coordinates are relative to the stage canvas; clientToStage
   *   (../../view-zoom/) undoes the view zoom and scroll. */
  function localPoint(ev) {
    return clientToStage(ev.clientX, ev.clientY);
  }

  svg.addEventListener("pointerdown", (ev) => {
    if (!state.settings.enabled || ev.button !== 0) return;
    const p = localPoint(ev);
    if (state.placing) {
      ev.preventDefault();
      ev.stopPropagation();
      placePoint(p.x, p.y);
      return;
    }
    const target = ev.target.closest?.(".persp-handle");
    if (!target) return;
    ev.preventDefault();
    ev.stopPropagation();
    if (target.dataset.calib) {
      dragHandle = { calib: target.dataset.calib };
    } else {
      ownGuides();
      dragHandle = { elId: target.dataset.el, path: target.dataset.path };
    }
    svg.setPointerCapture?.(ev.pointerId);
  });

  svg.addEventListener("pointermove", (ev) => {
    if (!state.settings.enabled || !dragHandle) return;
    const p = localPoint(ev);
    const calibrating = state.calibrating;
    if (dragHandle.calib && calibrating) {
      const sprite = scene.sprites.get(calibrating.spriteId);
      const { w, h: hgt } = canvasSize();
      const r = sprite?.model.modelRect(w, hgt);
      if (!r) return;
      const which = dragHandle.calib === "head" ? "head" : "foot";
      calibrating[which] = dragMarker(which, (p.y - r.top) / (r.bottom - r.top), calibrating);
      scheduleOverlay();
      return;
    }
    const el = state.settings.guides?.elements.find((e) => e.id === dragHandle.elId);
    if (!el) return;
    setGuidePoint(el, dragHandle.path, canvasToUv(p.x, p.y, frame()));
    recompute();
    applyAll({ persist: false });
  });

  /** In: none.
   * Out: no return value.
   * Why: a moved guide point is persisted and re-solved once, at the end of the drag. */
  function endHandleDrag() {
    if (!dragHandle) return;
    const wasGuide = !dragHandle.calib;
    dragHandle = null;
    if (wasGuide) {
      scene.persistStage();
      guidesChanged();
    }
  }
  svg.addEventListener("pointerup", endHandleDrag);
  svg.addEventListener("pointercancel", endHandleDrag);

  stage.addEventListener("pointermove", (ev) => {
    if (!state.settings.enabled || !(state.panelOpen || state.placing)) return;
    if (panel.contains(ev.target)) {
      if (state.mouse) {
        state.mouse = null;
        scheduleOverlay();
      }
      return;
    }
    state.mouse = localPoint(ev);
    scheduleOverlay();
  });
  stage.addEventListener("pointerleave", () => {
    state.mouse = null;
    scheduleOverlay();
  });

  /** In: keydown on window (capture phase). Out: none.
   * Why: perspective handles Esc for its placement modes before editor shortcuts,
   *   unless the modal owns the keyboard, and P toggles the panel. */
  function onKeyDown(ev) {
    if (deps.isSceneModalOpen?.()) return;
    const tag = (ev.target?.tagName || "").toLowerCase();
    if (ev.key === "Escape" && (state.placing || state.eyeTest || state.calibrating)) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (state.placing) cancelPlacing();
      else if (state.eyeTest) endEyeTest();
      else endCalibration(false);
      return;
    }
    if (tag === "input" || tag === "textarea" || tag === "select" || ev.target?.isContentEditable) return;
    if ((ev.key === "p" || ev.key === "P") && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      if (document.body.classList.contains("preview")) return;
      if (!document.getElementById("picker")?.classList.contains("hidden")) return;
      ev.preventDefault();
      deps.setPanelOpen(!state.panelOpen);
    }
  }
  window.addEventListener("keydown", onKeyDown, true);

  return { startPlacing, cancelPlacing, placePoint, startEyeTest, endEyeTest, finishEyeTest, startCalibration, endCalibration, cancelInteractions };
}
