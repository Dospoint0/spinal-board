/**
 * Unit tests (Node) for the DOM-free hitbox shape core in src/drawing/:
 * normalising saved shapes, outlines and path simplification, hit-testing,
 * bounds/translate/scale and bone-space transforms.
 */
import { test, expect } from "playwright/test";
import { SHAPE_TYPES, MAX_VERTICES, normaliseShape } from "../../src/drawing/shapes.js";
import { ELLIPSE_SEGMENTS, shapeToPolygon, simplifyPath } from "../../src/drawing/outline.js";
import { pointInShape, pointInPolygon } from "../../src/drawing/hit-test.js";
import { shapeBounds, translateShape, scaleShape } from "../../src/drawing/shape-geometry.js";
import { toBoneSpace, fromBoneSpace } from "../../src/drawing/bone-space.js";

const rect = { type: "rect", x: 10, y: 20, w: 30, h: 40 };
const ellipse = { type: "ellipse", cx: 5, cy: -5, rx: 10, ry: 4 };
// A "U" shape: concave, with a notch from y=1 up to y=3 between x=1 and x=2.
const uShape = { type: "polygon", points: [0, 0, 3, 0, 3, 3, 2, 3, 2, 1, 1, 1, 1, 3, 0, 3] };

test("normaliseShape keeps valid shapes and rejects junk", () => {
  expect(SHAPE_TYPES).toEqual(["rect", "ellipse", "polygon", "freehand"]);
  expect(normaliseShape({ ...rect, id: "x", extra: 1 })).toEqual(rect);
  expect(normaliseShape({ type: "rect", x: 10, y: 20, w: -4, h: -6 })).toEqual({ type: "rect", x: 6, y: 14, w: 4, h: 6 });
  expect(normaliseShape({ type: "ellipse", cx: 1, cy: 2, rx: -3, ry: 4 })).toEqual({ type: "ellipse", cx: 1, cy: 2, rx: 3, ry: 4 });
  for (const junk of [
    null, undefined, 5, "rect", [], {}, { type: "toString" }, { type: "circle", cx: 0, cy: 0, r: 1 },
    { type: "rect", x: 0, y: 0, w: 0, h: 5 }, { type: "rect", x: "1", y: 0, w: 1, h: 1 },
    { type: "rect", x: NaN, y: 0, w: 1, h: 1 }, { type: "rect", x: 0, y: 0, w: Infinity, h: 1 },
    { type: "ellipse", cx: 0, cy: 0, rx: 0, ry: 1 }, { type: "ellipse", cx: 0, cy: 0, rx: 1 },
    { type: "polygon", points: [0, 0, 1, 1] }, { type: "polygon", points: "0,0,1,0,0,1" },
    { type: "polygon", points: { length: 6 } }, { type: "polygon", points: [0, 0, 1, 1, 2, 2, 3, 3] },
    { type: "freehand", points: [0, 0, 0, 0, 1, 0, 1, 0] },
  ]) expect(normaliseShape(junk)).toBeNull();
});

test("normaliseShape cleans polygon points and caps vertex counts", () => {
  const messy = { type: "polygon", points: [0, 0, 0, 0, 4, 0, NaN, 1, 4, 4, "x", 2, 0, 4, 0, 0, 7] };
  expect(normaliseShape(messy)).toEqual({ type: "polygon", points: [0, 0, 4, 0, 4, 4, 0, 4] });
  expect(messy.points.length).toBe(17); // input untouched
  // A figure-eight has area even though its signed lobes cancel out.
  expect(normaliseShape({ type: "freehand", points: [0, 0, 2, 2, 2, 0, 0, 2] })?.points).toEqual([0, 0, 2, 2, 2, 0, 0, 2]);
  const many = [];
  for (let i = 0; i < 5000; i++) many.push(Math.cos((i / 5000) * Math.PI * 2) * 100, Math.sin((i / 5000) * Math.PI * 2) * 100);
  const capped = normaliseShape({ type: "freehand", points: many });
  expect(capped.points.length).toBe(MAX_VERTICES * 2);
  expect(capped.points.slice(0, 2)).toEqual(many.slice(0, 2));
  expect(capped.points.slice(-2)).toEqual(many.slice(-2));
});

test("pointInShape: rect and ellipse are exact, edges count as inside", () => {
  expect(pointInShape(rect, 25, 40)).toBe(true);
  expect(pointInShape(rect, 10, 20)).toBe(true); // corner
  expect(pointInShape(rect, 40, 60)).toBe(true); // opposite corner
  expect(pointInShape(rect, 40.0001, 30)).toBe(false);
  expect(pointInShape(rect, 25, 19.9999)).toBe(false);
  expect(pointInShape(ellipse, 5, -5)).toBe(true);
  expect(pointInShape(ellipse, 15, -5)).toBe(true); // on the boundary
  expect(pointInShape(ellipse, 5, -1)).toBe(true);
  expect(pointInShape(ellipse, 5, -0.999)).toBe(false);
  expect(pointInShape(ellipse, 14, -2)).toBe(false); // inside the bounds, outside the curve
  expect(pointInShape({ type: "bogus" }, 0, 0)).toBe(false);
  expect(pointInShape(null, 0, 0)).toBe(false);
});

