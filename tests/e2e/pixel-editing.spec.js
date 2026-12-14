/**
 * Unit tests (Node) for the DOM-free pixel-editing core: the edit-list format
 * and normaliseEdits, and every op through applyEdits on small hand-made images
 * with exact expected pixels; "smooth" resize through the resizeSmooth hook (a
 * fake here), its "no-resizer" skip without one, and old method names read as
 * "smooth". The real browser resize is tested in png-resize.spec.js.
 */
import { test, expect } from "playwright/test";
import { EDIT_LIST_VERSION, MAX_OPS, MAX_SIDE, OP_TYPES, RESIZE_METHODS, normaliseEdits, applyEdits } from "../../src/pixel-editing/edit-list.js";

// One letter per pixel; rows top to bottom.
const PALETTE = {
  ".": [0, 0, 0, 0], K: [0, 0, 0, 255], W: [255, 255, 255, 255], R: [255, 0, 0, 255],
  G: [0, 255, 0, 255], B: [0, 0, 255, 255], Y: [255, 255, 0, 255], C: [0, 255, 255, 255], M: [255, 0, 255, 255],
};
const pic = (rows) => ({
  width: rows[0].length,
  height: rows.length,
  data: new Uint8ClampedArray(rows.join("").split("").flatMap((ch) => PALETTE[ch])),
});
const letters = (image) => {
  const rows = [];
  for (let y = 0; y < image.height; y++) {
    let row = "";
    for (let x = 0; x < image.width; x++) {
      const px = Array.from(image.data.subarray((y * image.width + x) * 4, (y * image.width + x) * 4 + 4));
      row += Object.keys(PALETTE).find((k) => PALETTE[k].every((v, i) => v === px[i])) ?? "?";
    }
    rows.push(row);
  }
  return rows;
};
const px = (image, x, y) => Array.from(image.data.subarray((y * image.width + x) * 4, (y * image.width + x) * 4 + 4));
const run = (image, ...ops) => applyEdits(image, { v: 1, ops });
const SAMPLE = ["RGB", "YCM"]; // 3x2, every pixel distinct

test("normaliseEdits: junk input gives an empty v1 list", () => {
  const empty = { v: EDIT_LIST_VERSION, ops: [] };
  for (const raw of [undefined, null, 5, "x", {}, { ops: "no" }, { v: 2, ops: [{ op: "flip", axis: "h" }] }]) {
    expect(normaliseEdits(raw)).toEqual(empty);
  }
  expect(normaliseEdits([{ op: "flip", axis: "v" }])).toEqual({ v: 1, ops: [{ op: "flip", axis: "v" }] });
  expect(OP_TYPES).toEqual(["crop", "flip", "rotate", "resize", "adjust", "colourKey", "fill"]);
});

test("normaliseEdits drops junk ops, keeps order and cleans fields", () => {
  const raw = { v: 1, ops: [
    null, 7, { op: "toString" }, { op: "blur", radius: 2 },
    { op: "flip", axis: "h", extra: 1 },
    { op: "flip", axis: "x" },
    { op: "rotate", quarterTurns: 4 }, { op: "rotate", quarterTurns: 1.5 }, { op: "rotate", quarterTurns: -1 },
    { op: "crop", x: 10.4, y: 2, w: -4, h: 3 }, { op: "crop", x: 0, y: 0, w: 0, h: 5 }, { op: "crop", x: 0, y: 0, w: 2 },
    { op: "resize", w: 64.4, h: 1e9 }, { op: "resize", w: 0, h: 5 }, { op: "resize", w: 8, h: 8, method: "hqx" },
    { op: "resize", w: 8, h: 8, method: 3 },
    { op: "adjust", brightness: 3, hue: -0.5 }, { op: "adjust" }, { op: "adjust", contrast: "1" },
    { op: "colourKey", r: 300, g: -4, b: 10.6, tolerance: 2 }, { op: "colourKey", r: 0, g: 0 },
    { op: "fill", x: 2.9, y: -7.5, r: 1, g: 2, b: 3, tolerance: -1 }, { op: "fill", x: 0, y: 0, r: 1, g: 2, b: NaN },
  ] };
  expect(normaliseEdits(raw).ops).toEqual([
    { op: "flip", axis: "h" },
    { op: "rotate", quarterTurns: 3 },
    { op: "crop", x: 6, y: 2, w: 4, h: 3 },
    { op: "resize", w: 64, h: MAX_SIDE, method: "nearest" },
    { op: "resize", w: 8, h: 8, method: "hqx" },
    { op: "adjust", brightness: 1, contrast: 0, saturation: 0, hue: -0.5 },
    { op: "colourKey", r: 255, g: 0, b: 11, tolerance: 1, softness: 0 },
    { op: "fill", x: 2, y: -1, r: 1, g: 2, b: 3, a: 255, tolerance: 0 },
  ]);
  const once = normaliseEdits(raw);
  expect(normaliseEdits(once)).toEqual(once);
  const long = Array.from({ length: MAX_OPS + 5 }, (_, i) => ({ op: "rotate", quarterTurns: (i % 3) + 1 }));
  const capped = normaliseEdits(long).ops;
  expect(capped.length).toBe(MAX_OPS);
  expect(capped[MAX_OPS - 1]).toEqual({ op: "rotate", quarterTurns: ((MAX_OPS - 1) % 3) + 1 });
});

