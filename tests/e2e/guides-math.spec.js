/**
 * Unit tests (Node) for the DOM-free guide logic moved out of the editor's
 * perspective tool: guide settings and elements, the backdrop frame, line
 * geometry, auto-sizing maths, depth order and perspective presets.
 */
import { test, expect } from "playwright/test";
import { DEFAULT_CHARACTER_HEIGHT_CM, DEFAULT_GUIDE_HEIGHT_CM, OVERRIDE_MAX, solvePerspective } from "../../src/guides/perspective.js";
import { newScenePerspective, normaliseSettings } from "../../src/guides/guide-settings.js";
import {
  GUIDE_POINT_PATHS,
  guidePoint,
  setGuidePoint,
  validGuideSet,
  guideElementsFromPoints,
  guideElementsInFramePx,
} from "../../src/guides/guide-elements.js";
import { imageFrame, stageFrame, uvToCanvas, canvasToUv, uvToFrame, canvasToFrame, frameToCanvas } from "../../src/guides/backdrop-frame.js";
import { clipLineToBox, lineIntersection, guideRaySegment, horizonSegment } from "../../src/guides/line-geometry.js";
import { characterMarkers, dragMarker, isDefaultMarkers, resolveHeight, autoSizeBox, uprightHeightPx } from "../../src/guides/auto-size.js";
import { depthNearness, compareDepth } from "../../src/guides/depth-order.js";
import { PERSPECTIVE_PRESETS, DEFAULT_PRESET_ID, presetGuides } from "../../src/guides/presets.js";

const pt = (u, v) => ({ u, v });
const side = (id) => ({ id, type: "side", side: "left", bottom: [pt(0, 1), pt(0.3, 0.7)], top: [pt(0, 0.5), pt(0.3, 0.4)], heightCm: 180 });
const post = (id) => ({ id, type: "post", foot: pt(0.5, 0.9), head: pt(0.5, 0.6), heightCm: 180 });
const rect = (id) => ({ id, type: "rect", corners: [pt(0.2, 0.8), pt(0.8, 0.8), pt(0.7, 0.6), pt(0.3, 0.6)], widthCm: null, lengthCm: null });

test("guide settings: new scenes enable perspective, legacy scenes keep auto, and bad fields fall back", () => {
  expect(newScenePerspective()).toEqual({ guides: null, enabled: true, auto: true, depthOrder: false, override: 1, defaultHeightCm: DEFAULT_CHARACTER_HEIGHT_CM, relK: null });
  expect(normaliseSettings(undefined)).toEqual({ ...newScenePerspective(), enabled: false, auto: false });
  expect(normaliseSettings("x").enabled).toBe(false);
  const guides = { elements: [post("a")] };
  const n = normaliseSettings({ guides, auto: undefined, depthOrder: "yes", override: 99, defaultHeightCm: -5, relK: 0 });
  expect(n).toEqual({ guides, enabled: true, auto: true, depthOrder: false, override: OVERRIDE_MAX, defaultHeightCm: DEFAULT_CHARACTER_HEIGHT_CM, relK: null });
  expect(n.guides).toBe(guides);
  const kept = normaliseSettings({ guides: { elements: [{ id: "x", type: "bogus" }] }, auto: false, depthOrder: true, override: 2, defaultHeightCm: 150, relK: 0.5 });
  expect(kept).toEqual({ guides: null, enabled: false, auto: false, depthOrder: true, override: 2, defaultHeightCm: 150, relK: 0.5 });
  expect(normaliseSettings({ enabled: false, auto: true })).toMatchObject({ enabled: false, auto: true });
  expect(normaliseSettings({ enabled: true, auto: false })).toMatchObject({ enabled: true, auto: false });
});

