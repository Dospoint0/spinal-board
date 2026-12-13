/**
 * perspective-ui.js — the editor's Perspective tool.
 *
 *  - A floating "Perspective" panel (footer button) where guides are added:
 *    side lines (8 points), height posts (the 4-point mode is two posts),
 *    ground rectangles (optional real size) and eye-test references (a placed
 *    character of known height, sized by eye).
 *  - An SVG overlay on the stage that draws the guides, the solved horizon
 *    and a height ruler under the mouse; guide points are draggable.
 *  - Character auto-sizing: every sprite's height follows where its feet are
 *    on the ground, × its character scale (0.1–2, with pose labels) × the
 *    scene-wide override (0.25–4×).
 *  - Depth layering (optional, per scene): within each user layer, sprites
 *    are drawn back to front by how near the camera their feet stand, so a
 *    character walking toward the viewer passes in front of the others.
 *
 * INDEX (by concern)
 *   newScenePerspective, normaliseSettings, validGuideSet   store guide settings safely
 *   frame, effective, recompute                             resolve and solve active guides
 *   applyAuto, applyAll, applyDepthOrder                     size and stack sprites
 *   setCharScale, syncScaleControl                          map sizing to the inspector
 *   renderPanel, renderOverlay, syncSpritePanel             display guide controls
 *   onSceneLoaded, onStageResize, initPerspective           attach to the editor lifecycle
 *
 * Storage
 *  - Per scene (scene.perspective, saved with the scene): own guides (or null
 *    = use the backdrop's default guides), auto on/off, override, default
 *    character height, relative-scale anchor.
 *  - Per backdrop (localStorage, plus bundled defaults from
 *    assets/examples/examples.json): default guides for an image backdrop.
 *  - Per character asset (localStorage): real height and head/feet markers.
 *  - Per sprite (saved with the scene): character scale and a height
 *    override.
 *
 * Guide points are stored normalised to the backdrop image (u, v in 0..1 of
 * its natural size) so they stay glued to the picture however the stage is
 * resized (the backdrop is drawn with background-size: cover). Without an
 * image they are fractions of the canvas.
 */
import {
  solvePerspective,
  poseLabel,
  formatHeight,
  formatLength,
  cmToFtIn,
  ftInToCm,
  clampCharScale,
  clampOverride,
  DEFAULT_GUIDE_HEIGHT_CM,
  DEFAULT_CHARACTER_HEIGHT_CM,
  CHAR_SCALE_MAX,
  OVERRIDE_MIN,
  OVERRIDE_MAX,
} from "../guides/perspective.js";

const UNITS_KEY = "spinalBoard.units";
const PROFILES_KEY = "spinalBoard.characterProfiles";
const BACKDROP_GUIDES_KEY = "spinalBoard.backdropGuides";
const KEEP_VISIBLE_KEY = "spinalBoard.guidesVisible";
const SVG_NS = "http://www.w3.org/2000/svg";

const readJson = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};
const writeJson = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn(`cannot save ${key}:`, err);
  }
};
const clone = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));
const uid = (p) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

/** Defaults for a brand-new scene (auto-sizing on, depth layering off). */
export function newScenePerspective() {
  return { guides: null, auto: true, depthOrder: false, override: 1, defaultHeightCm: DEFAULT_CHARACTER_HEIGHT_CM, relK: null };
}

/** Normalise a saved scene.perspective. Scenes saved before this feature
 *  (no field) start with auto-sizing OFF so nothing they contain resizes. */
export function normaliseSettings(p) {
  if (!p || typeof p !== "object") return { ...newScenePerspective(), auto: false };
  const positive = (n) => Number.isFinite(n) && n > 0;
  return {
    guides: validGuideSet(p.guides) ? p.guides : null,
    auto: p.auto !== false,
    depthOrder: p.depthOrder === true,
    override: clampOverride(p.override ?? 1),
    defaultHeightCm: positive(p.defaultHeightCm) ? p.defaultHeightCm : DEFAULT_CHARACTER_HEIGHT_CM,
    relK: positive(p.relK) ? p.relK : null,
  };
}

/* ------------------------------------------------------------------ *
 * Placement recipes
 * ------------------------------------------------------------------ */

const RECIPES = {
  "side-left": {
    title: "Left side lines",
    steps: [
      "LEFT side, bottom line: click a point where the boundary meets the ground (e.g. the foot of the wall or the curb), near you.",
      "LEFT side, bottom line: click a second point farther along the same edge.",
      "LEFT side, top line: click a point on the same boundary at the guide height (6 ft unless you change it) above the ground.",
      "LEFT side, top line: click a second point at that height, farther along.",
    ],
  },
  "side-right": {
    title: "Right side lines",
    steps: [
      "RIGHT side, bottom line: click a point where the boundary meets the ground (e.g. the foot of the wall or the curb), near you.",
      "RIGHT side, bottom line: click a second point farther along the same edge.",
      "RIGHT side, top line: click a point on the same boundary at the guide height (6 ft unless you change it) above the ground.",
      "RIGHT side, top line: click a second point at that height, farther along.",
    ],
  },
  post: {
    title: "Height post",
    steps: [
      "Height post: click where something of known height touches the ground (default 6 ft).",
      "Height post: click its top, straight above.",
    ],
  },
  "two-posts": {
    title: "Two 6 ft posts",
    steps: [
      "Post 1 (e.g. left side): click the ground point.",
      "Post 1: click the point 6 ft straight above it.",
      "Post 2 (e.g. right side, nearer or farther away): click the ground point.",
      "Post 2: click the point 6 ft straight above it.",
    ],
  },
  rect: {
    title: "Ground rectangle",
    steps: [
      "Ground rectangle (e.g. a pool or a rug): click corner 1 on the ground.",
      "Click corner 2 (along one side — this side is the width).",
      "Click corner 3 (going around the shape).",
      "Click corner 4.",
    ],
  },
};

function elementFromPoints(kind, pts) {
  if (kind === "side-left" || kind === "side-right") {
    return [{ id: uid("side"), type: "side", side: kind === "side-left" ? "left" : "right", bottom: [pts[0], pts[1]], top: [pts[2], pts[3]], heightCm: DEFAULT_GUIDE_HEIGHT_CM }];
  }
  if (kind === "post") return [{ id: uid("post"), type: "post", foot: pts[0], head: pts[1], heightCm: DEFAULT_GUIDE_HEIGHT_CM }];
  if (kind === "two-posts") {
    const pairId = uid("pair");
    return [
      { id: uid("post"), type: "post", pairId, foot: pts[0], head: pts[1], heightCm: DEFAULT_GUIDE_HEIGHT_CM },
      { id: uid("post"), type: "post", pairId, foot: pts[2], head: pts[3], heightCm: DEFAULT_GUIDE_HEIGHT_CM },
    ];
  }
  if (kind === "rect") return [{ id: uid("rect"), type: "rect", corners: pts.slice(0, 4), widthCm: null, lengthCm: null }];
  return [];
}

const POINT_PATHS = {
  side: ["bottom.0", "bottom.1", "top.0", "top.1"],
  post: ["foot", "head"],
  rect: ["corners.0", "corners.1", "corners.2", "corners.3"],
};

export function validGuideSet(guides) {
  if (!Array.isArray(guides?.elements) || guides.elements.length > 256) return false;
  const ids = new Set();
  return guides.elements.every((el) => {
    if (typeof el?.id !== "string" || ids.has(el.id) || !Object.hasOwn(POINT_PATHS, el.type)) return false;
    ids.add(el.id);
    if (el.type === "side" && !(el.bottom?.length === 2 && Array.isArray(el.bottom) && el.top?.length === 2 && Array.isArray(el.top))) return false;
    if (el.type === "rect" && !(el.corners?.length === 4 && Array.isArray(el.corners))) return false;
    return POINT_PATHS[el.type].every((path) => {
      const p = getPath(el, path);
      return Number.isFinite(p?.u) && Number.isFinite(p?.v);
    });
  });
}