test("pointInShape: concave polygons and freehand use even-odd", () => {
  expect(pointInShape(uShape, 0.5, 2)).toBe(true); // left arm
  expect(pointInShape(uShape, 2.5, 2)).toBe(true); // right arm
  expect(pointInShape(uShape, 1.5, 0.5)).toBe(true); // base
  expect(pointInShape(uShape, 1.5, 2)).toBe(false); // in the notch
  expect(pointInShape(uShape, 0.5, 1)).toBe(true); // ray runs along the notch floor, through two vertices
  expect(pointInShape(uShape, 2.5, 1)).toBe(true);
  expect(pointInShape(uShape, -0.1, 1)).toBe(false);
  expect(pointInShape(uShape, 3.5, 1.5)).toBe(false);
  const free = { type: "freehand", points: uShape.points };
  expect(pointInShape(free, 1.5, 2)).toBe(false);
  expect(pointInShape(free, 0.5, 2)).toBe(true);
  // Self-crossing figure-eight: both lobes inside, the crossing gap outside.
  const eight = { type: "freehand", points: [0, 0, 2, 2, 2, 0, 0, 2] };
  expect(pointInShape(eight, 0.2, 1)).toBe(true);
  expect(pointInShape(eight, 1.8, 1)).toBe(true);
  expect(pointInShape(eight, 1, 0.2)).toBe(false);
  expect(pointInPolygon([0, 0, 1, 1], 0.5, 0.5)).toBe(false); // too few vertices
});

test("shapeToPolygon: rect corners, ellipse accuracy, polygon copy", () => {
  expect(shapeToPolygon(rect)).toEqual([10, 20, 40, 20, 40, 60, 10, 60]);
  expect(shapeToPolygon(uShape)).toEqual(uShape.points);
  expect(shapeToPolygon(uShape)).not.toBe(uShape.points);
  expect(shapeToPolygon({ type: "bogus" })).toEqual([]);
  expect(shapeToPolygon(ellipse).length).toBe(ELLIPSE_SEGMENTS.default * 2);
  expect(shapeToPolygon(ellipse, { segments: 2 }).length).toBe(ELLIPSE_SEGMENTS.min * 2);
  expect(shapeToPolygon(ellipse, { segments: 1e6 }).length).toBe(ELLIPSE_SEGMENTS.max * 2);
  const n = 64, out = shapeToPolygon(ellipse, { segments: n });
  expect(out.length).toBe(n * 2);
  const maxGap = Math.max(ellipse.rx, ellipse.ry) * (1 - Math.cos(Math.PI / n));
  for (let i = 0; i < out.length; i += 2) {
    const u = (out[i] - ellipse.cx) / ellipse.rx, v = (out[i + 1] - ellipse.cy) / ellipse.ry;
    expect(u * u + v * v).toBeCloseTo(1, 12); // every vertex lies on the ellipse
    const j = (i + 2) % out.length; // chord midpoints stay just inside
    const mx = (out[i] + out[j]) / 2, my = (out[i + 1] + out[j + 1]) / 2;
    expect(pointInShape(ellipse, mx, my)).toBe(true);
    const r = Math.hypot((mx - ellipse.cx) / ellipse.rx, (my - ellipse.cy) / ellipse.ry);
    expect((1 - r) * Math.max(ellipse.rx, ellipse.ry)).toBeLessThanOrEqual(maxGap + 1e-9);
  }
});

test("shapeToPolygon closes and simplifies freehand strokes", () => {
  // A wobbly circle stroke with 400 samples and a closing duplicate.
  const pts = [];
  for (let i = 0; i < 400; i++) {
    const t = (i / 400) * Math.PI * 2, r = 50 + (i % 2 ? 0.05 : -0.05);
    pts.push(r * Math.cos(t), r * Math.sin(t));
  }
  const free = normaliseShape({ type: "freehand", points: [...pts, pts[0], pts[1]] });
  expect(free.points.length).toBe(800); // closing duplicate removed
  const outline = shapeToPolygon(free);
  expect(outline.length).toBeLessThan(free.points.length / 4);
  expect(outline.length).toBeGreaterThanOrEqual(6);
  expect(outline.slice(0, 2)).toEqual(free.points.slice(0, 2));
  expect(outline.slice(-2)).not.toEqual(outline.slice(0, 2)); // closed implicitly
  expect(pointInPolygon(outline, 0, 0)).toBe(true);
  expect(pointInPolygon(outline, 49, 0)).toBe(true);
  expect(pointInPolygon(outline, 52, 0)).toBe(false);
  expect(shapeToPolygon(free, { tolerance: 0 }).length).toBe(800); // no exactly-collinear samples
});