test("validGuideSet accepts well-formed sets and rejects bad data", () => {
  expect(validGuideSet({ elements: [] })).toBe(true);
  expect(validGuideSet({ elements: [side("s"), post("p"), rect("r")] })).toBe(true);
  expect(validGuideSet(null)).toBe(false);
  expect(validGuideSet({ elements: "no" })).toBe(false);
  expect(validGuideSet({ elements: [post("a"), post("a")] })).toBe(false); // duplicate id
  expect(validGuideSet({ elements: [{ ...post("a"), id: 1 }] })).toBe(false);
  expect(validGuideSet({ elements: [{ ...post("a"), type: "toString" }] })).toBe(false);
  expect(validGuideSet({ elements: [{ ...post("a"), head: pt(NaN, 0) }] })).toBe(false);
  expect(validGuideSet({ elements: [{ ...side("s"), top: [pt(0, 0)] }] })).toBe(false);
  expect(validGuideSet({ elements: [{ ...rect("r"), corners: { length: 4 } }] })).toBe(false);
  expect(validGuideSet({ elements: Array.from({ length: 257 }, (_, i) => post(`p${i}`)) })).toBe(false);
});

test("guide point slots read and write every element type", () => {
  const s = side("s");
  expect(GUIDE_POINT_PATHS.side.map((p) => guidePoint(s, p))).toEqual([s.bottom[0], s.bottom[1], s.top[0], s.top[1]]);
  expect(guidePoint(post("p"), "head")).toEqual(pt(0.5, 0.6));
  expect(guidePoint({ type: "rect" }, "corners.1")).toBeUndefined();
  setGuidePoint(s, "top.1", pt(0.9, 0.9));
  expect(s.top[1]).toEqual(pt(0.9, 0.9));
  const p = post("p");
  setGuidePoint(p, "foot", pt(0.1, 0.2));
  expect(p.foot).toEqual(pt(0.1, 0.2));
});

test("guideElementsFromPoints maps clicks to slots in recipe order", () => {
  let n = 0;
  const newId = (prefix) => `${prefix}${++n}`;
  const pts = [pt(0, 0), pt(1, 0), pt(1, 1), pt(0, 1), pt(9, 9)];
  expect(guideElementsFromPoints("side-right", pts, newId)).toEqual([
    { id: "side1", type: "side", side: "right", bottom: [pts[0], pts[1]], top: [pts[2], pts[3]], heightCm: DEFAULT_GUIDE_HEIGHT_CM },
  ]);
  expect(guideElementsFromPoints("post", pts, newId)).toEqual([{ id: "post2", type: "post", foot: pts[0], head: pts[1], heightCm: DEFAULT_GUIDE_HEIGHT_CM }]);
  const pair = guideElementsFromPoints("two-posts", pts, newId);
  expect(pair.map((e) => [e.id, e.pairId, e.foot, e.head])).toEqual([
    ["post4", "pair3", pts[0], pts[1]],
    ["post5", "pair3", pts[2], pts[3]],
  ]);
  expect(guideElementsFromPoints("rect", pts, newId)).toEqual([{ id: "rect6", type: "rect", corners: pts.slice(0, 4), widthCm: null, lengthCm: null }]);
  expect(guideElementsFromPoints("eyetest", pts, newId)).toEqual([]);
  expect(validGuideSet({ elements: [...pair, ...guideElementsFromPoints("side-left", pts, newId)] })).toBe(true);
});

test("guideElementsInFramePx converts points without touching the input", () => {
  const els = [side("s"), post("p"), rect("r")];
  const before = JSON.parse(JSON.stringify(els));
  const f = stageFrame(1000, 500);
  const out = guideElementsInFramePx(els, f);
  expect(els).toEqual(before);
  expect(out[0].bottom).toEqual([{ x: 0, y: 500 }, { x: 300, y: 350 }]);
  expect(out[0].heightCm).toBe(180);
  expect(out[1].foot).toEqual({ x: 500, y: 450 });
  expect(out[2].corners[2]).toEqual({ x: 700, y: 300 });
  expect(out[2].corners).not.toBe(els[2].corners);
});

