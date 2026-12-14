/**
 * Unit tests (Node) for the DOM-free hitbox shape core in src/drawing/:
 * normalising saved shapes (polygon / stroke), drawing aids, path
 * simplification and smoothing, hit-testing, bounds/translate/scale and
 * bone-space transforms.
 */
import { test, expect } from "playwright/test";
import { SHAPE_TYPES, MAX_VERTICES, normaliseShape } from "../../src/drawing/shapes.js";
import {
  ELLIPSE_SEGMENTS, rectPolygon, squarePolygon, ellipsePolygon, circlePolygon, lassoPolygon,
} from "../../src/drawing/drawing-aids.js";
import { SMOOTH_ITERATIONS, simplifyPath, smoothPath } from "../../src/drawing/path-filters.js";
import { pointInShape, pointInPolygon, pointNearPath } from "../../src/drawing/hit-test.js";
import { shapeBounds, translateShape, scaleShape } from "../../src/drawing/shape-geometry.js";
import { toBoneSpace, fromBoneSpace } from "../../src/drawing/bone-space.js";

// A "U" shape: concave, with a notch from y=1 up to y=3 between x=1 and x=2.
const uShape = { type: "polygon", points: [0, 0, 3, 0, 3, 3, 2, 3, 2, 1, 1, 1, 1, 3, 0, 3] };
// An "L" stroke: (0,0) -> (10,0) -> (10,10), 2 units thick.
const ell = { type: "stroke", points: [0, 0, 10, 0, 10, 10], width: 2 };

test("normaliseShape saves polygon and stroke only, rejects old types and junk", () => {
  expect(SHAPE_TYPES).toEqual(["polygon", "stroke"]);
  expect(normaliseShape({ ...uShape, id: "x", extra: 1 })).toEqual(uShape);
  expect(normaliseShape({ ...ell, radius: 3 })).toEqual(ell);
  expect(normaliseShape({ type: "stroke", points: [4, 5], width: 1 })).toEqual({ type: "stroke", points: [4, 5], width: 1 }); // a dot
  for (const junk of [
    null, undefined, 5, "polygon", [], {}, { type: "toString" },
    // Drawing aids and the old freehand type are not saved types.
    { type: "rect", x: 0, y: 0, w: 1, h: 1 }, { type: "ellipse", cx: 0, cy: 0, rx: 1, ry: 1 },
    { type: "circle", cx: 0, cy: 0, r: 1 }, { type: "freehand", points: [0, 0, 1, 0, 0, 1] },
    { type: "polygon", points: [0, 0, 1, 1] }, { type: "polygon", points: "0,0,1,0,0,1" },
    { type: "polygon", points: { length: 6 } }, { type: "polygon", points: [0, 0, 1, 1, 2, 2, 3, 3] },
    { type: "polygon", points: [0, 0, 0, 0, 1, 0, 1, 0] },
    { type: "stroke", points: [0, 0, 1, 1] }, { type: "stroke", points: [0, 0, 1, 1], width: 0 },
    { type: "stroke", points: [0, 0, 1, 1], width: -2 }, { type: "stroke", points: [0, 0, 1, 1], width: "2" },
    { type: "stroke", points: [0, 0, 1, 1], width: Infinity }, { type: "stroke", points: [], width: 1 },
    { type: "stroke", points: [NaN, 0], width: 1 }, { type: "stroke", points: "0,0", width: 1 },
  ]) expect(normaliseShape(junk)).toBeNull();
});

test("normaliseShape cleans points and caps vertex counts", () => {
  const messy = { type: "polygon", points: [0, 0, 0, 0, 4, 0, NaN, 1, 4, 4, "x", 2, 0, 4, 0, 0, 7] };
  expect(normaliseShape(messy)).toEqual({ type: "polygon", points: [0, 0, 4, 0, 4, 4, 0, 4] });
  expect(messy.points.length).toBe(17); // input untouched
  // A figure-eight has area even though its signed lobes cancel out.
  expect(normaliseShape({ type: "polygon", points: [0, 0, 2, 2, 2, 0, 0, 2] })?.points).toEqual([0, 0, 2, 2, 2, 0, 0, 2]);
  // Strokes drop junk and repeats but keep a return to the start (open path, not a closing copy).
  const loop = normaliseShape({ type: "stroke", points: [0, 0, 0, 0, 5, 0, NaN, 3, 5, 5, 0, 0], width: 1 });
  expect(loop.points).toEqual([0, 0, 5, 0, 5, 5, 0, 0]);
  expect(normaliseShape({ type: "stroke", points: [0, 0, 1, 1, 2, 2], width: 1 }).points).toEqual([0, 0, 1, 1, 2, 2]); // straight is fine
  const many = [];
  for (let i = 0; i < 5000; i++) many.push(Math.cos((i / 5000) * Math.PI * 2) * 100, Math.sin((i / 5000) * Math.PI * 2) * 100);
  for (const raw of [{ type: "polygon", points: many }, { type: "stroke", points: many, width: 3 }]) {
    const capped = normaliseShape(raw);
    expect(capped.points.length).toBe(MAX_VERTICES * 2);
    expect(capped.points.slice(0, 2)).toEqual(many.slice(0, 2));
    expect(capped.points.slice(-2)).toEqual(many.slice(-2));
  }
});