function getPath(el, path) {
  const [k, i] = path.split(".");
  return i == null ? el[k] : el[k]?.[Number(i)];
}
function setPath(el, path, value) {
  const [k, i] = path.split(".");
  if (i == null) el[k] = value;
  else el[k][Number(i)] = value;
}

function elementTitle(el) {
  if (el.type === "side") return el.side === "right" ? "Right side lines" : "Left side lines";
  if (el.type === "post") return el.eyeTest ? `Eye test: ${el.label || "character"}` : "Height post";
  if (el.type === "rect") return "Ground rectangle";
  return el.type;
}

/* ------------------------------------------------------------------ *
 * Main entry
 * ------------------------------------------------------------------ */

/**
 * @param {object} ctx
 * @param {import("../runtime/scene.js").SceneController} ctx.scene
 * @param {HTMLElement} ctx.stage
 * @param {HTMLCanvasElement} ctx.stageCanvas
 * @param {HTMLElement} ctx.statusEl
 * @param {HTMLElement} ctx.footerAnchor  element the footer button goes before
 * @param {HTMLElement} ctx.panelAnchor   settings-panel section the sprite section goes after
 * @param {(scale:number, options?:object) => void} ctx.renderScale
 * @param {() => any} ctx.getActiveSprite
 * @param {(sprite:any) => void} ctx.pinSprite
 * @param {() => void} ctx.updateEditOverlays
 * @param {Map} ctx.charactersById
 * @param {(name:string) => void} [ctx.playSound]
 */