test("backdrop frame: cover transform and round trips", () => {
  expect(stageFrame(800, 600)).toEqual({ kind: "stage", W: 800, H: 600, s: 1, ox: 0, oy: 0 });
  // A 2000x1000 image covering a 1000x1000 canvas: scaled to fit the height, cropped left/right.
  const f = imageFrame(1000, 1000, 2000, 1000);
  expect(f).toEqual({ kind: "image", W: 2000, H: 1000, s: 1, ox: -500, oy: 0 });
  expect(uvToCanvas(pt(0.5, 0.5), f)).toEqual({ x: 500, y: 500 });
  expect(uvToCanvas(pt(0.25, 0), f)).toEqual({ x: 0, y: 0 });
  expect(uvToFrame(pt(0.25, 1), f)).toEqual({ x: 500, y: 1000 });
  const g = imageFrame(640, 360, 1280, 1000);
  const uv = canvasToUv(123, 45, g);
  const back = uvToCanvas(uv, g);
  expect(back.x).toBeCloseTo(123, 9);
  expect(back.y).toBeCloseTo(45, 9);
  const fp = canvasToFrame(123, 45, g);
  const c = frameToCanvas(fp.x, fp.y, g);
  expect(c.x).toBeCloseTo(123, 9);
  expect(c.y).toBeCloseTo(45, 9);
});

test("backdrop frame: placed image follows scale, offset and clockwise rotation (B-033)", () => {
  // Same 2000x1000 image at half the cover scale, moved right by 10% of the canvas.
  const f = imageFrame(1000, 1000, 2000, 1000, { scale: 0.5, x: 0.1, y: 0, rotation: 0 });
  expect(f).toEqual({ kind: "image", W: 2000, H: 1000, s: 0.5, ox: 100, oy: 250 });
  expect(uvToCanvas(pt(0.5, 0.5), f)).toEqual({ x: 600, y: 500 });
  // A quarter turn clockwise: the image's right-hand middle moves below the centre.
  const r = imageFrame(1000, 1000, 2000, 1000, { scale: 1, x: 0, y: 0, rotation: 90 });
  const right = uvToCanvas(pt(1, 0.5), r);
  expect(right.x).toBeCloseTo(500, 9);
  expect(right.y).toBeCloseTo(1500, 9);
  for (const [x, y] of [[123, 45], [800, 900]]) {
    const uv = canvasToUv(x, y, r);
    const back = uvToCanvas(uv, r);
    expect(back.x).toBeCloseTo(x, 9);
    expect(back.y).toBeCloseTo(y, 9);
    const fp = canvasToFrame(x, y, r);
    expect(fp.x).toBeCloseTo(uv.u * 2000, 9);
    const c = frameToCanvas(fp.x, fp.y, r);
    expect(c.x).toBeCloseTo(x, 9);
    expect(c.y).toBeCloseTo(y, 9);
  }
});

test("line geometry: clipping, intersection, guide rays and the horizon", () => {
  // Horizontal line through the box: clipped at the 4 px margins.
  expect(clipLineToBox({ x: 10, y: 50 }, { x: 20, y: 50 }, 100, 100)).toEqual([{ x: -4, y: 50 }, { x: 104, y: 50 }]);
  expect(clipLineToBox({ x: 10, y: 500 }, { x: 20, y: 500 }, 100, 100)).toBeNull(); // misses the box
  expect(clipLineToBox({ x: 10, y: 10 }, { x: 10, y: 10 }, 100, 100)).toBeNull(); // no direction
  expect(lineIntersection({ x: 0, y: 0 }, { x: 10, y: 10 }, { x: 0, y: 10 }, { x: 10, y: 0 })).toEqual({ x: 5, y: 5 });
  expect(lineIntersection({ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 5 }, { x: 10, y: 5 })).toBeNull();
  // A ray toward an on-screen vanishing point stops there; one behind the points keeps the far end.
  const a = { x: 10, y: 50 };
  const b = { x: 20, y: 50 };
  const ahead = { x: 60, y: 50 };
  expect(guideRaySegment(a, b, ahead, 100, 100)).toEqual([{ x: -4, y: 50 }, ahead]);
  const behind = { x: 5, y: 50 };
  expect(guideRaySegment(a, b, behind, 100, 100)).toEqual([behind, { x: 104, y: 50 }]);
  expect(guideRaySegment(a, b, null, 100, 100)).toEqual([{ x: -4, y: 50 }, { x: 104, y: 50 }]);
  // Horizon y = 30 (0·x + 1·y − 30 = 0) in a stage frame spans the canvas.
  const seg = horizonSegment([0, 1, -30], stageFrame(200, 100), 200, 100);
  expect(seg.map((p) => p.y)).toEqual([30, 30]);
  expect(seg.map((p) => p.x)).toEqual([-4, 204]);
  // A vertical horizon is sampled along y.
  const vert = horizonSegment([1, 0, -50], stageFrame(200, 100), 200, 100);
  expect(vert.map((p) => p.x)).toEqual([50, 50]);
});