test("crop: exact rectangle, clamped overhang, skipped when outside", async () => {
  const image = pic(["RGBY", "CMKW", "BBRR"]);
  expect(letters((await run(image, { op: "crop", x: 1, y: 1, w: 2, h: 2 })).image)).toEqual(["MK", "BR"]);
  expect(letters((await run(image, { op: "crop", x: -5, y: 2, w: 7, h: 10 })).image)).toEqual(["BB"]);
  expect(letters((await run(image, { op: "crop", x: 3, y: 0, w: -2, h: 1 })).image)).toEqual(["GB"]);
  const outside = await run(image, { op: "crop", x: 4, y: 0, w: 2, h: 2 }, { op: "flip", axis: "h" });
  expect(outside.skipped).toEqual([{ index: 0, op: "crop", reason: "out-of-bounds" }]);
  expect(letters(outside.image)).toEqual(["YBGR", "WKMC", "RRBB"]);
});

test("flip: exact pixels, and flipping twice is the identity", async () => {
  const image = pic(SAMPLE);
  expect(letters((await run(image, { op: "flip", axis: "h" })).image)).toEqual(["BGR", "MCY"]);
  expect(letters((await run(image, { op: "flip", axis: "v" })).image)).toEqual(["YCM", "RGB"]);
  for (const axis of ["h", "v"]) {
    expect(letters((await run(image, { op: "flip", axis }, { op: "flip", axis })).image)).toEqual(SAMPLE);
  }
});

test("rotate: exact pixels clockwise, four turns are the identity", async () => {
  const image = pic(SAMPLE);
  expect(letters((await run(image, { op: "rotate", quarterTurns: 1 })).image)).toEqual(["YR", "CG", "MB"]);
  expect(letters((await run(image, { op: "rotate", quarterTurns: 2 })).image)).toEqual(["MCY", "BGR"]);
  expect(letters((await run(image, { op: "rotate", quarterTurns: 3 })).image)).toEqual(["BM", "GC", "RY"]);
  const quarter = { op: "rotate", quarterTurns: 1 };
  expect(letters((await run(image, quarter, quarter, quarter, quarter)).image)).toEqual(SAMPLE);
  expect(letters((await run(image, quarter, { op: "rotate", quarterTurns: 3 })).image)).toEqual(SAMPLE);
  // larger than one 64-pixel tile, odd sizes: four turns still give back every byte
  const big = { width: 131, height: 70, data: new Uint8ClampedArray(131 * 70 * 4).map((_, i) => (i * 37) % 251) };
  expect(Array.from((await run(big, quarter, quarter, quarter, quarter)).image.data)).toEqual(Array.from(big.data));
});

test("crop pixels refer to the image at that step", async () => {
  const out = await run(pic(SAMPLE), { op: "rotate", quarterTurns: 1 }, { op: "crop", x: 0, y: 1, w: 2, h: 2 });
  expect(letters(out.image)).toEqual(["CG", "MB"]);
});