test("rect and square aids produce normalised corner polygons", () => {
  const r = rectPolygon(10, 20, 30, 40);
  expect(r).toEqual({ type: "polygon", points: [10, 20, 40, 20, 40, 60, 10, 60] });
  expect(normaliseShape(r)).toEqual(r);
  expect(rectPolygon(40, 60, -30, -40)).toEqual(r); // dragged from the opposite corner
  expect(rectPolygon(40, 20, -30, 40)).toEqual(r);
  expect(squarePolygon(1, 2, 3)).toEqual({ type: "polygon", points: [1, 2, 4, 2, 4, 5, 1, 5] });
  expect(squarePolygon(4, 5, -3)).toEqual(squarePolygon(1, 2, 3));
  expect(pointInShape(r, 25, 40)).toBe(true);
  expect(pointInShape(r, 40.0001, 30)).toBe(false);
  expect(pointInShape(r, 25, 19.9999)).toBe(false);
  for (const bad of [[0, 0, 0, 5], [0, 0, 5, 0], [NaN, 0, 1, 1], [0, 0, Infinity, 1], [0, "1", 1, 1]]) {
    expect(rectPolygon(...bad)).toBeNull();
  }
  expect(squarePolygon(0, 0, 0)).toBeNull();
});

test("ellipse and circle aids: vertex count and accuracy", () => {
  const e = { cx: 5, cy: -5, rx: 10, ry: 4 };
  expect(ellipsePolygon(e.cx, e.cy, e.rx, e.ry).points.length).toBe(ELLIPSE_SEGMENTS.default * 2);
  expect(ellipsePolygon(e.cx, e.cy, e.rx, e.ry, 2).points.length).toBe(ELLIPSE_SEGMENTS.min * 2);
  expect(ellipsePolygon(e.cx, e.cy, e.rx, e.ry, 1e6).points.length).toBe(ELLIPSE_SEGMENTS.max * 2);
  expect(ellipsePolygon(e.cx, e.cy, -e.rx, e.ry, 16)).toEqual(ellipsePolygon(e.cx, e.cy, e.rx, e.ry, 16));
  const n = 64, poly = ellipsePolygon(e.cx, e.cy, e.rx, e.ry, n), out = poly.points;
  expect(poly.type).toBe("polygon");
  expect(out.length).toBe(n * 2);
  expect(out.slice(0, 2)).toEqual([15, -5]); // starts at angle 0
  const maxGap = Math.max(e.rx, e.ry) * (1 - Math.cos(Math.PI / n));
  for (let i = 0; i < out.length; i += 2) {
    const u = (out[i] - e.cx) / e.rx, v = (out[i + 1] - e.cy) / e.ry;
    expect(u * u + v * v).toBeCloseTo(1, 12); // every vertex lies on the ellipse
    const j = (i + 2) % out.length; // chord midpoints stay just inside
    const mx = (out[i] + out[j]) / 2, my = (out[i + 1] + out[j + 1]) / 2;
    const r = Math.hypot((mx - e.cx) / e.rx, (my - e.cy) / e.ry);
    expect(r).toBeLessThanOrEqual(1);
    expect((1 - r) * Math.max(e.rx, e.ry)).toBeLessThanOrEqual(maxGap + 1e-9);
    expect(pointInShape(poly, mx * 0.999 + e.cx * 0.001, my * 0.999 + e.cy * 0.001)).toBe(true);
  }
  expect(pointInShape(poly, 5, -5)).toBe(true);
  expect(pointInShape(poly, 14, -2)).toBe(false); // inside the bounds, outside the curve
  const c = circlePolygon(1, 2, 3, 32);
  expect(c).toEqual(ellipsePolygon(1, 2, 3, 3, 32));
  for (let i = 0; i < c.points.length; i += 2) expect(Math.hypot(c.points[i] - 1, c.points[i + 1] - 2)).toBeCloseTo(3, 12);
  expect(ellipsePolygon(0, 0, 0, 1)).toBeNull();
  expect(circlePolygon(0, 0, NaN)).toBeNull();
});