test("auto-size: markers, heights and the sized box", () => {
  expect(characterMarkers(undefined, undefined)).toEqual({ head: 0, foot: 1 });
  expect(characterMarkers(0.1, 0.9)).toEqual({ head: 0.1, foot: 0.9 });
  expect(characterMarkers(0.5, 0.52)).toEqual({ head: 0, foot: 1 }); // too close
  expect(dragMarker("head", -1, { head: 0, foot: 1 })).toBe(-0.2);
  expect(dragMarker("head", 0.99, { head: 0, foot: 1 })).toBeCloseTo(0.95, 12);
  expect(dragMarker("foot", 2, { head: 0, foot: 1 })).toBe(1.2);
  expect(dragMarker("foot", 0.1, { head: 0.3, foot: 1 })).toBeCloseTo(0.35, 12);
  expect(isDefaultMarkers(0.001, 0.999)).toBe(true);
  expect(isDefaultMarkers(0.01, 0.999)).toBe(false);
  expect(resolveHeight("170", 160, 150)).toEqual({ cm: 170, from: "sprite" });
  expect(resolveHeight(null, 160, 150)).toEqual({ cm: 160, from: "character" });
  expect(resolveHeight(0, -1, 150)).toEqual({ cm: 150, from: "scene" });

  const base = { boxH: 200, aspect: 0.5, head: 0, foot: 1, ppm: 100, heightM: 1.5, charScale: 1, override: 1, relative: false, relK: null, frameScale: 2, canvasH: 1000 };
  // Absolute: 100 px/m × 1.5 m × 2 (frame -> canvas) = 300 px.
  expect(autoSizeBox(base)).toEqual({ invalid: false, relK: null, anchored: false, boxH: 300 });
  // Markers: the character spans half the box, so the box is twice as tall.
  expect(autoSizeBox({ ...base, head: 0.25, foot: 0.75 }).boxH).toBe(600);
  // Clamped to 5 canvas heights and at least 1 / aspect.
  expect(autoSizeBox({ ...base, ppm: 1e6 }).boxH).toBe(5000);
  expect(autoSizeBox({ ...base, ppm: 1e-6 }).boxH).toBe(2);
  // Feet above the horizon: invalid, box kept.
  expect(autoSizeBox({ ...base, ppm: -3 })).toEqual({ invalid: true, relK: null, anchored: false, boxH: 200 });
  expect(autoSizeBox({ ...base, ppm: Infinity }).invalid).toBe(true);
  // Relative, not anchored yet: the current box sets relK and keeps its size.
  const first = autoSizeBox({ ...base, relative: true });
  expect(first.anchored).toBe(true);
  expect(first.relK).toBeCloseTo(200 / 300, 12);
  expect(first.boxH).toBeCloseTo(200, 9);
  // Relative, anchored: relK scales ppm.
  expect(autoSizeBox({ ...base, relative: true, relK: 0.5 })).toEqual({ invalid: false, relK: 0.5, anchored: false, boxH: 150 });
});