test("resize nearest: exact up/down scaling; other methods are kept but skipped", async () => {
  const image = pic(["RG", "BY"]);
  expect(letters((await run(image, { op: "resize", w: 4, h: 4 })).image)).toEqual(["RRGG", "RRGG", "BBYY", "BBYY"]);
  expect(letters((await run(pic(["RG"]), { op: "resize", w: 3, h: 1 })).image)).toEqual(["RGG"]);
  const four = pic(["RRGG", "RRGG", "BBYY", "BBYY"]);
  expect(letters((await run(four, { op: "resize", w: 2, h: 2 })).image)).toEqual(["RG", "BY"]);
  const mixed = await run(image, { op: "resize", w: 8, h: 8, method: "pica" }, { op: "resize", w: 20000, h: 20000 }, { op: "flip", axis: "h" });
  expect(mixed.skipped).toEqual([
    { index: 0, op: "resize", reason: "unsupported-method" },
    { index: 1, op: "resize", reason: "too-large" },
  ]);
  expect(letters(mixed.image)).toEqual(["GR", "YB"]);
});

test("adjust: brightness, contrast, hue and saturation exact values, alpha kept", async () => {
  const grey = { width: 1, height: 1, data: new Uint8ClampedArray([100, 100, 100, 77]) };
  expect(px((await run(grey, { op: "adjust", brightness: 0.2 })).image, 0, 0)).toEqual([151, 151, 151, 77]);
  expect(px((await run(grey, { op: "adjust", contrast: 0.25 })).image, 0, 0)).toEqual([91, 91, 91, 77]);
  expect(px((await run(grey, { op: "adjust", contrast: -1 })).image, 0, 0)).toEqual([128, 128, 128, 77]);
  expect(px((await run(grey, { op: "adjust", hue: 0.37 })).image, 0, 0)).toEqual([100, 100, 100, 77]);
  const image = pic(["RGB"]);
  expect(letters((await run(image, { op: "adjust", hue: 2 / 3 })).image)).toEqual(["GBR"]);
  const half = (await run(image, { op: "adjust", hue: 1 })).image;
  expect(px(half, 0, 0)).toEqual([0, 170, 170, 255]);
  const flat = (await run(image, { op: "adjust", saturation: -1 })).image;
  expect([px(flat, 0, 0), px(flat, 2, 0)]).toEqual([[85, 85, 85, 255], [85, 85, 85, 255]]);
  expect(letters((await run(image, { op: "adjust", saturation: 0.5 })).image)).toEqual(["RGB"]);
});

test("colourKey: tolerance removes, softness fades, other pixels untouched", async () => {
  const image = { width: 5, height: 1, data: new Uint8ClampedArray([
    0, 0, 0, 255, 100, 0, 0, 255, 255, 0, 0, 255, 255, 255, 255, 255, 9, 9, 9, 0,
  ]) };
  const exact = (await run(image, { op: "colourKey", r: 0, g: 0, b: 0 })).image;
  expect(Array.from(exact.data)).toEqual([0, 0, 0, 0, 100, 0, 0, 255, 255, 0, 0, 255, 255, 255, 255, 255, 9, 9, 9, 0]);
  // red is 1/sqrt(3) = 0.577 of the max distance from black: inside the 0.5..0.7 soft band
  const soft = (await run(image, { op: "colourKey", r: 0, g: 0, b: 0, tolerance: 0.5, softness: 0.2 })).image;
  const fade = Math.round((255 * (1 / Math.sqrt(3) - 0.5)) / 0.2);
  expect(fade).toBe(99);
  expect(Array.from(soft.data)).toEqual([0, 0, 0, 0, 100, 0, 0, 0, 255, 0, 0, fade, 255, 255, 255, 255, 9, 9, 9, 0]);
  const hard = (await run(image, { op: "colourKey", r: 0, g: 0, b: 0, tolerance: 0.5 })).image;
  expect(hard.data[11]).toBe(255);
});

test("fill: 4-connected region only, around corners, never through diagonals", async () => {
  const image = pic([
    "WWKWW",
    "WKWKW",
    "KWWWK",
    "WKKKW",
    "WWWWW",
  ]);
  expect(letters((await run(image, { op: "fill", x: 2, y: 2, r: 255, g: 0, b: 0 })).image)).toEqual([
    "WWKWW",
    "WKRKW",
    "KRRRK",
    "WKKKW",
    "WWWWW",
  ]);
  // a U-shaped region filled from one arm reaches the other arm
  const cup = pic([".W.", ".W.", "..."]);
  expect(letters((await run(cup, { op: "fill", x: 0, y: 0, r: 0, g: 0, b: 255 })).image)).toEqual(["BWB", "BWB", "BBB"]);
  // filling a region with its own colour terminates and changes nothing
  expect(letters((await run(cup, { op: "fill", x: 1, y: 0, r: 255, g: 255, b: 255 })).image)).toEqual([".W.", ".W.", "..."]);
});