test("lassoPolygon closes and simplifies freehand outlines", () => {
  // A wobbly circle lasso with 400 samples and a closing duplicate.
  const pts = [];
  for (let i = 0; i < 400; i++) {
    const t = (i / 400) * Math.PI * 2, r = 50 + (i % 2 ? 0.05 : -0.05);
    pts.push(r * Math.cos(t), r * Math.sin(t));
  }
  const lasso = lassoPolygon([...pts, pts[0], pts[1]]);
  expect(lasso.type).toBe("polygon");
  expect(normaliseShape(lasso)).toEqual(lasso);
  expect(lasso.points.length).toBeLessThan(800 / 4);
  expect(lasso.points.length).toBeGreaterThanOrEqual(6);
  expect(lasso.points.slice(0, 2)).toEqual(pts.slice(0, 2));
  expect(lasso.points.slice(-2)).not.toEqual(lasso.points.slice(0, 2)); // closed implicitly
  expect(pointInShape(lasso, 0, 0)).toBe(true);
  expect(pointInShape(lasso, 49, 0)).toBe(true);
  expect(pointInShape(lasso, 52, 0)).toBe(false);
  expect(lassoPolygon([...pts, pts[0], pts[1]], 0).points.length).toBe(800); // no exactly-collinear samples
  expect(lassoPolygon(pts.slice(0, 6), 1e9).points).toEqual(pts.slice(0, 6)); // too few left: unsimplified
  // Simplifying to a collinear set (the far point and a tail) falls back to the cleaned outline.
  expect(lassoPolygon([0, 0, 5, 0, 1, 0.01, -3, 0], 1).points).toEqual([0, 0, 5, 0, 1, 0.01, -3, 0]);
  expect(lassoPolygon([0, 0, 1, 1, 2, 2])).toBeNull();
  expect(lassoPolygon("nope")).toBeNull();
});

test("pointInShape: concave polygons use even-odd", () => {
  expect(pointInShape(uShape, 0.5, 2)).toBe(true); // left arm
  expect(pointInShape(uShape, 2.5, 2)).toBe(true); // right arm
  expect(pointInShape(uShape, 1.5, 0.5)).toBe(true); // base
  expect(pointInShape(uShape, 1.5, 2)).toBe(false); // in the notch
  expect(pointInShape(uShape, 0.5, 1)).toBe(true); // ray runs along the notch floor, through two vertices
  expect(pointInShape(uShape, 2.5, 1)).toBe(true);
  expect(pointInShape(uShape, -0.1, 1)).toBe(false);
  expect(pointInShape(uShape, 3.5, 1.5)).toBe(false);
  // Self-crossing figure-eight: both lobes inside, the crossing gap outside.
  const eight = { type: "polygon", points: [0, 0, 2, 2, 2, 0, 0, 2] };
  expect(pointInShape(eight, 0.2, 1)).toBe(true);
  expect(pointInShape(eight, 1.8, 1)).toBe(true);
  expect(pointInShape(eight, 1, 0.2)).toBe(false);
  expect(pointInPolygon([0, 0, 1, 1], 0.5, 0.5)).toBe(false); // too few vertices
  expect(pointInShape({ type: "bogus" }, 0, 0)).toBe(false);
  expect(pointInShape(null, 0, 0)).toBe(false);
});

