/**
 * Unit tests (Node) for the DOM-free pixel-editing core: the edit-list format
 * and normaliseEdits, and every op through applyEdits on small hand-made images
 * with exact expected pixels; smooth (pica) resize by properties: size, no dark
 * fringes at transparent edges, identical bytes on every run.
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
    { op: "resize", w: 5, h: 2, method: "lanczos3" },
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
  expect(letters((await run(unaligned, { op: "resize", w: 4, h: 2, method: "box" })).image)).toEqual(["RRGG", "RRGG"]);
  for (const bad of [null, { width: 2, height: 1, data: new Uint8ClampedArray(4) }, { width: 0, height: 0, data: new Uint8ClampedArray(0) }, { width: 1, height: 1, data: [0, 0, 0, 0] }]) {
    await expect(applyEdits(bad, [])).rejects.toThrow(TypeError);
  }
});

// Smooth resize. Sprite: one colour on transparent black (the worst case for
// dark halos), a hard-edged block with a half-transparent ring around it.
const SPRITE_RGB = [200, 120, 40];
const SMOOTH = ["lanczos3", "lanczos2", "hamming", "box"];
const sprite = (hidden = [0, 0, 0]) => {
  const width = 24, height = 16, data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const inner = x >= 7 && x < 17 && y >= 5 && y < 11;
      const ring = x >= 6 && x < 18 && y >= 4 && y < 12;
      data.set(inner || ring ? [...SPRITE_RGB, inner ? 255 : 128] : [...hidden, 0], (y * width + x) * 4);
    }
  }
  return { width, height, data };
};
// Largest visible darkening of any pixel: per channel (source - result) * alpha / 255,
// i.e. how much darker it looks composited. Straight-alpha filtering without
// premultiplying pulls the black under transparent pixels in (tens of levels).
const darkFringe = (image) => {
  let worst = 0;
  for (let i = 0; i < image.data.length; i += 4) {
    for (let c = 0; c < 3; c++) worst = Math.max(worst, ((SPRITE_RGB[c] - image.data[i + c]) * image.data[i + 3]) / 255);
  }
  return worst;
};

test("smooth resize: each method sizes exactly, filters edges and has no dark fringes", async () => {
  expect(RESIZE_METHODS).toEqual(["nearest", ...SMOOTH]);
  for (const method of SMOOTH) {
    for (const [w, h] of [[48, 32], [12, 8], [37, 9]]) {
      const { image, skipped } = await run(sprite(), { op: "resize", w, h, method });
      expect(skipped, `${method} ${w}x${h}`).toEqual([]);
      expect([image.width, image.height, image.data.length, image.data.constructor]).toEqual([w, h, w * h * 4, Uint8ClampedArray]);
      expect(darkFringe(image), `${method} ${w}x${h} darkening`).toBeLessThanOrEqual(1);
      const alphas = new Set();
      for (let i = 3; i < image.data.length; i += 4) alphas.add(image.data[i]);
      expect(alphas.has(0) && alphas.has(255), `${method} ${w}x${h} keeps clear and solid areas`).toBe(true);
      if (method !== "box") expect(alphas.size, `${method} ${w}x${h} blends edges`).toBeGreaterThan(3);
    }
  }
});

test("smooth resize: identical bytes on every run, whatever colour hides under alpha 0", async () => {
  for (const method of SMOOTH) {
    const ops = [{ op: "resize", w: 37, h: 9, method }, { op: "resize", w: 19, h: 30, method }];
    const first = Array.from((await run(sprite(), ...ops)).image.data);
    expect(Array.from((await run(sprite(), ...ops)).image.data), method).toEqual(first);
    expect(Array.from((await run(sprite([255, 255, 255]), ...ops)).image.data), `${method} hidden white`).toEqual(first);
  }
  // opaque input stays fully opaque
  const opaque = await run(pic(["RG", "BY"]), { op: "resize", w: 5, h: 3, method: "lanczos3" });
  for (let i = 3; i < opaque.image.data.length; i += 4) expect(opaque.image.data[i]).toBe(255);
});

test("smooth resize keeps its place in a list: later ops see its result; limits still apply", async () => {
  const out = await run(sprite(), { op: "resize", w: 48, h: 32, method: "hamming" }, { op: "crop", x: 0, y: 0, w: 10, h: 10 },
    { op: "resize", w: 20000, h: 20000, method: "lanczos3" }, { op: "resize", w: 4, h: 4, method: "Lanczos3" });
  expect([out.image.width, out.image.height]).toEqual([10, 10]);
  expect(out.skipped).toEqual([
    { index: 2, op: "resize", reason: "too-large" },
    { index: 3, op: "resize", reason: "unsupported-method" },
  ]);
});