test("fill: tolerance includes near colours; seed outside is skipped", async () => {
  const image = { width: 3, height: 1, data: new Uint8ClampedArray([200, 200, 200, 255, 210, 195, 200, 255, 230, 200, 200, 255]) };
  const exact = (await run(image, { op: "fill", x: 0, y: 0, r: 0, g: 0, b: 0 })).image;
  expect(Array.from(exact.data)).toEqual([0, 0, 0, 255, 210, 195, 200, 255, 230, 200, 200, 255]);
  const near = (await run(image, { op: "fill", x: 0, y: 0, r: 0, g: 0, b: 0, tolerance: 10 / 255 })).image;
  expect(Array.from(near.data)).toEqual([0, 0, 0, 255, 0, 0, 0, 255, 230, 200, 200, 255]);
  const all = (await run(image, { op: "fill", x: 0, y: 0, r: 0, g: 0, b: 0, a: 0, tolerance: 0.2 })).image;
  expect(Array.from(all.data)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const outside = await run(image, { op: "fill", x: 3, y: 0, r: 0, g: 0, b: 0 });
  expect(outside.skipped).toEqual([{ index: 0, op: "fill", reason: "out-of-bounds" }]);
  expect(Array.from(outside.image.data)).toEqual(Array.from(image.data));
});

test("applyEdits never mutates its input and always returns a new image", async () => {
  const image = pic(["RGB", "YCM", "KWR"]);
  const before = Array.from(image.data);
  const ops = [
    { op: "adjust", brightness: 0.1, hue: 0.3, saturation: 0.2 }, { op: "colourKey", r: 255, g: 0, b: 0, tolerance: 0.1 },
    { op: "fill", x: 1, y: 1, r: 1, g: 2, b: 3 }, { op: "flip", axis: "v" }, { op: "rotate", quarterTurns: 1 },
    { op: "resize", w: 5, h: 4 }, { op: "crop", x: 1, y: 1, w: 2, h: 2 },
  ];
  for (const op of ops) {
    const out = (await run(image, op)).image;
    expect(out.data === image.data).toBe(false);
    expect(Array.from(image.data)).toEqual(before);
  }
  const copy = await applyEdits(image, { v: 1, ops: [] });
  expect(copy.image === image || copy.image.data === image.data).toBe(false);
  expect(copy).toEqual({ image: { width: 3, height: 3, data: copy.image.data }, skipped: [] });
  expect(Array.from(copy.image.data)).toEqual(before);
});

test("applyEdits reads ImageData-like and unaligned inputs; rejects bad images", async () => {
  const buffer = new ArrayBuffer(1 + 2 * 4);
  const unaligned = { width: 2, height: 1, data: new Uint8ClampedArray(buffer, 1, 8) };
  unaligned.data.set([...PALETTE.R, ...PALETTE.G]);
  expect(letters((await run(unaligned, { op: "flip", axis: "h" })).image)).toEqual(["GR"]);
  const bytes = { width: 2, height: 1, data: Uint8Array.from([...PALETTE.R, ...PALETTE.G]) };
  expect(letters((await run(bytes, { op: "rotate", quarterTurns: 1 })).image)).toEqual(["R", "G"]);
  expect(letters((await run(unaligned, { op: "resize", w: 4, h: 2 })).image)).toEqual(["RRGG", "RRGG"]);
  for (const bad of [null, { width: 2, height: 1, data: new Uint8ClampedArray(4) }, { width: 0, height: 0, data: new Uint8ClampedArray(0) }, { width: 1, height: 1, data: [0, 0, 0, 0] }]) {
    await expect(applyEdits(bad, [])).rejects.toThrow(TypeError);
  }
});

// Smooth resize: the core only calls the caller's hook. This fake records its
// calls and answers with a nearest resize, so results are exact.
const fakeResizer = (calls, answer) => async (image, w, h) => {
  calls.push([image.width, image.height, w, h]);
  if (answer) return answer(image, w, h);
  return (await applyEdits(image, [{ op: "resize", w, h }])).image;
};
const OLD_NAMES = ["lanczos3", "lanczos2", "hamming", "box"];

test("normaliseEdits reads the old smooth method names as smooth; others stay as written", () => {
  expect(RESIZE_METHODS).toEqual(["nearest", "smooth"]);
  const raw = [...OLD_NAMES, "smooth", "nearest", "Lanczos3", "hqx"].map((method) => ({ op: "resize", w: 4, h: 3, method }));
  const methods = normaliseEdits(raw).ops.map((op) => op.method);
  expect(methods).toEqual(["smooth", "smooth", "smooth", "smooth", "smooth", "nearest", "Lanczos3", "hqx"]);
  expect(normaliseEdits(normaliseEdits(raw))).toEqual(normaliseEdits(raw));
});

test("smooth resize without a hook is skipped as no-resizer; the rest of the list still runs", async () => {
  const image = pic(["RG", "BY"]);
  for (const method of ["smooth", "lanczos3"]) {
    const out = await run(image, { op: "resize", w: 4, h: 4, method }, { op: "flip", axis: "h" });
    expect(out.skipped, method).toEqual([{ index: 0, op: "resize", reason: "no-resizer" }]);
    expect(letters(out.image)).toEqual(["GR", "YB"]);
  }
  const notHook = await applyEdits(image, [{ op: "resize", w: 4, h: 4, method: "smooth" }], { resizeSmooth: "yes" });
  expect(notHook.skipped).toEqual([{ index: 0, op: "resize", reason: "no-resizer" }]);
  // limits and unknown names are reported first, hook or not
  const calls = [];
  const limits = await applyEdits(image, [{ op: "resize", w: 20000, h: 20000, method: "smooth" },
    { op: "resize", w: 4, h: 4, method: "Lanczos3" }], { resizeSmooth: fakeResizer(calls) });
  expect(limits.skipped).toEqual([
    { index: 0, op: "resize", reason: "too-large" },
    { index: 1, op: "resize", reason: "unsupported-method" },
  ]);
  expect(calls).toEqual([]);
});

test("smooth resize runs through the hook in list order; later ops see its result; input unchanged", async () => {
  const image = pic(["RG", "BY"]);
  const before = Array.from(image.data);
  const calls = [];
  const out = await applyEdits(image, [
    { op: "rotate", quarterTurns: 1 }, { op: "resize", w: 4, h: 4, method: "smooth" },
    { op: "crop", x: 2, y: 0, w: 2, h: 4 }, { op: "resize", w: 2, h: 1, method: "box" },
  ], { resizeSmooth: fakeResizer(calls) });
  expect(calls).toEqual([[2, 2, 4, 4], [2, 4, 2, 1]]);
  expect(out.skipped).toEqual([]);
  expect(letters(out.image)).toEqual(["GG"]);
  expect(Array.from(image.data)).toEqual(before);
  // a hook may answer with Uint8Array data or even its own input: the result is
  // still a new Uint8ClampedArray image
  const bytes = await applyEdits(image, [{ op: "resize", w: 1, h: 1, method: "smooth" }],
    { resizeSmooth: fakeResizer([], () => ({ width: 1, height: 1, data: Uint8Array.from(PALETTE.W) })) });
  expect([bytes.image.data.constructor, letters(bytes.image)]).toEqual([Uint8ClampedArray, ["W"]]);
  const same = await applyEdits(image, [{ op: "resize", w: 2, h: 2, method: "smooth" }],
    { resizeSmooth: fakeResizer([], (input) => input) });
  expect(same.image.data.buffer).not.toBe(image.data.buffer);
  expect(letters(same.image)).toEqual(["RG", "BY"]);
  expect(Array.from(image.data)).toEqual(before);
});

test("smooth resize hook failures reject applyEdits", async () => {
  const image = pic(["RG", "BY"]);
  const list = [{ op: "resize", w: 3, h: 3, method: "smooth" }];
  const wrongSize = fakeResizer([], () => pic(["RG", "BY"]));
  await expect(applyEdits(image, list, { resizeSmooth: wrongSize })).rejects.toThrow(TypeError);
  await expect(applyEdits(image, list, { resizeSmooth: fakeResizer([], () => null) })).rejects.toThrow(TypeError);
  const failing = async () => { throw new Error("resize-failed"); };
  await expect(applyEdits(image, list, { resizeSmooth: failing })).rejects.toThrow("resize-failed");
});