test("pointInShape: strokes are hit within width / 2, with round caps and joins", () => {
  expect(pointInShape(ell, 5, 0)).toBe(true); // on the path
  expect(pointInShape(ell, 5, 1)).toBe(true); // edge (exactly width / 2) counts
  expect(pointInShape(ell, 5, -1.0001)).toBe(false);
  expect(pointInShape(ell, 9, 5)).toBe(true); // second segment
  expect(pointInShape(ell, 11.0001, 5)).toBe(false);
  // Round start cap: a disc around (0, 0), not a square.
  expect(pointInShape(ell, -0.7, 0.7)).toBe(true);
  expect(pointInShape(ell, -0.8, 0.8)).toBe(false); // inside a square cap, outside the round one
  expect(pointInShape(ell, -1.0001, 0)).toBe(false);
  // Round end cap at (10, 10).
  expect(pointInShape(ell, 10, 11)).toBe(true);
  expect(pointInShape(ell, 10.8, 10.8)).toBe(false);
  // Round join at the outer corner (10, 0): distance from the corner decides.
  expect(pointInShape(ell, 10.7, -0.7)).toBe(true);
  expect(pointInShape(ell, 10.8, -0.8)).toBe(false); // a miter join would include this
  // A one-vertex stroke is a dot.
  const dot = { type: "stroke", points: [3, 4], width: 2 };
  expect(pointInShape(dot, 3.6, 4.7)).toBe(true);
  expect(pointInShape(dot, 3.8, 4.8)).toBe(false);
  expect(pointNearPath([0, 0, 0, 0, 4, 0], 2, 0.5, 0.5)).toBe(true); // zero-length segment tolerated
  expect(pointNearPath([], 0, 0, 1)).toBe(false);
  expect(pointNearPath([0, 0, 1, 0], 0, 0, NaN)).toBe(false);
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

test("smoothPath: Chaikin keeps open endpoints and closes closed paths", () => {
  const open = [0, 0, 4, 0, 4, 4];
  const once = smoothPath(open, { iterations: 1 });
  expect(once).toEqual([0, 0, 1, 0, 3, 0, 4, 1, 4, 3, 4, 4]);
  expect(open).toEqual([0, 0, 4, 0, 4, 4]); // input untouched
  for (const k of [2, 3, 5]) {
    const s = smoothPath(open, { iterations: k });
    expect(s.length).toBe(open.length * 2 ** k);
    expect(s.slice(0, 2)).toEqual([0, 0]);
    expect(s.slice(-2)).toEqual([4, 4]);
    expect(s.every(Number.isFinite)).toBe(true);
  }
  expect(smoothPath(open).length).toBe(open.length * 2 ** SMOOTH_ITERATIONS.default);
  expect(smoothPath(open, { iterations: 99 }).length).toBe(open.length * 2 ** SMOOTH_ITERATIONS.max);
  expect(smoothPath(open, { iterations: 0 })).toEqual(open);
  expect(smoothPath(open, { iterations: 0 })).not.toBe(open);
  expect(smoothPath([0, 0, 5, 5], { iterations: 3 })).toEqual([0, 0, 5, 5]); // a straight segment stays
  // Closed: the square's corners are all cut, including at the closing edge.
  const square = [0, 0, 4, 0, 4, 4, 0, 4];
  expect(smoothPath(square, { iterations: 1, closed: true })).toEqual([1, 0, 3, 0, 4, 1, 4, 3, 3, 4, 1, 4, 0, 3, 0, 1]);
  const round = smoothPath(square, { iterations: 4, closed: true });
  expect(round.length).toBe(square.length * 16);
  const roundShape = normaliseShape({ type: "polygon", points: round });
  expect(roundShape.points).toEqual(round); // a valid saved polygon, no closing copy
  expect(pointInShape(roundShape, 2, 2)).toBe(true);
  expect(pointInShape(roundShape, 0.1, 0.1)).toBe(false); // corner rounded off
  for (let i = 0; i < round.length; i++) expect(round[i] >= 0 && round[i] <= 4).toBe(true); // stays in the hull
});

test("shapeBounds, translateShape and scaleShape", () => {
  const box = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  expect(shapeBounds(uShape, box)).toBe(box);
  expect(box).toEqual({ minX: 0, minY: 0, maxX: 3, maxY: 3 });
  expect(shapeBounds(ell)).toEqual({ minX: -1, minY: -1, maxX: 11, maxY: 11 }); // grown by width / 2
  expect(shapeBounds({ type: "stroke", points: [3, 4], width: 2 })).toEqual({ minX: 2, minY: 3, maxX: 4, maxY: 5 });
  expect(translateShape(uShape, 1, 0).points.slice(0, 4)).toEqual([1, 0, 4, 0]);
  expect(uShape.points.slice(0, 2)).toEqual([0, 0]); // input untouched
  expect(translateShape(ell, 1, -2)).toEqual({ type: "stroke", points: [1, -2, 11, -2, 11, 8], width: 2 });
  expect(scaleShape(uShape, 2, 3).points.slice(0, 6)).toEqual([0, 0, 6, 0, 6, 9]);
  const t = scaleShape({ type: "polygon", points: [1, 1, 3, 1, 2, 3] }, 2, 2, 2, 2);
  expect(t).toEqual({ type: "polygon", points: [0, 0, 4, 0, 2, 4] });
  expect(scaleShape(ell, 2, 2)).toEqual({ type: "stroke", points: [0, 0, 20, 0, 20, 20], width: 4 });
  expect(scaleShape(ell, -1, 3, 10, 0)).toEqual({ type: "stroke", points: [20, 0, 10, 0, 10, 30], width: 4 }); // mean |scale| = 2
  expect(ell).toEqual({ type: "stroke", points: [0, 0, 10, 0, 10, 10], width: 2 }); // input untouched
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
  // Strokes too: width is in bone-local units, so it follows the bone's scale.
  const brush = { type: "stroke", points: [0, 0, 10, 0], width: 2 };
  const onBrush = toBoneSpace(fromBoneSpace([5, 0.9], bone), bone);
  const offBrush = toBoneSpace(fromBoneSpace([5, 1.1], bone), bone);
  expect(pointInShape(brush, onBrush[0], onBrush[1])).toBe(true);
  expect(pointInShape(brush, offBrush[0], offBrush[1])).toBe(false);
  expect(toBoneSpace([1, 1], { a: 0, b: 0, c: 0, d: 1, worldX: 0, worldY: 0 })).toBeNull();
  expect(toBoneSpace([1, 1], { ...bone, worldX: NaN })).toBeNull();
});
