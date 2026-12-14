/**
 * Unit tests (Node) for the perspective solver: a synthetic pinhole camera
 * renders guides, the solver must recover the heights it would draw.
 */
import { test, expect } from "playwright/test";
import {
  solvePerspective,
  poseBand,
  cmToFtIn,
  ftInToCm,
  DEFAULT_GUIDE_HEIGHT_CM,
} from "../../src/guides/perspective.js";
import { poseLabel, formatHeight, formatLength } from "../../src/editor/guide-tools/perspective/height-text.js";
import { NEEDS_TEXT, needsText, noteText } from "../../src/editor/guide-tools/perspective/solver-text.js";

const FRAME = { w: 1280, h: 720 };

/** Pinhole camera: height camH (m), pitched down by `pitchDeg`, rolled by
 *  `rollDeg`, focal f in units of the larger frame side. */
function camera({ camH = 1.6, pitchDeg = 8, rollDeg = 0, f = 1.1 } = {}) {
  const S = Math.max(FRAME.w, FRAME.h);
  const th = (pitchDeg * Math.PI) / 180;
  const z = [0, Math.cos(th), -Math.sin(th)];
  const x0 = [1, 0, 0];
  const y0 = [0, -Math.sin(th), -Math.cos(th)]; // image y points down
  const r = (rollDeg * Math.PI) / 180;
  const x = x0.map((v, i) => Math.cos(r) * v + Math.sin(r) * y0[i]);
  const y = y0.map((v, i) => Math.cos(r) * v - Math.sin(r) * x0[i]);
  const C = [0, 0, camH];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return (X, Y, Z) => {
    const d = [X - C[0], Y - C[1], Z - C[2]];
    const pc = [dot(x, d), dot(y, d), dot(z, d)];
    return { x: (f * pc[0]) / pc[2] * S + FRAME.w / 2, y: (f * pc[1]) / pc[2] * S + FRAME.h / 2 };
  };
}

const heightAt = (P, X, Y, H) => {
  const a = P(X, Y, 0);
  const b = P(X, Y, H);
  return { foot: a, px: Math.hypot(b.x - a.x, b.y - a.y) };
};

test("two height posts (the 4-point mode) predict heights elsewhere", () => {
  const P = camera();
  const H = DEFAULT_GUIDE_HEIGHT_CM / 100;
  const els = [
    { id: "a", type: "post", foot: P(-2, 4, 0), head: P(-2, 4, H), heightCm: DEFAULT_GUIDE_HEIGHT_CM },
    { id: "b", type: "post", foot: P(2.5, 12, 0), head: P(2.5, 12, H), heightCm: DEFAULT_GUIDE_HEIGHT_CM },
  ];
  const r = solvePerspective(els, FRAME);
  expect(r.status).toBe("absolute");
  expect(r.rollAssumed).toBe(true);
  for (const [X, Y] of [[0, 6], [1, 9], [-1.5, 20]]) {
    const t = heightAt(P, X, Y, 1);
    const got = r.pxPerMeter(t.foot.x, t.foot.y);
    expect(Math.abs(got - t.px) / t.px).toBeLessThan(0.04);
  }
});

test("side lines (8 points) recover horizon and scale, even with camera roll", () => {
  const P = camera({ rollDeg: 3, pitchDeg: 5 });
  const H = 1.8288;
  const side = (id, X) => ({
    id,
    type: "side",
    bottom: [P(X, 3, 0), P(X, 15, 0)],
    top: [P(X, 4, H), P(X, 18, H)],
    heightCm: 182.88,
  });
  const r = solvePerspective([side("l", -3), side("r", 3)], FRAME);
  expect(r.status).toBe("absolute");
  expect(r.rollAssumed).toBe(false);
  for (const [X, Y] of [[0, 5], [1, 10], [-2, 25]]) {
    const t = heightAt(P, X, Y, 1);
    expect(Math.abs(r.pxPerMeter(t.foot.x, t.foot.y) - t.px) / t.px).toBeLessThan(0.05);
  }
  // Above the horizon there is no ground.
  const sky = P(0, 1000, 50);
  expect(r.pxPerMeter(sky.x, sky.y)).toBeLessThanOrEqual(0);
});

