/**
 * perspective-tool.js — the editor's Perspective tool (entry of this folder).
 *
 *  - A floating "Perspective" panel (footer button) where guides are added:
 *    side lines (8 points), height posts (the 4-point mode is two posts),
 *    ground rectangles (optional real size) and eye-test references (a placed
 *    character of known height, sized by eye). The scene switch inside the
 *    panel gates perspective; explicitly turning it on over an empty backdrop
 *    with no guides applies the eye-level preset (B-011).
 *  - An SVG overlay on the stage that draws the guides, the solved horizon
 *    and a height ruler under the mouse; guide points are draggable.
 *  - Character auto-sizing: every sprite's height follows where its feet are
 *    on the ground, × its character scale (0.1–2, with pose labels) × the
 *    scene-wide override (0.25–4×).
 *  - Depth layering (optional, per scene): within each user layer, sprites
 *    are drawn back to front by how near the camera their feet stand, so a
 *    character walking toward the viewer passes in front of the others.
 *
 * INDEX
 *   initPerspective          compose the tool's parts; return its public API
 *   recompute                re-solve the guides and refresh panel, overlay and sprite section
 *   setEnabled               switch perspective without changing independent settings
 *   guidesChanged            re-solve and resize after a guide edit
 *   refreshFrameInfo         track the natural size of the image/video backdrop
 *   setBundledBackdropGuides register bundled default guides per backdrop
 *   onSceneLoaded            reset the tool for a newly loaded scene
 *   onBackgroundChanged      follow a background change
 *   onStageResize            follow a stage resize
 *   decorateOverlay          mark a sprite's edit overlay when its feet are above the horizon
 *
 * Storage
 *  - Per scene (scene.perspective, saved with the scene): own guides (or null
 *    = use the backdrop's default guides), master switch, independent auto-size
 *    and depth-order settings, override, default height and relative-scale anchor.
 *  - Per backdrop (localStorage, plus bundled defaults from
 *    assets/examples/examples.json): default guides for an image backdrop.
 *  - Per character asset (localStorage): real height and head/feet markers.
 *  - Per sprite (saved with the scene): character scale and a height
 *    override.
 *
 * Guide points are stored normalised to the backdrop image (u, v in 0..1 of
 * its natural size) so they stay glued to the picture however the stage is
 * resized (the backdrop is drawn with background-size: cover). Without an
 * image they are fractions of the canvas. The maths lives in src/guides/.
 */
import { normaliseSettings } from "../../../guides/guide-settings.js";
import { clampCharScale, clampOverride } from "../../../guides/perspective.js";
import { createToolState, UNITS_KEY, writeJson, clone } from "./tool-state.js";
import { createPerspectiveModel } from "./perspective-model.js";
import { createAutoSizing } from "./auto-sizing.js";
import { createPresetGuides } from "./preset-guides.js";
import { createGuidePanel } from "./guide-panel.js";
import { createGuideOverlay } from "./guide-overlay.js";
import { createCalibrationInteraction } from "./calibration-interaction.js";
import { createSpriteSizeSection } from "./sprite-size-section.js";
import { needsText } from "./solver-text.js";

/**
 * In: ctx {
 *   scene: SceneController; stage (hosts the panel), stageContent (hosts the overlay,
 *   zoomed with the canvas), stageCanvas, statusEl: elements;
 *   footerAnchor: element the footer button goes before;
 *   aspectControl: aspect-ratio field shown at the top of the guides panel (B-039);
 *   panelAnchor: settings-panel section the sprite section goes after;
 *   renderScale(scale, options?); getActiveSprite(); pinSprite(sprite);
 *   updateEditOverlays(); charactersById: Map; playSound(name)?; backdropPresets()?;
 *   clientToStage(clientX, clientY): pointer -> canvas px at any view zoom;
 *   isSceneModalOpen(): whether a modal owns keyboard input }
 * Out: the tool's API (sizing, lifecycle hooks, panel, and a `debug` test handle).
 * Why: created once at boot by ../guide-tools.js; the rest of the editor reaches it
 *   through getPerspective().
 * Side effects / errors: adds the footer button, panel, overlay and sprite section,
 *   stage/window listeners and scene subscriptions.
 */
