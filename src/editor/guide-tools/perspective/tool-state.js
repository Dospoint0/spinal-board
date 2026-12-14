/**
 * tool-state.js: the perspective tool's shared state object and the
 * localStorage preferences it starts from.
 *
 * INDEX
 *   UNITS_KEY, PROFILES_KEY, BACKDROP_GUIDES_KEY, KEEP_VISIBLE_KEY   localStorage keys
 *   readJson           read a JSON value from localStorage, with a fallback
 *   writeJson          write a JSON value to localStorage (warns on failure)
 *   clone              deep copy of plain JSON data
 *   createToolState    the tool's state for a scene
 *
 * NOTES
 *   Every file of the tool reads and writes the same state object; fields
 *   are listed on createToolState. Per-scene settings live on
 *   scene.perspective (state.settings is the same object).
 */
import { normaliseSettings } from "../../../guides/guide-settings.js";

export const UNITS_KEY = "spinalBoard.units";
export const PROFILES_KEY = "spinalBoard.characterProfiles";
export const BACKDROP_GUIDES_KEY = "spinalBoard.backdropGuides";
export const KEEP_VISIBLE_KEY = "spinalBoard.guidesVisible";

/** In: localStorage key, fallback value.
 * Out: the parsed value, or fallback when missing or unreadable.
 * Why: storage may be full, disabled or hold stale data; the tool must still open. */
export function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

/** In: localStorage key, JSON-serialisable value.
 * Out: no return value.
 * Why: a failed save (quota) must not break editing.
 * Side effects / errors: writes localStorage; logs a warning on failure. */
export function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn(`cannot save ${key}:`, err);
  }
}

/** In: plain JSON data (or null/undefined).
 * Out: a deep copy (null/undefined as is).
 * Why: guide sets are shared between scene, backdrop defaults and test hooks;
 *   copies keep an edit in one from changing the others. */
export function clone(v) {
  return v == null ? v : JSON.parse(JSON.stringify(v));
}

/** In: scene (SceneController).
 * Out: state { settings, units, profiles, userBackdropGuides, bundledBackdropGuides,
 *   keepVisible, frameInfo, solved, panelOpen, placing, eyeTest, calibrating, mouse }.
 * Why: one object shared by the tool's files instead of closure variables.
 * Side effects / errors: normalises scene.perspective in place (state.settings). */
export function createToolState(scene) {
  const settings = normaliseSettings(scene.perspective);
  scene.perspective = settings;
  return {
    settings,
    units: readJson(UNITS_KEY, "imperial") === "metric" ? "metric" : "imperial",
    profiles: readJson(PROFILES_KEY, {}) || {}, // per character asset: heightCm, head, foot
    userBackdropGuides: readJson(BACKDROP_GUIDES_KEY, {}) || {},
    bundledBackdropGuides: {},
    keepVisible: readJson(KEEP_VISIBLE_KEY, false) === true,
    frameInfo: { url: null, w: 0, h: 0, ready: false }, // natural size of the image backdrop
    solved: null, // solvePerspective result for the effective guides
    panelOpen: false,
    placing: null, // { kind, points: [{u,v}], replaceId }
    eyeTest: null, // { spriteId, heightCm }
    calibrating: null, // { spriteId, head, foot }
    mouse: null, // canvas px of the pointer over the stage
  };
}