test("ground rectangle: with a size it is absolute, without a size relative", () => {
  const P = camera({ pitchDeg: 12, camH: 2.2, f: 0.9 });
  const corners = [P(-2, 5, 0), P(3, 5, 0), P(3, 15, 0), P(-2, 15, 0)];
  const sized = solvePerspective([{ id: "pool", type: "rect", corners, widthCm: 500, lengthCm: 1000 }], FRAME);
  expect(sized.status).toBe("absolute");
  for (const [X, Y] of [[0, 7], [2, 12], [-4, 20]]) {
    const t = heightAt(P, X, Y, 1);
    expect(Math.abs(sized.pxPerMeter(t.foot.x, t.foot.y) - t.px) / t.px).toBeLessThan(0.08);
  }
  const rel = solvePerspective([{ id: "pool", type: "rect", corners }], FRAME);
  expect(rel.status).toBe("relative");
  // Relative: ratios between two spots still match.
  const a = heightAt(P, 0, 6, 1);
  const b = heightAt(P, 1, 14, 1);
  const ratio = rel.pxPerMeter(a.foot.x, a.foot.y, 1) / rel.pxPerMeter(b.foot.x, b.foot.y, 1);
  expect(Math.abs(ratio - a.px / b.px) / (a.px / b.px)).toBeLessThan(0.08);
  // An eye-test reference (a post) upgrades it to absolute.
  const ref = heightAt(P, 1, 8, 1.7);
  const P2 = P(1, 8, 1.7);
  const withRef = solvePerspective(
    [{ id: "pool", type: "rect", corners }, { id: "eye", type: "post", foot: ref.foot, head: P2, heightCm: 170, eyeTest: true }],
    FRAME
  );
  expect(withRef.status).toBe("absolute");
  expect(withRef.references).toHaveLength(1);
  expect(Math.abs(withRef.references[0].error)).toBeLessThan(0.05);
});

test("insufficient guides say what is missing", () => {
  const P = camera();
  const one = solvePerspective([{ id: "a", type: "post", foot: P(0, 5, 0), head: P(0, 5, 1.8), heightCm: 180 }], FRAME);
  expect(one.status).toBe("insufficient");
  expect(one.needs).toBe("one-reference");
  expect(needsText(one)).toMatch(/second/);
  expect(solvePerspective([], FRAME).status).toBe("empty");
});

test("pose bands include their lower edge and clamp out-of-range scales", () => {
  expect(poseBand(0.1)).toBe("lying");
  expect(poseBand(0.24999999999)).toBe("sitting"); // float noise rounds up to the edge
  expect(poseBand(0.9)).toBe("standing");
  expect(poseBand(1.5)).toBe("stilts");
  expect(poseBand(5)).toBe("stilts");
  expect(poseBand(0)).toBe("lying");
});

test("pose labels (displayed text is unchanged)", () => {
  expect(poseLabel(0.1)).toBe("lying down");
  expect(poseLabel(0.25)).toBe("sitting");
  expect(poseLabel(0.75)).toBe("leaning");
  expect(poseLabel(0.9)).toBe("standing");
  expect(poseLabel(1)).toBe("standing");
  expect(poseLabel(1.1)).toBe("on tiptoes / in high heels");
  expect(poseLabel(1.2)).toBe("jumping / midair / elevated");
  expect(poseLabel(1.5)).toBe("S T I L T S");
  expect(poseLabel(2)).toBe("S T I L T S");
});

test("height units", () => {
  expect(formatHeight(167.64)).toBe("5′6″");
  expect(formatHeight(182.88)).toBe("6′0″");
  expect(formatHeight(167.64, "metric")).toBe("168 cm");
  expect(formatHeight(170.18)).toBe("5′7″");
  expect(formatHeight(171.45)).toBe("5′7.5″");
  expect(formatHeight(NaN)).toBe("—");
  expect(formatLength(250)).toBe("8′2.5″");
  expect(formatLength(250, "metric")).toBe("250 cm");
  expect(formatLength(1250, "metric")).toBe("12.50 m");
  expect(cmToFtIn(ftInToCm(5, 11.5))).toEqual({ ft: 5, inch: 11.5 });
});

test("solver codes map to the panel's text (unchanged wording)", () => {
  expect(needsText(solvePerspective([], FRAME))).toBe("Add a guide to start.");
  expect(needsText({ needs: "" })).toBe("");
  expect(NEEDS_TEXT["same-distance"]).toBe("The references are all at the same distance: add one nearer or farther away.");
  expect(NEEDS_TEXT["no-depth-change"]).toBe("Height is calibrated, but the guides do not show a change with depth. Add a receding ground guide for perspective scaling.");
  expect(NEEDS_TEXT["parallel-lines"]).toBe("The guide's lines are parallel on screen: the horizon cannot be found. Add a height reference.");
  expect(NEEDS_TEXT["flat-guide"]).toBe("No perspective found (the guide looks flat). Add height references instead.");
  expect(noteText({ ok: false, note: "points-overlap" })).toBe("points overlap");
  expect(noteText({ ok: true, note: "camera-height", cameraHeightM: 1.6049 })).toBe("camera ≈ 1.60 m up");
  expect(noteText({ ok: true })).toBe("");
  for (const code of Object.keys(NEEDS_TEXT)) expect(NEEDS_TEXT[code]).toMatch(/\.$/);
});