export function initPerspective(ctx) {
  const { scene, stage, stageCanvas, statusEl, charactersById } = ctx;
  const playSound = ctx.playSound || (() => {});

  let settings = normaliseSettings(scene.perspective);
  scene.perspective = settings;
  let units = readJson(UNITS_KEY, "imperial") === "metric" ? "metric" : "imperial";
  let profiles = readJson(PROFILES_KEY, {}) || {};
  let userBackdropGuides = readJson(BACKDROP_GUIDES_KEY, {}) || {};
  let bundledBackdropGuides = {};
  let keepVisible = readJson(KEEP_VISIBLE_KEY, false) === true;

  let frameInfo = { url: null, w: 0, h: 0, ready: false };
  let solved = null; // solvePerspective result for the effective guides
  let panelOpen = false;
  let placing = null; // { kind, points: [{u,v}], mouse }
  let eyeTest = null; // { spriteId, heightCm }
  let calibrating = null; // { spriteId, head, foot }
  let dragHandle = null; // { elId, path } | { calib: "head"|"foot" }
  let mouse = null; // canvas px of the pointer over the stage

  /* ---------------- frame (backdrop image <-> canvas) ---------------- */

  function canvasSize() {
    return { w: stageCanvas.clientWidth || 1, h: stageCanvas.clientHeight || 1 };
  }

  function backdropKey() {
    if (scene.bgMode !== "image" || !scene.bgImageBlob) return null;
    const name = scene.bgImageBlob.name || "";
    const presets = ctx.backdropPresets ? ctx.backdropPresets() : [];
    if (name && presets.includes(name)) return `anime:${name}`;
    return `file:${name || "unnamed"}|${scene.bgImageBlob.size || 0}`;
  }

  function backdropLabel(key) {
    if (!key) return "";
    if (key.startsWith("anime:")) return key.slice(6).replace(/^bg-/, "").replace(/\.[a-z0-9]+$/i, "").replace(/[-_]/g, " ");
    return key.slice(5).split("|")[0];
  }

  /** Track the natural size of the current image/video backdrop. */
  function refreshFrameInfo() {
    const url = scene.bgMode === "image" ? scene.bgImageUrl : null;
    if (url === frameInfo.url) return;
    frameInfo = { url, w: 0, h: 0, ready: !url };
    if (!url) {
      recompute();
      return;
    }
    const done = (w, h) => {
      if (frameInfo.url !== url) return;
      frameInfo = { url, w, h, ready: w > 0 && h > 0 };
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

  /** Frame dims and the cover transform frame px -> canvas px. */
  function frame() {
    const { w, h } = canvasSize();
    if (frameInfo.url && frameInfo.ready) {
      const s = Math.max(w / frameInfo.w, h / frameInfo.h);
      return { kind: "image", W: frameInfo.w, H: frameInfo.h, s, ox: (w - frameInfo.w * s) / 2, oy: (h - frameInfo.h * s) / 2 };
    }
    return { kind: "stage", W: w, H: h, s: 1, ox: 0, oy: 0 };
  }
  const uvToCanvas = (p, f = frame()) => ({ x: p.u * f.W * f.s + f.ox, y: p.v * f.H * f.s + f.oy });
  const canvasToUv = (x, y, f = frame()) => ({ u: (x - f.ox) / (f.s * f.W), v: (y - f.oy) / (f.s * f.H) });
  const uvToFrame = (p, f = frame()) => ({ x: p.u * f.W, y: p.v * f.H });
  const canvasToFrame = (x, y, f = frame()) => ({ x: (x - f.ox) / f.s, y: (y - f.oy) / f.s });

  /* ---------------- guides: effective + solve ---------------- */

  function backdropDefault(key = backdropKey()) {
    if (!key) return null;
    const saved = userBackdropGuides[key];
    const bundled = bundledBackdropGuides[key];
    return validGuideSet(saved) ? saved : validGuideSet(bundled) ? bundled : null;
  }

  function effective() {
    if (settings.guides) return { guides: settings.guides, source: "scene" };
    const d = backdropDefault();
    if (d) return { guides: d, source: "backdrop" };
    return { guides: null, source: "none" };
  }

  function recompute() {
    const { guides } = effective();
    const f = frame();
    if (!guides || !guides.elements.length) {
      solved = solvePerspective([], { w: f.W, h: f.H });
    } else {
      const els = guides.elements.map((el) => {
        const out = { ...el };
        for (const path of POINT_PATHS[el.type] || []) {
          const p = getPath(el, path);
          if (!p) continue;
          const [k, i] = path.split(".");
          if (i == null) out[k] = uvToFrame(p, f);
          else {
            if (out[k] === el[k]) out[k] = [...el[k]];
            out[k][Number(i)] = uvToFrame(p, f);
          }
        }
        return out;
      });
      solved = solvePerspective(els, { w: f.W, h: f.H });
    }
    renderPanel();
    renderOverlay();
    syncSpritePanel();
  }

  /** Make the scene own its guides (copying the backdrop default) before an edit. */
  function ownGuides() {
    if (!settings.guides) {
      const d = backdropDefault();
      const f = frame();
      settings.guides = d
        ? clone(d)
        : { frame: { kind: f.kind, key: backdropKey(), w: f.W, h: f.H }, elements: [] };
    }
    const f = frame();
    settings.guides.frame = { kind: f.kind, key: backdropKey(), w: f.W, h: f.H };
    return settings.guides;
  }

  function guidesChanged() {
    recompute();
    applyAll();
  }

  /* ---------------- per-asset profiles ---------------- */

  const profileFor = (characterId) => profiles[characterId] || {};
  function setProfile(characterId, patch) {
    const next = { ...profileFor(characterId), ...patch };
    for (const k of Object.keys(next)) if (next[k] == null) delete next[k];
    if (Object.keys(next).length) profiles[characterId] = next;
    else delete profiles[characterId];
    writeJson(PROFILES_KEY, profiles);
  }
  function markers(sprite) {
    if (calibrating && calibrating.spriteId === sprite.id) return { head: calibrating.head, foot: calibrating.foot };
    const p = profileFor(sprite.characterId);
    const head = Number.isFinite(p.head) ? p.head : 0;
    const foot = Number.isFinite(p.foot) ? p.foot : 1;
    return foot - head > 0.05 ? { head, foot } : { head: 0, foot: 1 };
  }
  function heightInfo(sprite) {
    if (Number(sprite.heightCm) > 0) return { cm: Number(sprite.heightCm), from: "sprite" };
    const p = profileFor(sprite.characterId);
    if (Number(p.heightCm) > 0) return { cm: Number(p.heightCm), from: "character" };
    return { cm: settings.defaultHeightCm, from: "scene" };
  }

  /* ---------------- auto-sizing ---------------- */

  const solvedUsable = () => !!solved && (solved.status === "absolute" || solved.status === "relative");
  const isActive = () => settings.auto && solvedUsable() && (!frameInfo.url || frameInfo.ready);

  /** True when the perspective owns this sprite's size (manual size
   *  controls then edit its character scale instead). */
  function isAutoFor(sprite) {
    if (!sprite || !isActive()) return false;
    if (eyeTest && eyeTest.spriteId === sprite.id) return false;
    if (calibrating && calibrating.spriteId === sprite.id) return false;
    return true;
  }

  /** In: sprite and the current solved perspective.
   * Out: whether the sprite's layout or relative calibration changed.
   * Why: depth-based resizing uses the ground anchor without discarding manual scale. */
  function applyAuto(sprite) {
    if (!isAutoFor(sprite)) {
      sprite.perspInvalid = false;
      if (!settings.auto || eyeTest?.spriteId === sprite.id) sprite.groundAnchor = null;
      return false;
    }
    const cfg = sprite.model.layoutConfig;
    if (!cfg || cfg.fw == null || cfg.fh == null) return false; // not fitted yet
    const { w, h } = canvasSize();
    const r = sprite.model.modelRect(w, h);
    if (!r) return false;
    const boxH = r.bottom - r.top;
    if (!(boxH > 0)) return false;
    const { head, foot } = markers(sprite);
    const f = frame();
    const key = backdropKey();
    if (!sprite.groundAnchor || sprite.groundAnchor.key !== key) {
      sprite.groundAnchor = { ...canvasToUv((r.left + r.right) / 2, r.top + foot * boxH, f), key };
    }
    const { x: footX, y: footY } = uvToCanvas(sprite.groundAnchor, f);
    const fp = uvToFrame(sprite.groundAnchor, f);
    const hm = heightInfo(sprite).cm / 100;
    const charScale = clampCharScale(sprite.charScale ?? 1);
    const relative = solved.status === "relative";
    let ppm = solved.pxPerMeter(fp.x, fp.y, 1);
    sprite.perspInvalid = !(ppm > 0 && Number.isFinite(ppm));
    let newBoxH = boxH;
    let anchored = false;
    if (!sprite.perspInvalid) {
      if (relative) {
        if (!(settings.relK > 0)) {
          // First character on relative guides: its current size sets the scale.
          settings.relK = boxH * (foot - head) / (f.s * ppm * hm * charScale * settings.override);
          anchored = true;
        }
        ppm *= settings.relK;
      }
      const charPx = ppm * hm * charScale * settings.override * f.s;
      const aspect = (r.right - r.left) / boxH;
      newBoxH = Math.min(h * 5, Math.max(1, 1 / aspect, charPx / (foot - head)));
    }
    const cx = footX / w;
    const x = sprite.model.mirror ? 1 - cx : cx;
    const y = (footY + (0.5 - foot) * newBoxH) / h;
    const k = newBoxH / boxH;
    const moved = Math.abs(x - cfg.x) > 1e-6 || Math.abs(y - cfg.y) > 1e-6;
    const resized = Math.abs(k - 1) > 1e-4;
    if (resized) {
      const scale = cfg.scale || 1;
      cfg.fw = (r.right - r.left) * k / (w * scale);
      cfg.fh = newBoxH / (h * scale);
    }
    cfg.x = x;
    cfg.y = y;
    return moved || resized || anchored;
  }

  /** Canvas px of a sprite's feet (bottom of its box, or its feet marker). */
  function footOf(sprite) {
    const { w, h } = canvasSize();
    const r = sprite.model.modelRect(w, h);
    if (!r) return null;
    const { foot } = markers(sprite);
    return { x: (r.left + r.right) / 2, y: r.top + foot * (r.bottom - r.top) };
  }

  /** Move a sprite so its feet stand at canvas (x, y), then size it for
   *  that spot. Used when dragging / nudging auto-sized sprites. */
  function placeFeet(sprite, x, y) {
    sprite.groundAnchor = { ...canvasToUv(x, y), key: backdropKey() };
    applyAll({ only: sprite, persist: false });
  }

  /* ---------------- depth layering ---------------- */

  /** Depth layering needs solved guides (auto-sizing itself may be off). */
  const isDepthOrdering = () => settings.depthOrder && solvedUsable() && (!frameInfo.url || frameInfo.ready);

  /** How near the camera a sprite stands: frame px per metre of height at its
   *  feet (bigger = nearer; exact for tilted horizons too, where image y alone
   *  would be wrong). Feet above the horizon count as farthest away. */
  function nearness(sprite, f) {
    let p = null;
    if (isAutoFor(sprite) && sprite.groundAnchor && sprite.groundAnchor.key === backdropKey()) {
      p = uvToFrame(sprite.groundAnchor, f);
    } else {
      const foot = footOf(sprite);
      if (foot) p = canvasToFrame(foot.x, foot.y, f);
    }
    if (!p) return { ppm: -Infinity, y: -Infinity };
    const ppm = solved.pxPerMeter(p.x, p.y, 1);
    return { ppm: ppm > 0 && Number.isFinite(ppm) ? ppm : -Infinity, y: p.y };
  }

  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  /** Nearness compare with a small tolerance so float noise between sprites
   *  standing on the same ground line cannot flip their order. */
  const cmpNear = (a, b) => {
    if (a === b) return 0;
    if (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) <= 1e-6 * Math.max(Math.abs(a), Math.abs(b))) return 0;
    return cmp(a, b);
  };

  /**
   * Re-stack sprites back to front by nearness, keeping the user's layers as
   * hard groups (a far sprite in a higher layer still draws above a near one
   * in a lower layer). Stable: ties keep their current order. Returns true
   * when the draw order changed.
   */
  function applyDepthOrder() {
    if (!isDepthOrdering()) return false;
    const renderer = scene.stageRenderer;
    const order = renderer.drawOrder();
    if (order.length < 2) return false;
    const layerIndex = new Map(scene.layers.map((l, i) => [l.id, i]));
    const f = frame();
    const keyed = order.map((model, i) => {
      const sprite = scene.findSpriteByModel(model);
      const n = sprite ? nearness(sprite, f) : { ppm: -Infinity, y: -Infinity };
      return { model, i, layer: layerIndex.has(model.layer) ? layerIndex.get(model.layer) : Infinity, ...n };
    });
    keyed.sort((a, b) => cmp(a.layer, b.layer) || cmpNear(a.ppm, b.ppm) || cmpNear(a.y, b.y) || a.i - b.i);
    if (keyed.every((k, i) => k.model === order[i])) return false;
    renderer.setDrawOrder(keyed.map((k) => k.model));
    return true;
  }

  function applyAll({ persist = true, only = null } = {}) {
    let changed = false;
    for (const sprite of scene.sprites.values()) {
      if (only && sprite !== only) continue;
      const was = sprite.perspInvalid;
      if (applyAuto(sprite)) changed = true;
      if (was !== sprite.perspInvalid) changed = true;
    }
    if (changed) {
      scene.stageRenderer.resize();
      ctx.updateEditOverlays();
    }
    // Any move or resize can change who stands in front (always checked:
    // `only` limits resizing, not the stacking of the whole stage).
    const reordered = applyDepthOrder();
    if ((changed || reordered) && persist) scene.persistStage();
    syncScaleControl();
    syncSpritePanel();
    return changed;
  }

  function setCharScale(sprite, v, { persist = true } = {}) {
    sprite.charScale = clampCharScale(v);
    applyAll({ persist, only: sprite });
    syncScaleControl(sprite);
    if (persist) scene.persistStage();
  }

  /* ---------------- scale control (Transform › Scale) ---------------- */

  /** In: sprite to represent; defaults to the current selection.
   * Out: true when auto-sizing owns the scale; refreshes the transform control.
   * Why: perspective scale has a different range and a pose description. */
  function syncScaleControl(sprite = ctx.getActiveSprite()) {
    if (!sprite) return false;
    if (isAutoFor(sprite)) {
      const s = clampCharScale(sprite.charScale ?? 1);
      ctx.renderScale(s, {
        max: CHAR_SCALE_MAX,
        title: "Character scale (0.1–2×) — auto-sized by the perspective guides",
        pose: poseLabel(s),
      });
      return true;
    }
    ctx.renderScale(sprite.model.layoutConfig?.scale ?? 1);
    return false;
  }

  /* ---------------- DOM: footer button + floating panel ---------------- */

  const h = (tag, props = {}, ...kids) => {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v == null) continue;
      if (k === "class") el.className = v;
      else if (k === "text") el.textContent = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k in el && typeof v !== "string") el[k] = v;
      else el.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid != null) el.append(kid);
    return el;
  };

  const toggleBtn = h("button", {
    id: "perspective-btn",
    type: "button",
    class: "toggle-btn",
    title: "Perspective guides: mark the ground and heights so characters size themselves by where they stand [P]",
    text: "Perspective",
    onclick: (ev) => {
      ev.stopPropagation();
      setPanelOpen(!panelOpen);
    },
  });
  ctx.footerAnchor.parentNode.insertBefore(toggleBtn, ctx.footerAnchor);

  const panel = h("div", { id: "perspective-panel", class: "persp-panel hidden", role: "dialog", "aria-label": "Perspective guides" });
  stage.appendChild(panel);
  for (const type of ["pointerdown", "click", "wheel"]) panel.addEventListener(type, (ev) => ev.stopPropagation());

  const svg = document.createElementNS(SVG_NS, "svg");
  svg.id = "perspective-overlay";
  svg.classList.add("persp-overlay", "hidden");
  stage.appendChild(svg);

  /** Drag the panel by its header (it may cover the spot you need to mark). */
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

  function setPanelOpen(open) {
    panelOpen = !!open;
    panel.classList.toggle("hidden", !panelOpen);
    toggleBtn.classList.toggle("active", panelOpen);
    if (!panelOpen) {
      cancelPlacing();
      endEyeTest();
      endCalibration(false);
    }
    renderPanel();
    renderOverlay();
  }

  /** Height entry: ft + in, or cm. `onCommit(cm|null)`; empty clears when allowed. */
  function heightField({ cm, placeholderCm, allowEmpty = false, onCommit, title }) {
    const wrap = h("span", { class: "persp-height", title });
    const commit = (v) => {
      if (v == null) {
        if (allowEmpty) onCommit(null);
        return;
      }
      if (v > 10 && v < 1500) onCommit(v);
    };
    if (units === "metric") {
      const input = h("input", { type: "number", min: "10", max: "1500", step: "1", class: "persp-num", value: cm ? String(Math.round(cm)) : "", placeholder: placeholderCm ? String(Math.round(placeholderCm)) : "" });
      input.addEventListener("change", () => commit(input.value === "" ? null : Number(input.value)));
      wrap.append(input, h("span", { class: "persp-unit", text: "cm" }));
    } else {
      const v = cm ? cmToFtIn(cm) : null;
      const ph = placeholderCm ? cmToFtIn(placeholderCm) : null;
      const ft = h("input", { type: "number", min: "0", max: "49", step: "1", class: "persp-num", value: v ? String(v.ft) : "", placeholder: ph ? String(ph.ft) : "" });
      const inch = h("input", { type: "number", min: "0", max: "11.5", step: "0.5", class: "persp-num", value: v ? String(v.inch) : "", placeholder: ph ? String(ph.inch) : "" });
      const onChange = () => {
        if (ft.value === "" && inch.value === "") return commit(null);
        commit(ftInToCm(ft.value || 0, inch.value || 0));
      };
      ft.addEventListener("change", onChange);
      inch.addEventListener("change", onChange);
      wrap.append(ft, h("span", { class: "persp-unit", text: "ft" }), inch, h("span", { class: "persp-unit", text: "in" }));
    }
    return wrap;
  }

  function statusLine() {
    if (!solved) return { cls: "", text: "" };
    if (!settings.auto) return { cls: "off", text: "Auto-size is off for this scene." };
    if (frameInfo.url && !frameInfo.ready) return { cls: "", text: "Loading backdrop…" };
    switch (solved.status) {
      case "empty":
        return { cls: "", text: "No guides yet. Add one below." };
      case "insufficient":
        return { cls: "bad", text: `Not solved yet: ${solved.needs}` };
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

  function renderPanel() {
    if (!panelOpen) return;
    const { guides, source } = effective();
    const key = backdropKey();
    const st = statusLine();
    panel.replaceChildren();

    const header = h(
      "div",
      { class: "persp-header", title: "Drag to move the panel", onpointerdown: startPanelMove },
      h("span", { class: "persp-title", text: "Perspective" }),
      h("button", { type: "button", class: "persp-close", title: "Close (guides hide unless kept visible)", text: "✕", onclick: () => setPanelOpen(false) })
    );
    panel.append(header);
    panel.append(h("div", { class: `persp-status ${st.cls}`, role: "status", id: "persp-status" }, st.text));
    if (solved && solved.needs && (solved.status === "absolute" || solved.status === "relative")) {
      panel.append(h("div", { class: "persp-hint", text: solved.needs }));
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

    if (placing) {
      const recipe = RECIPES[placing.kind];
      panel.append(
        h(
          "div",
          { class: "persp-placing" },
          h("div", { class: "persp-step", text: `${recipe.title} — step ${placing.points.length + 1} of ${recipe.steps.length}` }),
          h("div", { class: "persp-step-text", id: "persp-step-text", text: recipe.steps[placing.points.length] }),
          h("button", { type: "button", text: "Cancel (Esc)", onclick: cancelPlacing })
        )
      );
      return;
    }

    if (eyeTest) {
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
            heightField({ cm: eyeTest.heightCm, onCommit: (v) => (eyeTest.heightCm = v), title: "How tall this character really is" })
          ),
          h(
            "div",
            { class: "persp-actions" },
            h("button", { type: "button", id: "persp-eyetest-use", text: "Use as reference", onclick: finishEyeTest }),
            h("button", { type: "button", text: "Cancel", onclick: () => endEyeTest() })
          )
        )
      );
      return;
    }

    if (calibrating) {
      panel.append(
        h(
          "div",
          { class: "persp-placing" },
          h("div", { class: "persp-step", text: "Head & feet markers" }),
          h("div", { class: "persp-step-text", text: "Drag the two lines on the character: HEAD to the top of the head, FEET to the soles. Saved for this character in every scene." }),
          h(
            "div",
            { class: "persp-actions" },
            h("button", { type: "button", id: "persp-calib-done", text: "Done", onclick: () => endCalibration(true) }),
            h("button", { type: "button", text: "Cancel", onclick: () => endCalibration(false) })
          )
        )
      );
      return;
    }

    // Scene settings.
    const autoBox = h("input", { type: "checkbox", id: "persp-auto", checked: settings.auto });
    autoBox.addEventListener("change", () => {
      settings.auto = autoBox.checked;
      scene.persistStage();
      recompute();
      applyAll();
      syncScaleControl();
    });
    const unitsBtn = h("button", {
      type: "button",
      class: "persp-units",
      title: "Switch height units",
      text: units === "metric" ? "Units: cm" : "Units: ft/in",
      onclick: () => {
        units = units === "metric" ? "imperial" : "metric";
        writeJson(UNITS_KEY, units);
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

    const depthBox = h("input", { type: "checkbox", id: "persp-depth", checked: settings.depthOrder });
    depthBox.addEventListener("change", () => {
      settings.depthOrder = depthBox.checked;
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
    if (settings.depthOrder && !isDepthOrdering()) {
      panel.append(h("div", { class: "persp-hint warn", id: "persp-depth-hint", text: "Depth layering starts once the guides are solved." }));
    }

    const ov = h("input", { type: "range", id: "persp-override", min: String(OVERRIDE_MIN), max: String(OVERRIDE_MAX), step: "0.05", value: String(settings.override), title: "Overall size of every auto-sized character in this scene (0.25–4×)" });
    const ovOut = h("output", { text: `${settings.override.toFixed(2)}×` });
    ov.addEventListener("input", () => {
      settings.override = clampOverride(ov.value);
      ovOut.textContent = `${settings.override.toFixed(2)}×`;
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
          cm: settings.defaultHeightCm,
          title: "Height of characters with no height of their own",
          onCommit: (v) => {
            settings.defaultHeightCm = v;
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

    const visBox = h("input", { type: "checkbox", id: "persp-visible", checked: keepVisible });
    visBox.addEventListener("change", () => {
      keepVisible = visBox.checked;
      writeJson(KEEP_VISIBLE_KEY, keepVisible);
      renderOverlay();
    });
    panel.append(h("label", { class: "persp-check" }, visBox, h("span", { text: "Show guides when this panel is closed" })));

    // Add buttons.
    const addBtn = (kind, label, title) =>
      h("button", { type: "button", "data-add": kind, title, text: label, onclick: () => startPlacing(kind) });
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
          title: "Use a character of known height, sized by eye, as a height reference",
          text: "Eye test…",
          onclick: startEyeTest,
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
          title: "Every scene using this backdrop gets these guides unless it has its own",
          text: "Save as backdrop default",
          onclick: () => {
            userBackdropGuides[key] = clone(settings.guides);
            writeJson(BACKDROP_GUIDES_KEY, userBackdropGuides);
            statusEl.textContent = "Saved as the backdrop's default guides";
            renderPanel();
          },
        })
      );
    }
    if (key && settings.guides && backdropDefault(key)) {
      actions.append(
        h("button", {
          type: "button",
          id: "persp-revert-default",
          title: "Drop this scene's own guides and use the backdrop's default",
          text: "Use backdrop default",
          onclick: () => {
            settings.guides = null;
            scene.persistStage();
            guidesChanged();
          },
        })
      );
    }
    if (key && userBackdropGuides[key] && source === "backdrop") {
      actions.append(
        h("button", {
          type: "button",
          title: "Forget the default you saved for this backdrop",
          text: "Forget saved default",
          onclick: () => {
            delete userBackdropGuides[key];
            writeJson(BACKDROP_GUIDES_KEY, userBackdropGuides);
            guidesChanged();
          },
        })
      );
    }
    if (solved?.status === "relative" && settings.relK) {
      actions.append(
        h("button", {
          type: "button",
          id: "persp-reanchor",
          title: "Make the selected character's current size its standing (1×) size; every other character follows",
          text: "Set scale from selected",
          onclick: () => {
            const active = ctx.getActiveSprite();
            if (!active) {
              statusEl.textContent = "Select a character first: size it with the Scale slider, then press this.";
              return;
            }
            settings.relK *= clampCharScale(active.charScale ?? 1);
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
          title: "Remove every guide from this scene",
          onclick: () => {
            if (!window.confirm("Remove all guides from this scene?")) return;
            settings.guides = { frame: ownGuides().frame, elements: [] };
            scene.persistStage();
            guidesChanged();
          },
        })
      );
    }
    if (actions.childNodes.length) panel.append(actions);
  }

  function elementRow(el, source) {
    const info = solved?.elementInfo?.[el.id];
    const row = h("div", { class: `persp-item${info && !info.ok ? " bad" : ""}`, "data-el": el.id });
    row.append(h("div", { class: "persp-item-title" }, h("span", { class: `persp-swatch ${el.type}${el.eyeTest ? " eye" : ""}` }), h("span", { text: elementTitle(el) })));
    const editEl = (fn) => {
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
          heightField({ cm: el.heightCm, onCommit: (v) => editEl((t) => (t.heightCm = v)) })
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
            cm: el[prop],
            allowEmpty: true,
            title: "Optional real length; with both sides set, the camera is solved for true heights",
            onCommit: (v) => editEl((t) => (t[prop] = v)),
          })
        );
      row.append(lenField("widthCm", "Width (1→2)"), lenField("lengthCm", "Length (2→3)"));
      if (el.widthCm && el.lengthCm) row.append(h("div", { class: "persp-hint", text: `${formatLength(el.widthCm, units)} × ${formatLength(el.lengthCm, units)}` }));
    }
    if (info?.note && info.note !== "") row.append(h("div", { class: `persp-hint${info.ok ? "" : " warn"}`, text: info.note }));
    row.append(
      h(
        "div",
        { class: "persp-item-actions" },
        el.type !== "post" || !el.eyeTest
          ? h("button", {
              type: "button",
              text: "Redo",
              title: "Mark this guide's points again",
              onclick: () => startPlacing(el.type === "side" ? `side-${el.side || "left"}` : el.type, el.id),
            })
          : null,
        h("button", {
          type: "button",
          class: "danger",
          text: "Remove",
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

  /* ---------------- placement ---------------- */

  function startPlacing(kind, replaceId = null) {
    endEyeTest(false);
    placing = { kind, points: [], replaceId };
    svg.classList.add("placing");
    renderPanel();
    renderOverlay();
    statusEl.textContent = RECIPES[kind].steps[0];
  }

  function cancelPlacing() {
    if (!placing) return;
    placing = null;
    svg.classList.remove("placing");
    renderPanel();
    renderOverlay();
  }

  function placePoint(x, y) {
    const recipe = RECIPES[placing.kind];
    placing.points.push(canvasToUv(x, y));
    playSound("click");
    if (placing.points.length < recipe.steps.length) {
      statusEl.textContent = recipe.steps[placing.points.length];
      renderPanel();
      renderOverlay();
      return;
    }
    const made = elementFromPoints(placing.kind, placing.points);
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
    placing = null;
    svg.classList.remove("placing");
    statusEl.textContent = "Guide added";
    scene.persistStage();
    guidesChanged();
  }

  /* ---------------- eye test ---------------- */

  function startEyeTest() {
    const sprite = ctx.getActiveSprite();
    if (!sprite) {
      statusEl.textContent = "Select a character on the stage first, then press Eye test.";
      return;
    }
    cancelPlacing();
    ctx.pinSprite(sprite);
    sprite.groundAnchor = null;
    eyeTest = { spriteId: sprite.id, heightCm: heightInfo(sprite).cm };
    sprite.perspInvalid = false;
    syncScaleControl(sprite);
    ctx.updateEditOverlays();
    renderPanel();
    renderOverlay();
  }

  function endEyeTest(rerender = true) {
    if (!eyeTest) return;
    eyeTest = null;
    if (rerender) {
      renderPanel();
      applyAll();
      syncScaleControl();
    }
  }

  function finishEyeTest() {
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
      id: uid("eye"),
      type: "post",
      eyeTest: true,
      label: charactersById.get(sprite.characterId)?.name || "character",
      foot: canvasToUv(x, r.top + foot * boxH),
      head: canvasToUv(x, r.top + head * boxH),
      heightCm: eyeTest.heightCm,
    });
    // The reference defines "true size": this sprite is now exactly 1× tall.
    if (Math.abs(eyeTest.heightCm - heightInfo(sprite).cm) > 0.5) sprite.heightCm = eyeTest.heightCm;
    sprite.charScale = 1;
    if (settings.override !== 1) statusEl.textContent = "Reference added (note: the overall size is not 1×, so characters are drawn scaled).";
    eyeTest = null;
    scene.persistStage();
    guidesChanged();
    syncScaleControl();
  }

  /* ---------------- head/feet calibration ---------------- */

  function startCalibration(sprite) {
    cancelPlacing();
    endEyeTest(false);
    ctx.pinSprite(sprite);
    const m = markers(sprite);
    calibrating = { spriteId: sprite.id, head: m.head, foot: m.foot };
    setPanelOpen(true);
    renderOverlay();
  }

  function endCalibration(save) {
    if (!calibrating) return;
    const sprite = scene.sprites.get(calibrating.spriteId);
    if (save && sprite) {
      const isDefault = calibrating.head < 0.002 && calibrating.foot > 0.998;
      setProfile(sprite.characterId, isDefault ? { head: null, foot: null } : { head: calibrating.head, foot: calibrating.foot });
    }
    calibrating = null;
    renderPanel();
    renderOverlay();
    applyAll();
    syncSpritePanel();
  }

  /* ---------------- overlay rendering ---------------- */

  const COLORS = { ground: "#38e8ff", height: "#ffcf33", horizon: "#ff4d6d", eye: "#d08bff", ruler: "#9dff8a" };

  function svgEl(tag, attrs, parent = svg) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, String(v));
    parent.appendChild(el);
    return el;
  }

  function line(p, q, color, { dash = null, width = 2, parent = svg } = {}) {
    svgEl("line", { x1: p.x, y1: p.y, x2: q.x, y2: q.y, stroke: "rgba(0,0,0,0.75)", "stroke-width": width + 2.5, "stroke-dasharray": dash, "stroke-linecap": "square" }, parent);
    svgEl("line", { x1: p.x, y1: p.y, x2: q.x, y2: q.y, stroke: color, "stroke-width": width, "stroke-dasharray": dash, "stroke-linecap": "square" }, parent);
  }

  function label(p, text, color, parent = svg) {
    const t = svgEl("text", { x: p.x + 8, y: p.y - 6, fill: color, class: "persp-label" }, parent);
    t.textContent = text;
  }

  /** Clip the infinite line through a, b to the canvas box (with margin). */
  function clipLine(a, b, w, hgt) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (Math.hypot(dx, dy) < 1e-8) return null;
    let t0 = -Infinity;
    let t1 = Infinity;
    const m = 4;
    const edges = [
      [-dx, a.x + m],
      [dx, w + m - a.x],
      [-dy, a.y + m],
      [dy, hgt + m - a.y],
    ];
    for (const [p, q] of edges) {
      if (Math.abs(p) < 1e-12) {
        if (q < 0) return null;
        continue;
      }
      const t = q / p;
      if (p < 0) t0 = Math.max(t0, t);
      else t1 = Math.min(t1, t);
    }
    if (t0 > t1) return null;
    return [
      { x: a.x + t0 * dx, y: a.y + t0 * dy },
      { x: a.x + t1 * dx, y: a.y + t1 * dy },
    ];
  }

  /** A guide line: from the canvas edge through a and b toward their
   *  vanishing point (stopping there when it is on screen). */
  function guideLine(a, b, vp, color, opts) {
    const { w, h: hgt } = canvasSize();
    const seg = clipLine(a, b, w, hgt);
    if (!seg) return;
    let [s0, s1] = seg;
    if (vp && vp.x > -w && vp.x < 2 * w && vp.y > -hgt && vp.y < 2 * hgt) {
      // Keep the side of the line that contains the marked points.
      const dir = { x: b.x - a.x, y: b.y - a.y };
      const tv = ((vp.x - a.x) * dir.x + (vp.y - a.y) * dir.y) / (dir.x * dir.x + dir.y * dir.y || 1);
      const proj = (p) => ((p.x - a.x) * dir.x + (p.y - a.y) * dir.y) / (dir.x * dir.x + dir.y * dir.y || 1);
      if (tv > 1) s1 = proj(s1) > tv ? vp : s1;
      else if (tv < 0) s0 = proj(s0) < tv ? vp : s0;
    }
    line(s0, s1, color, opts);
  }

  function intersect(a, b, c, d) {
    const den = (a.x - b.x) * (c.y - d.y) - (a.y - b.y) * (c.x - d.x);
    if (Math.abs(den) < 1e-9) return null;
    const t = ((a.x - c.x) * (c.y - d.y) - (a.y - c.y) * (c.x - d.x)) / den;
    return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) };
  }

  function handle(p, elId, path, color) {
    const g = svgEl("g", { class: "persp-handle", "data-el": elId, "data-path": path });
    svgEl("rect", { x: p.x - 6, y: p.y - 6, width: 12, height: 12, fill: "rgba(0,0,0,0.75)" }, g);
    svgEl("rect", { x: p.x - 4, y: p.y - 4, width: 8, height: 8, fill: color }, g);
  }

  function heightAtCanvas(x, y, cm) {
    if (!solvedUsable()) return null;
    const f = frame();
    const fp = canvasToFrame(x, y, f);
    const relative = solved.status === "relative";
    if (relative && !(settings.relK > 0)) return null; // no ruler until anchored
    const ppm = solved.pxPerMeter(fp.x, fp.y, settings.relK);
    if (!(ppm > 0)) return 0;
    return ppm * (cm / 100) * f.s;
  }

  function renderOverlay() {
    const inPreview = document.body.classList.contains("preview");
    const show = !inPreview && (panelOpen || keepVisible || placing || calibrating);
    svg.classList.toggle("hidden", !show);
    svg.replaceChildren();
    if (!show) return;
    const { w, h: hgt } = canvasSize();
    svg.setAttribute("width", String(w));
    svg.setAttribute("height", String(hgt));
    svg.setAttribute("viewBox", `0 0 ${w} ${hgt}`);
    const f = frame();
    const { guides } = effective();
    const interactive = panelOpen && !placing && !calibrating;

    // Horizon.
    if (solvedUsable() && solved.horizon) {
      const [a, b, c] = solved.horizon;
      // frame px line -> canvas: x_c = x_f*s + ox
      const toC = (p) => ({ x: p.x * f.s + f.ox, y: p.y * f.s + f.oy });
      let p1;
      let p2;
      if (Math.abs(b) > Math.abs(a)) {
        p1 = toC({ x: 0, y: -c / b });
        p2 = toC({ x: f.W, y: -(c + a * f.W) / b });
      } else {
        p1 = toC({ x: -c / a, y: 0 });
        p2 = toC({ x: -(c + b * f.H) / a, y: f.H });
      }
      const seg = clipLine(p1, p2, w, hgt);
      if (seg) {
        line(seg[0], seg[1], COLORS.horizon, { dash: "10 6", width: 2 });
        label({ x: Math.min(seg[0].x, seg[1].x) + 4, y: (seg[0].y + seg[1].y) / 2 }, "horizon", COLORS.horizon);
      }
    }

    const postPairs = new Map();
    for (const el of guides?.elements || []) {
      const P = (p) => uvToCanvas(p, f);
      if (el.type === "side") {
        const [b0, b1] = el.bottom.map(P);
        const [t0, t1] = el.top.map(P);
        const vp = intersect(b0, b1, t0, t1);
        guideLine(b0, b1, vp, COLORS.ground);
        guideLine(t0, t1, vp, COLORS.height, { dash: "8 5" });
        label(t1, formatHeight(el.heightCm, units), COLORS.height);
      } else if (el.type === "post") {
        const a = P(el.foot);
        const b = P(el.head);
        const color = el.eyeTest ? COLORS.eye : COLORS.height;
        line(a, b, color, { width: 3 });
        line({ x: a.x - 7, y: a.y }, { x: a.x + 7, y: a.y }, color);
        line({ x: b.x - 7, y: b.y }, { x: b.x + 7, y: b.y }, color);
        label(b, `${el.eyeTest ? `${el.label || "eye test"} ` : ""}${formatHeight(el.heightCm, units)}`, color);
        if (el.pairId) {
          const other = postPairs.get(el.pairId);
          if (!other) postPairs.set(el.pairId, { a, b, heightCm: el.heightCm });
          else {
            line(other.a, a, COLORS.ground, { dash: "5 4" });
            if (other.heightCm === el.heightCm) line(other.b, b, COLORS.height, { dash: "5 4" });
          }
        }
      } else if (el.type === "rect") {
        const c = el.corners.map(P);
        for (let i = 0; i < 4; i++) line(c[i], c[(i + 1) % 4], COLORS.ground, { width: 2 });
        c.forEach((p, i) => label(p, String(i + 1), COLORS.ground));
      }
      if (interactive) {
        for (const path of POINT_PATHS[el.type] || []) {
          const p = getPath(el, path);
          if (p) handle(P(p), el.id, path, el.type === "post" && el.eyeTest ? COLORS.eye : path.startsWith("top") || path === "head" ? COLORS.height : COLORS.ground);
        }
      }
    }

    // Placement preview.
    if (placing) {
      const pts = placing.points.map((p) => uvToCanvas(p, f));
      const kind = placing.kind;
      const all = mouse ? [...pts, mouse] : pts;
      const pairColor = (i) => (kind.startsWith("side") ? (i < 2 ? COLORS.ground : COLORS.height) : kind === "rect" ? COLORS.ground : i % 2 ? COLORS.height : COLORS.ground);
      if (kind === "rect") {
        for (let i = 1; i < all.length; i++) line(all[i - 1], all[i], COLORS.ground);
        if (all.length === 4) line(all[3], all[0], COLORS.ground, { dash: "4 4" });
      } else {
        for (let i = 1; i < all.length; i += 2) line(all[i - 1], all[i], pairColor(i), { dash: i === all.length - 1 && mouse ? "4 4" : null });
      }
      all.forEach((p, i) => {
        svgEl("rect", { x: p.x - 4, y: p.y - 4, width: 8, height: 8, fill: pairColor(i), stroke: "#000", "stroke-width": 1.5 });
      });
    }

    // Character head/feet calibration.
    if (calibrating) {
      const sprite = scene.sprites.get(calibrating.spriteId);
      const r = sprite?.model.modelRect(w, hgt);
      if (r) {
        const bh = r.bottom - r.top;
        svgEl("rect", { x: r.left, y: r.top, width: r.right - r.left, height: bh, fill: "none", stroke: "rgba(255,255,255,0.5)", "stroke-dasharray": "3 3" });
        for (const which of ["head", "foot"]) {
          // Off-screen markers are drawn at the edge so they can be grabbed.
          const y = Math.min(hgt - 10, Math.max(10, r.top + calibrating[which] * bh));
          const g = svgEl("g", { class: "persp-handle persp-calib", "data-calib": which });
          svgEl("rect", { x: r.left - 20, y: y - 7, width: r.right - r.left + 40, height: 14, fill: "transparent" }, g);
          line({ x: r.left - 20, y }, { x: r.right + 20, y }, which === "head" ? COLORS.height : COLORS.ground, { width: 3, parent: g });
          label({ x: r.right + 16, y: y + 4 }, which === "head" ? "HEAD" : "FEET", which === "head" ? COLORS.height : COLORS.ground, g);
        }
      }
    }

    // Ruler: a default-height character at the mouse.
    if (mouse && panelOpen && !placing && !calibrating && solvedUsable()) {
      const px = heightAtCanvas(mouse.x, mouse.y, settings.defaultHeightCm);
      if (px > 0) {
        line(mouse, { x: mouse.x, y: mouse.y - px }, COLORS.ruler, { width: 3 });
        line({ x: mouse.x - 6, y: mouse.y }, { x: mouse.x + 6, y: mouse.y }, COLORS.ruler);
        line({ x: mouse.x - 6, y: mouse.y - px }, { x: mouse.x + 6, y: mouse.y - px }, COLORS.ruler);
        label({ x: mouse.x, y: mouse.y - px }, `${formatHeight(settings.defaultHeightCm, units)} here`, COLORS.ruler);
      } else if (px === 0) {
        label(mouse, "above the horizon", COLORS.horizon);
      }
    }
  }

  let overlayRaf = 0;
  const scheduleOverlay = () => {
    if (overlayRaf) return;
    overlayRaf = requestAnimationFrame(() => {
      overlayRaf = 0;
      renderOverlay();
    });
  };

  /* ---------------- pointer handling on the overlay ---------------- */

  const localPoint = (ev) => {
    const rect = stageCanvas.getBoundingClientRect();
    return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
  };

  svg.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0) return;
    const p = localPoint(ev);
    if (placing) {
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
    if (!dragHandle) return;
    const p = localPoint(ev);
    if (dragHandle.calib && calibrating) {
      const sprite = scene.sprites.get(calibrating.spriteId);
      const { w, h: hgt } = canvasSize();
      const r = sprite?.model.modelRect(w, hgt);
      if (!r) return;
      const frac = Math.min(1.2, Math.max(-0.2, (p.y - r.top) / (r.bottom - r.top)));
      if (dragHandle.calib === "head") calibrating.head = Math.min(frac, calibrating.foot - 0.05);
      else calibrating.foot = Math.max(frac, calibrating.head + 0.05);
      scheduleOverlay();
      return;
    }
    const el = settings.guides?.elements.find((e) => e.id === dragHandle.elId);
    if (!el) return;
    setPath(el, dragHandle.path, canvasToUv(p.x, p.y));
    recompute();
    applyAll({ persist: false });
  });

  const endHandleDrag = () => {
    if (!dragHandle) return;
    const wasGuide = !dragHandle.calib;
    dragHandle = null;
    if (wasGuide) {
      scene.persistStage();
      guidesChanged();
    }
  };
  svg.addEventListener("pointerup", endHandleDrag);
  svg.addEventListener("pointercancel", endHandleDrag);

  stage.addEventListener("pointermove", (ev) => {
    if (!(panelOpen || placing)) return;
    if (panel.contains(ev.target)) {
      if (mouse) {
        mouse = null;
        scheduleOverlay();
      }
      return;
    }
    mouse = localPoint(ev);
    scheduleOverlay();
  });
  stage.addEventListener("pointerleave", () => {
    mouse = null;
    scheduleOverlay();
  });

  // Esc cancels placement / eye test / calibration before the editor sees it;
  // P toggles the panel.
  window.addEventListener(
    "keydown",
    (ev) => {
      const tag = (ev.target?.tagName || "").toLowerCase();
      if (ev.key === "Escape" && (placing || eyeTest || calibrating)) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        if (placing) cancelPlacing();
        else if (eyeTest) endEyeTest();
        else endCalibration(false);
        return;
      }
      if (tag === "input" || tag === "textarea" || tag === "select" || ev.target?.isContentEditable) return;
      if ((ev.key === "p" || ev.key === "P") && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
        if (document.body.classList.contains("preview")) return;
        if (!document.getElementById("picker")?.classList.contains("hidden")) return;
        ev.preventDefault();
        setPanelOpen(!panelOpen);
      }
    },
    true
  );

  /* ---------------- sprite section in the settings panel ---------------- */

  const spriteSection = h("section", { class: "panel-section persp-sprite", id: "persp-sprite-section" });
  ctx.panelAnchor.after(spriteSection);

  function syncSpritePanel() {
    const sprite = ctx.getActiveSprite();
    spriteSection.replaceChildren();
    if (!sprite) return;
    const character = charactersById.get(sprite.characterId);
    const info = heightInfo(sprite);
    const prof = profileFor(sprite.characterId);
    spriteSection.append(h("h3", { text: "Size & height" }));
    let note;
    if (isAutoFor(sprite)) {
      note = sprite.perspInvalid
        ? "Feet are above the horizon: size kept. Move the character lower."
        : `Auto-sized by the guides (${formatHeight(info.cm, units)} × ${clampCharScale(sprite.charScale ?? 1).toFixed(2)} scale × ${settings.override.toFixed(2)} overall).`;
    } else if (eyeTest && eyeTest.spriteId === sprite.id) {
      note = "Eye test in progress: size it by eye.";
    } else if (!settings.auto) {
      note = "Auto-size is off for this scene (Perspective panel).";
    } else {
      note = "Not auto-sized: add perspective guides (Perspective button) to size characters by where they stand.";
    }
    spriteSection.append(h("div", { class: `panel-hint${sprite.perspInvalid ? " persp-warn" : ""}`, id: "persp-sprite-note", text: note }));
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
          cm: Number(sprite.heightCm) > 0 ? sprite.heightCm : null,
          placeholderCm: Number(prof.heightCm) > 0 ? prof.heightCm : settings.defaultHeightCm,
          allowEmpty: true,
          title: "Override the height for this one sprite. Empty: use the character height.",
          onCommit: (v) => {
            sprite.heightCm = v;
            applyAll();
            scene.persistStage();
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
        h("button", { type: "button", id: "persp-calibrate", title: "Mark where this character's head and feet are (props, hair or effects can make its box taller)", text: "Mark head & feet", onclick: () => startCalibration(sprite) }),
        Number.isFinite(prof.head)
          ? h("button", {
              type: "button",
              text: "Reset markers",
              onclick: () => {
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
          onclick: () => {
            setPanelOpen(true);
            startEyeTest();
          },
        })
      )
    );
  }

  /* ---------------- bundled examples (backdrop defaults) ---------------- */

  /** Register bundled default guides: { "anime:bg-street.jpg": guides }. */
  function setBundledBackdropGuides(map) {
    bundledBackdropGuides = map && typeof map === "object" ? map : {};
    recompute();
    applyAll({ persist: false });
  }

  /* ---------------- lifecycle hooks used by main.js ---------------- */

  function onSceneLoaded() {
    settings = normaliseSettings(scene.perspective);
    scene.perspective = settings;
    cancelPlacing();
    eyeTest = null;
    calibrating = null;
    refreshFrameInfo();
    recompute();
    applyAll({ persist: false });
    syncScaleControl();
  }

  function onBackgroundChanged() {
    refreshFrameInfo();
    recompute();
    applyAll();
  }

  let lastStageAspect;
  function onStageResize() {
    const f = frame();
    const size = f.kind === "stage" ? `${f.W}x${f.H}` : null;
    if (size && size !== lastStageAspect) recompute();
    else renderOverlay();
    lastStageAspect = size;
    applyAll({ persist: false });
  }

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
    if (eyeTest?.spriteId === sprite.id) endEyeTest();
    if (calibrating?.spriteId === sprite.id) endCalibration(false);
  });
  scene.on("activeChanged", () => syncSpritePanel());
  scene.on("editsReset", () => applyAll());
  // A sprite moved to another layer keeps its old relative position there:
  // re-stack (the scene persists right after emitting this event).
  scene.on("layersChanged", () => applyDepthOrder());
  new MutationObserver(() => renderOverlay()).observe(document.body, { attributes: true, attributeFilter: ["class"] });

  refreshFrameInfo();
  recompute();

  return {
    isActive,
    isAutoFor,
    applyAll,
    applyAuto,
    isDepthOrdering,
    applyDepthOrder,
    footOf,
    placeFeet,
    setCharScale,
    scaleBy: (sprite, factor) => setCharScale(sprite, clampCharScale((sprite.charScale ?? 1) * factor)),
    syncScaleControl,
    syncSpritePanel,
    decorateOverlay,
    onSceneLoaded,
    onBackgroundChanged,
    onStageResize,
    setBundledBackdropGuides,
    getEffectiveGuides: () => clone(effective().guides),
    setPanelOpen,
    /** Test/automation handle. */
    debug: {
      get solved() {
        return solved ? { status: solved.status, needs: solved.needs, horizon: solved.horizon, rollAssumed: solved.rollAssumed, references: solved.references, fit: solved.fit } : null;
      },
      get settings() {
        return clone(settings);
      },
      get source() {
        return effective().source;
      },
      get frame() {
        return frame();
      },
      backdropKey,
      placeActiveFeet(x, y) {
        const sprite = ctx.getActiveSprite();
        if (isAutoFor(sprite)) placeFeet(sprite, x, y);
      },
      placeSpriteFeet(spriteId, x, y) {
        const sprite = scene.sprites.get(spriteId);
        if (isAutoFor(sprite)) placeFeet(sprite, x, y);
      },
      /** Place guide points in canvas px: kind as in RECIPES. */
      place(kind, canvasPts) {
        startPlacing(kind);
        for (const p of canvasPts) placePoint(p.x, p.y);
      },
      heightAt: (x, y, cm = settings.defaultHeightCm) => heightAtCanvas(x, y, cm),
      setUnits(u) {
        units = u === "metric" ? "metric" : "imperial";
        writeJson(UNITS_KEY, units);
        renderPanel();
        syncSpritePanel();
      },
      setGuides(guides) {
        settings.guides = clone(guides);
        scene.persistStage();
        guidesChanged();
      },
      setAuto(on) {
        settings.auto = !!on;
        recompute();
        applyAll();
        syncScaleControl();
      },
      setOverride(v) {
        settings.override = clampOverride(v);
        applyAll();
      },
      setDepthOrder(on) {
        settings.depthOrder = !!on;
        applyAll();
        renderPanel();
        syncSpritePanel();
      },
      get depthOrdering() {
        return isDepthOrdering();
      },
      /** Sprite ids in draw order, back to front. */
      drawOrder: () => scene.stageRenderer.drawOrder().map((m) => scene.findSpriteByModel(m)?.id ?? null),
      startEyeTest,
      finishEyeTest,
      profiles: () => clone(profiles),
    },
  };
}
