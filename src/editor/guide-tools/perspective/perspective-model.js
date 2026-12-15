/**
 * perspective-model.js: what the perspective tool knows about the current
 * stage: the backdrop frame, which guides apply and their solve, and each
 * character's stored height and head/feet markers.
 *
 * INDEX
 *   createPerspectiveModel   factory; returns the functions below
 *   canvasSize               stage canvas size in css px
 *   backdropKey              key of the current image backdrop (for its default guides)
 *   frame                    current frame (backdrop image covering the canvas, or the canvas)
 *   backdropDefault          valid default guides for a backdrop, saved or bundled
 *   effective                guides in force and where they come from
 *   solve                    solve the effective guides into state.solved
 *   solvedUsable             whether the solve gives sizes (absolute or relative)
 *   ownGuides                make the scene own its guides before an edit
 *   profileFor, setProfile   per-character-asset profile (height, markers)
 *   markers                  head/feet markers of a sprite (live while calibrating)
 *   heightInfo               real height used for a sprite and where it comes from
 */
import { solvePerspective } from "../../../guides/perspective.js";
import { imageFrame, stageFrame } from "../../../guides/backdrop-frame.js";
import { validGuideSet, guideElementsInFramePx } from "../../../guides/guide-elements.js";
import { characterMarkers, resolveHeight } from "../../../guides/auto-size.js";
import { PROFILES_KEY, writeJson, clone } from "./tool-state.js";

/** In: deps { scene, stageCanvas, state (tool-state.js), backdropPresets()? }.
 * Out: { canvasSize, backdropKey, frame, backdropDefault, effective, solve,
 *   solvedUsable, ownGuides, profileFor, setProfile, markers, heightInfo }.
 * Why: the panel, overlay, sizing and calibration all ask the same questions. */
export function createPerspectiveModel({ scene, stageCanvas, state, backdropPresets }) {
  /** In: none.
   * Out: { w, h } of the stage canvas (at least 1).
   * Why: guides and sizes are laid out in canvas css px. */
  function canvasSize() {
    return { w: stageCanvas.clientWidth || 1, h: stageCanvas.clientHeight || 1 };
  }

  /** In: none (scene background).
   * Out: "anime:<file>" for bundled backdrops, "file:<name>|<size>" for others, or null.
   * Why: default guides are remembered per backdrop picture. */
  function backdropKey() {
    if (scene.bgMode !== "image" || !scene.bgImageBlob) return null;
    const name = scene.bgImageBlob.name || "";
    const presets = backdropPresets ? backdropPresets() : [];
    if (name && presets.includes(name)) return `anime:${name}`;
    return `file:${name || "unnamed"}|${scene.bgImageBlob.size || 0}`;
  }

  /** In: none (canvas size, state.frameInfo, the scene's image adjustments).
   * Out: frame (see src/guides/backdrop-frame.js).
   * Why: guide points are stored relative to the picture, not the canvas, so they
   *   follow a moved, scaled or turned image backdrop (B-033; videos are not adjusted). */
  function frame() {
    const { w, h } = canvasSize();
    const info = state.frameInfo;
    if (info.url && info.ready) return imageFrame(w, h, info.w, info.h, scene.bgIsVideo ? null : scene.bgAdjust);
    return stageFrame(w, h);
  }

  /** In: backdrop key (defaults to the current one).
   * Out: the user's saved default guides, else the bundled ones, else null.
   * Why: a saved default overrides the bundled examples. */
  function backdropDefault(key = backdropKey()) {
    if (!key) return null;
    const saved = state.userBackdropGuides[key];
    const bundled = state.bundledBackdropGuides[key];
    return validGuideSet(saved) ? saved : validGuideSet(bundled) ? bundled : null;
  }

  /** In: none.
   * Out: { guides, source: "scene" | "backdrop" | "none" }.
   * Why: a scene's own guides win over its backdrop's default. */
  function effective() {
    if (state.settings.guides) return { guides: state.settings.guides, source: "scene" };
    const d = backdropDefault();
    if (d) return { guides: d, source: "backdrop" };
    return { guides: null, source: "none" };
  }

  /** In: none.
   * Out: no return value.
   * Why: every change of guides, backdrop or stage aspect needs a fresh solve.
   * Side effects / errors: sets state.solved. */
  function solve() {
    const { guides } = effective();
    const f = frame();
    if (!guides || !guides.elements.length) {
      state.solved = solvePerspective([], { w: f.W, h: f.H });
    } else {
      state.solved = solvePerspective(guideElementsInFramePx(guides.elements, f), { w: f.W, h: f.H });
    }
  }

  /** In: none.
   * Out: true when state.solved can size characters.
   * Why: "empty" and "insufficient" solves give no scale. */
  function solvedUsable() {
    return !!state.solved && (state.solved.status === "absolute" || state.solved.status === "relative");
  }

  /** In: none.
   * Out: the scene's own guide set (state.settings.guides), with its frame refreshed.
   * Why: editing a backdrop default must copy it into the scene first.
   * Side effects / errors: may set state.settings.guides. */
  function ownGuides() {
    const settings = state.settings;
    if (!settings.guides) {
      const d = backdropDefault();
      const f = frame();
      settings.guides = d ? clone(d) : { frame: { kind: f.kind, key: backdropKey(), w: f.W, h: f.H }, elements: [] };
    }
    const f = frame();
    settings.guides.frame = { kind: f.kind, key: backdropKey(), w: f.W, h: f.H };
    return settings.guides;
  }

  /** In: character asset id.
   * Out: its stored profile ({ heightCm?, head?, foot? }), or {}.
   * Why: real height and markers belong to the character in every scene. */
  function profileFor(characterId) {
    return state.profiles[characterId] || {};
  }

  /** In: character asset id, patch (null values remove fields).
   * Out: no return value.
   * Why: keep profiles minimal; an empty profile is dropped.
   * Side effects / errors: writes localStorage. */
  function setProfile(characterId, patch) {
    const next = { ...profileFor(characterId), ...patch };
    for (const k of Object.keys(next)) if (next[k] == null) delete next[k];
    if (Object.keys(next).length) state.profiles[characterId] = next;
    else delete state.profiles[characterId];
    writeJson(PROFILES_KEY, state.profiles);
  }

  /** In: sprite.
   * Out: { head, foot } fractions of its box.
   * Why: while this sprite is being calibrated the live markers apply. */
  function markers(sprite) {
    const cal = state.calibrating;
    if (cal && cal.spriteId === sprite.id) return { head: cal.head, foot: cal.foot };
    const p = profileFor(sprite.characterId);
    return characterMarkers(p.head, p.foot);
  }

  /** In: sprite.
   * Out: { cm, from: "sprite" | "character" | "scene" }.
   * Why: the sprite's own height wins, then its character's, then the scene default. */
  function heightInfo(sprite) {
    return resolveHeight(sprite.heightCm, profileFor(sprite.characterId).heightCm, state.settings.defaultHeightCm);
  }

  return { canvasSize, backdropKey, frame, backdropDefault, effective, solve, solvedUsable, ownGuides, profileFor, setProfile, markers, heightInfo };
}