test("uprightHeightPx: ruler height at a canvas point", () => {
  const calls = [];
  const solved = (status, ppm) => ({ status, pxPerMeter: (x, y, k) => (calls.push([x, y, k]), ppm) });
  const f = { kind: "image", W: 100, H: 100, s: 2, ox: 10, oy: 20 };
  expect(uprightHeightPx(solved("absolute", 50), null, f, 30, 60, 180)).toBe(50 * 1.8 * 2);
  expect(calls.at(-1)).toEqual([10, 20, null]); // canvas -> frame px
  expect(uprightHeightPx(solved("absolute", -1), null, f, 30, 60, 180)).toBe(0);
  expect(uprightHeightPx(solved("relative", 50), null, f, 30, 60, 180)).toBeNull();
  expect(uprightHeightPx(solved("relative", 50), 0.5, f, 30, 60, 100)).toBe(100);
  expect(calls.at(-1)[2]).toBe(0.5);
});

test("depth order: layers first, then nearness with float tolerance, stable", () => {
  expect(depthNearness(12)).toBe(12);
  expect(depthNearness(0)).toBe(-Infinity);
  expect(depthNearness(NaN)).toBe(-Infinity);
  expect(depthNearness(Infinity)).toBe(-Infinity);
  const e = (id, layer, ppm, y, i) => ({ id, layer, ppm, y, i });
  const entries = [
    e("nearTop", 1, 90, 10, 0), // higher layer: drawn above everything in layer 0
    e("far", 0, 10, 5, 1),
    e("near", 0, 80, 50, 2),
    e("unknownLayer", Infinity, 100, 0, 3),
    e("sameA", 0, 40 * (1 + 1e-9), 30, 4), // equal nearness within tolerance: same y -> keeps order
    e("sameB", 0, 40, 30, 5),
    e("above", 0, -Infinity, -Infinity, 6),
  ];
  const order = [...entries].sort(compareDepth).map((x) => x.id);
  expect(order).toEqual(["above", "far", "sameA", "sameB", "near", "nearTop", "unknownLayer"]);
  // Equal nearness: the one lower in the image (bigger y) is in front.
  expect(compareDepth(e("a", 0, 40, 60, 0), e("b", 0, 40, 30, 1))).toBeGreaterThan(0);
});

test("perspective presets solve to their horizon and camera height on any aspect", () => {
  expect(PERSPECTIVE_PRESETS.map((p) => p.id)).toEqual(["eyeLevel", "lowAngle", "highAngle"]);
  expect(DEFAULT_PRESET_ID).toBe("eyeLevel");
  expect(presetGuides("unknown", () => "x")).toEqual([]);
  for (const preset of PERSPECTIVE_PRESETS) {
    for (const [w, h] of [[1920, 1080], [1080, 1920]]) {
      const ids = [];
      const els = presetGuides(preset.id, (prefix) => {
        ids.push(`${preset.id}-${prefix}-${ids.length}`);
        return ids.at(-1);
      });
      expect(els.map((e) => e.id)).toEqual(ids);
      expect(validGuideSet({ elements: els })).toBe(true);
      expect(normaliseSettings({ guides: { elements: els } }).guides.elements).toBe(els);
      // Stored form: every point a { u, v } inside the frame.
      for (const p of els.flatMap((e) => GUIDE_POINT_PATHS[e.type].map((path) => guidePoint(e, path)))) {
        expect(Object.keys(p).sort()).toEqual(["u", "v"]);
        for (const n of [p.u, p.v]) expect(n >= 0 && n <= 1).toBe(true);
      }
      const f = stageFrame(w, h);
      const solved = solvePerspective(guideElementsInFramePx(els, f), { w: f.W, h: f.H });
      expect(solved.status).toBe("absolute");
      expect(solved.rollAssumed).toBe(false);
      const [a, b, c] = solved.horizon;
      expect(Math.abs(a / b)).toBeLessThan(1e-9); // horizontal horizon
      expect(-c / b / h).toBeCloseTo(preset.horizonV, 6);
      // Camera height = distance below the horizon / px per metre at any floor point.
      const x = w / 2;
      const y = h * 0.95;
      const dist = (a * x + b * y + c) / Math.hypot(a, b);
      expect((100 * dist) / solved.pxPerMeter(x, y)).toBeCloseTo(preset.cameraHeightCm, 4);
    }
  }
});