export function initPerspective(ctx) {
  const { scene, stage, stageCanvas, statusEl, charactersById, getActiveSprite } = ctx;
  const playSound = ctx.playSound || (() => {});

  // Parts are created in their original listener / DOM order; the ones
  // created first reach later ones through late-bound wrappers.
  const state = createToolState(scene);
  const model = createPerspectiveModel({ scene, stageCanvas, state, backdropPresets: ctx.backdropPresets });
  const sizing = createAutoSizing({
    scene,
    state,
    model,
    renderScale: ctx.renderScale,
    getActiveSprite,
    updateEditOverlays: ctx.updateEditOverlays,
    syncSpritePanel: () => spriteSection.syncSpritePanel(),
  });
  // No DOM or listeners: created here so the panel gets it directly.
  const presets = createPresetGuides({ scene, state, model });
  const panel = createGuidePanel({
    stage,
    scene,
    statusEl,
    footerAnchor: ctx.footerAnchor,
    aspectControl: ctx.aspectControl,
    charactersById,
    getActiveSprite,
    state,
    model,
    sizing,
    presets,
    setEnabled,
    recompute,
    guidesChanged,
    renderOverlay: () => overlay.renderOverlay(),
    syncSpritePanel: () => spriteSection.syncSpritePanel(),
    startPlacing: (kind, replaceId) => interaction.startPlacing(kind, replaceId),
    cancelPlacing: () => interaction.cancelPlacing(),
    startEyeTest: () => interaction.startEyeTest(),
    endEyeTest: (rerender) => interaction.endEyeTest(rerender),
    finishEyeTest: () => interaction.finishEyeTest(),
    endCalibration: (save) => interaction.endCalibration(save),
  });
  const overlay = createGuideOverlay({ stageContent: ctx.stageContent, scene, state, model });
  const interaction = createCalibrationInteraction({
    scene,
    stage,
    clientToStage: ctx.clientToStage,
    isSceneModalOpen: ctx.isSceneModalOpen,
    statusEl,
    charactersById,
    getActiveSprite,
    pinSprite: ctx.pinSprite,
    updateEditOverlays: ctx.updateEditOverlays,
    playSound,
    state,
    model,
    sizing,
    svg: overlay.svg,
    panel: panel.panel,
    renderPanel: panel.renderPanel,
    setPanelOpen: panel.setPanelOpen,
    renderOverlay: overlay.renderOverlay,
    scheduleOverlay: overlay.scheduleOverlay,
    recompute,
    guidesChanged,
    syncSpritePanel: () => spriteSection.syncSpritePanel(),
  });
  const spriteSection = createSpriteSizeSection({
    scene,
    panelAnchor: ctx.panelAnchor,
    charactersById,
    getActiveSprite,
    state,
    model,
    sizing,
    setPanelOpen: panel.setPanelOpen,
    startCalibration: interaction.startCalibration,
    startEyeTest: interaction.startEyeTest,
  });
  const { applyAll, applyDepthOrder, isAutoFor, placeFeet, syncScaleControl } = sizing;

  /** In: none.
   * Out: no return value.
   * Why: guides, backdrop or stage aspect changed: solve again and show it. */
  function recompute() {
    model.solve();
    panel.renderPanel();
    overlay.renderOverlay();
    spriteSection.syncSpritePanel();
  }

  /** In: enabled, the new master switch value from the Perspective panel.
   * Out: no return value; persists the switch and any resulting guides or layout.
   * Why: only explicit activation can seed a preset; disabling stops the tool
   *   without discarding calibration, anchors, independent options or draw order. */
  function setEnabled(enabled) {
    if (enabled === state.settings.enabled || scene.perspective !== state.settings) return;
    state.settings.enabled = enabled;
    if (enabled) presets.applyDefaultPreset();
    else interaction.cancelInteractions();
    guidesChanged({ persist: false });
    ctx.updateEditOverlays();
    scene.persistStage();
  }

  /** In: { persist = true }, whether to persist changes from applying the solve.
   * Out: no return value.
   * Why: after a guide edit, sizes follow the new solve. */
  function guidesChanged({ persist = true } = {}) {
    recompute();
    applyAll({ persist });
  }

  /** In: none (scene background).
   * Out: no return value.
   * Why: guide points are relative to the backdrop's natural size, known only
   *   once the image or video has loaded.
   * Side effects / errors: may load the image; re-solves and resizes when ready. */
  function refreshFrameInfo() {
    const url = scene.bgMode === "image" ? scene.bgImageUrl : null;
    if (url === state.frameInfo.url) return;
    state.frameInfo = { url, w: 0, h: 0, ready: !url };
    if (!url) {
      recompute();
      return;
    }
    const done = (w, h) => {
      if (state.frameInfo.url !== url) return;
      state.frameInfo = { url, w, h, ready: w > 0 && h > 0 };
      recompute();
      applyAll({ persist: false });
    };
    if (scene.bgIsVideo) {
      const v = scene.bgVideoEl || stage.querySelector("video.bg-video");
      if (v && v.videoWidth) done(v.videoWidth, v.videoHeight);
      else if (v) v.addEventListener("loadedmetadata", () => done(v.videoWidth, v.videoHeight), { once: true });
      else done(0, 0);
    } else {
      const img = new Image();
      img.onload = () => done(img.naturalWidth, img.naturalHeight);
      img.onerror = () => done(0, 0);
      img.src = url;
    }
  }

  /** In: map { "anime:bg-street.jpg": guides, ... } (or anything else = none).
   * Out: no return value.
   * Why: bundled examples ship default guides for their backdrops. */
  function setBundledBackdropGuides(map) {
    state.bundledBackdropGuides = map && typeof map === "object" ? map : {};
    recompute();
    applyAll({ persist: false });
  }

  /** In: none (scene.perspective of the loaded scene).
   * Out: no return value.
   * Why: a loaded scene brings its own settings; any mode in progress ends. */
  function onSceneLoaded() {
    state.settings = normaliseSettings(scene.perspective);
    scene.perspective = state.settings;
    interaction.cancelInteractions();
    refreshFrameInfo();
    recompute();
    applyAll({ persist: false });
    syncScaleControl();
  }

  /** In: none.
   * Out: no return value.
   * Why: a new backdrop has its own frame and default guides. */
  function onBackgroundChanged() {
    refreshFrameInfo();
    recompute();
    applyAll();
  }

  let lastStageAspect;
  /** In: none.
   * Out: no return value.
   * Why: on colour backgrounds the frame is the canvas, so a new aspect needs
   *   a new solve; with an image only the drawing changes. */
  function onStageResize() {
    const f = model.frame();
    const size = f.kind === "stage" ? `${f.W}x${f.H}` : null;
    if (size && size !== lastStageAspect) recompute();
    else overlay.renderOverlay();
    lastStageAspect = size;
    applyAll({ persist: false });
  }

  /** In: sprite, its edit overlay element.
   * Out: no return value.
   * Why: the stage marks sprites whose feet stand above the horizon. */
  function decorateOverlay(sprite, ov) {
    ov.classList.toggle("persp-invalid", !!(sprite.perspInvalid && isAutoFor(sprite)));
    ov.title = sprite.perspInvalid && isAutoFor(sprite) ? "Feet above the horizon: size kept" : "";
  }

  scene.on("animationsChanged", (sprite) => {
    // Bounds are ready and the default fit is frozen right after this event.
    requestAnimationFrame(() => {
      if (scene.sprites.get(sprite.id) === sprite) applyAll({ only: sprite });
    });
  });
  scene.on("spriteRemoved", (sprite) => {
    if (state.eyeTest?.spriteId === sprite.id) interaction.endEyeTest();
    if (state.calibrating?.spriteId === sprite.id) interaction.endCalibration(false);
  });
  scene.on("activeChanged", () => spriteSection.syncSpritePanel());
  scene.on("editsReset", () => applyAll());
  // A sprite moved to another layer keeps its old relative position there:
  // re-stack (the scene persists right after emitting this event).
  scene.on("layersChanged", () => applyDepthOrder());
  new MutationObserver(() => overlay.renderOverlay()).observe(document.body, { attributes: true, attributeFilter: ["class"] });

  refreshFrameInfo();
  recompute();

  return {
    isActive: sizing.isActive,
    isAutoFor,
    applyAll,
    applyAuto: sizing.applyAuto,
    isDepthOrdering: sizing.isDepthOrdering,
    applyDepthOrder,
    footOf: sizing.footOf,
    placeFeet,
    setCharScale: sizing.setCharScale,
    scaleBy: (sprite, factor) => sizing.setCharScale(sprite, clampCharScale((sprite.charScale ?? 1) * factor)),
    syncScaleControl,
    syncSpritePanel: spriteSection.syncSpritePanel,
    decorateOverlay,
    onSceneLoaded,
    onBackgroundChanged,
    onStageResize,
    setBundledBackdropGuides,
    getEffectiveGuides: () => clone(model.effective().guides),
    setPanelOpen: panel.setPanelOpen,
    /** Test/automation handle. */
    debug: {
      get solved() {
        const solved = state.solved;
        return solved ? { status: solved.status, needs: needsText(solved), horizon: solved.horizon, rollAssumed: solved.rollAssumed, references: solved.references, fit: solved.fit } : null;
      },
      get settings() {
        return clone(state.settings);
      },
      get source() {
        return model.effective().source;
      },
      /** Preset id the scene's guides still equal (preset-guides.js), or null. */
      get presetId() {
        return presets.matchingPresetId();
      },
      get frame() {
        return model.frame();
      },
      backdropKey: model.backdropKey,
      placeActiveFeet(x, y) {
        const sprite = getActiveSprite();
        if (isAutoFor(sprite)) placeFeet(sprite, x, y);
      },
      placeSpriteFeet(spriteId, x, y) {
        const sprite = scene.sprites.get(spriteId);
        if (isAutoFor(sprite)) placeFeet(sprite, x, y);
      },
      /** Place guide points in canvas px: kind as in RECIPES (placement-recipes.js). */
      place(kind, canvasPts) {
        interaction.startPlacing(kind);
        for (const p of canvasPts) interaction.placePoint(p.x, p.y);
      },
      heightAt: (x, y, cm = state.settings.defaultHeightCm) => overlay.heightAtCanvas(x, y, cm),
      setUnits(u) {
        state.units = u === "metric" ? "metric" : "imperial";
        writeJson(UNITS_KEY, state.units);
        panel.renderPanel();
        spriteSection.syncSpritePanel();
      },
      setGuides(guides) {
        state.settings.guides = clone(guides);
        scene.persistStage();
        guidesChanged();
      },
      setAuto(on) {
        state.settings.auto = !!on;
        recompute();
        applyAll();
        syncScaleControl();
      },
      setOverride(v) {
        state.settings.override = clampOverride(v);
        applyAll();
      },
      setDepthOrder(on) {
        state.settings.depthOrder = !!on;
        applyAll();
        panel.renderPanel();
        spriteSection.syncSpritePanel();
      },
      get depthOrdering() {
        return sizing.isDepthOrdering();
      },
      /** Sprite ids in draw order, back to front (only known sprites; no nulls). */
      drawOrder: () => scene.spriteDrawOrder(),
      startEyeTest: interaction.startEyeTest,
      finishEyeTest: interaction.finishEyeTest,
      profiles: () => clone(state.profiles),
    },
  };
}