test("simplifyPath keeps endpoints and reduces points", () => {
  const line = [];
  for (let i = 0; i <= 100; i++) line.push(i, i % 2 ? 0.01 : -0.01);
  expect(simplifyPath(line, 0.1)).toEqual([0, -0.01, 100, -0.01]);
  const zig = [0, 0, 1, 0.01, 2, 0, 3, 5, 4, 0, 5, 0.01, 6, 0];
  // The spike is kept; its feet (2, 0) and (4, 0) lie 1.7 from the spike's chords.
  expect(simplifyPath(zig, 0.5)).toEqual([0, 0, 2, 0, 3, 5, 4, 0, 6, 0]);
  expect(simplifyPath(zig, 0)).toEqual(zig);
  expect(simplifyPath([1, 2, 3, 4], 10)).toEqual([1, 2, 3, 4]);
  expect(simplifyPath([1, 2], 10)).toEqual([1, 2]);
  expect(simplifyPath([], 1)).toEqual([]);
  // Closed loop (first == last): the far point is kept.
  expect(simplifyPath([0, 0, 1, 0.001, 5, 0, 1, -0.001, 0, 0], 0.1)).toEqual([0, 0, 5, 0, 0, 0]);
  // Long strokes do not hit a recursion limit.
  const long = [];
  for (let i = 0; i < 200000; i++) long.push(i, Math.sin(i / 1000) * 100);
  const s = simplifyPath(long, 0.5);
  expect(s.slice(0, 2)).toEqual([0, 0]);
  expect(s.slice(-2)).toEqual(long.slice(-2));
  expect(s.length).toBeLessThan(long.length / 50);
});

test("shapeBounds, translateShape and scaleShape", () => {
  expect(shapeBounds(rect)).toEqual({ minX: 10, minY: 20, maxX: 40, maxY: 60 });
  expect(shapeBounds(ellipse)).toEqual({ minX: -5, minY: -9, maxX: 15, maxY: -1 });
  const box = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  expect(shapeBounds(uShape, box)).toBe(box);
  expect(box).toEqual({ minX: 0, minY: 0, maxX: 3, maxY: 3 });
  expect(translateShape(rect, 1, -2)).toEqual({ ...rect, x: 11, y: 18 });
  expect(translateShape(ellipse, 1, 1)).toEqual({ ...ellipse, cx: 6, cy: -4 });
  expect(translateShape(uShape, 1, 0).points.slice(0, 4)).toEqual([1, 0, 4, 0]);
  expect(uShape.points.slice(0, 2)).toEqual([0, 0]); // input untouched
  expect(scaleShape(rect, 2, 2, 10, 20)).toEqual({ type: "rect", x: 10, y: 20, w: 60, h: 80 });
  expect(scaleShape(rect, -1, 1, 10, 0)).toEqual({ type: "rect", x: -20, y: 20, w: 30, h: 40 });
  expect(scaleShape(ellipse, -2, 0.5, 5, -5)).toEqual({ type: "ellipse", cx: 5, cy: -5, rx: 20, ry: 2 });
  expect(scaleShape(uShape, 2, 3).points.slice(0, 6)).toEqual([0, 0, 6, 0, 6, 9]);
  const f = scaleShape({ type: "freehand", points: [1, 1, 3, 1, 2, 3] }, 2, 2, 2, 2);
  expect(f).toEqual({ type: "freehand", points: [0, 0, 4, 0, 2, 4] });
});

test("bone space: round trip with rotation, scale and translation", () => {
  const deg = 37 * (Math.PI / 180), sx = 1.7, sy = 0.6, shear = 0.2;
  const bone = {
    a: Math.cos(deg) * sx, b: Math.cos(deg + Math.PI / 2 + shear) * sy,
    c: Math.sin(deg) * sx, d: Math.sin(deg + Math.PI / 2 + shear) * sy,
    worldX: 120.5, worldY: -42.25,
  };
  // Bone-local x axis maps to the rotated, scaled bone direction.
  const tip = fromBoneSpace([1, 0], bone);
  expect(tip[0]).toBeCloseTo(120.5 + Math.cos(deg) * sx, 12);
  expect(tip[1]).toBeCloseTo(-42.25 + Math.sin(deg) * sx, 12);
  const local = [0, 0, 10, 0, 3, -7, -5.5, 12.25];
  const world = fromBoneSpace(local, bone);
  expect(world.slice(0, 2)).toEqual([120.5, -42.25]);
  const back = toBoneSpace(world, bone);
  back.forEach((v, i) => expect(v).toBeCloseTo(local[i], 10));
  // In-place with a scratch array: a click converted without allocation.
  const scratch = [world[4], world[5]];
  expect(toBoneSpace(scratch, bone, scratch)).toBe(scratch);
  expect(scratch[0]).toBeCloseTo(3, 10);
  expect(scratch[1]).toBeCloseTo(-7, 10);
  // A hitbox follows the bone: the world click hits the shape stored in bone space.
  const tri = { type: "polygon", points: [0, 0, 10, 0, 0, 10] };
  const click = fromBoneSpace([2, 2], bone);
  const p = toBoneSpace(click, bone);
  expect(pointInShape(tri, p[0], p[1])).toBe(true);
  expect(toBoneSpace([1, 1], { a: 0, b: 0, c: 0, d: 1, worldX: 0, worldY: 0 })).toBeNull();
  expect(toBoneSpace([1, 1], { ...bone, worldX: NaN })).toBeNull();
});
