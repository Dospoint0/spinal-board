/**
 * Unit tests (Node) for the `.spinal.json` v2 decoder in
 * src/runtime/companion-format.js and the encoder in companion-encode.js: a valid
 * file, rejected v1 and unknown versions, action-level loop (B-065), malformed
 * parts/steps/hitboxes, size limits, untrusted keys and no input aliasing; B-069
 * combined steps ({ animation, voice, bubble, parts }), their codes, stepContent and
 * the LEGACY one-type steps the viewer still writes.
 */
import { test, expect } from "playwright/test";
import { decodeCompanion, readCompanionBytes, stepContent, COMPANION_LIMITS, COMPANION_VERSION } from "../../src/runtime/companion-format.js";
import { MAX_VERTICES } from "../../src/drawing/shapes.js";
import { encodeCompanionBytes } from "../../src/runtime/companion-encode.js";

const square = { type: "polygon", points: [0, 0, 10, 0, 10, 10, 0, 10] };
const stroke = { type: "stroke", points: [0, 0, 5, 5], width: 2 };

/** A complete, valid v2 companion with every feature once. */
const valid = () => structuredClone({
  spinal: 2,
  parts: { hidden: ["hat", "cape"] },
  defaultAction: { loop: true, steps: [{ type: "animation", name: "wave" }], endIdle: "idle" },
  hitboxes: [
    {
      id: "h1",
      name: "Head",
      bone: "head",
      shape: square,
      action: {
        steps: [
          { type: "animation", name: "laugh", repeat: 2, speed: 1.5 },
          { type: "parts", show: ["hat"], hide: ["cape"] },
          { type: "bubble" },
        ],
        endIdle: "idle2",
      },
    },
    { id: "h2", bone: "hand", shape: stroke },
  ],
});

test("companion file bytes distinguish usable JSON from malformed, unsupported and oversized files", () => {
  const bytes = new TextEncoder().encode(JSON.stringify(valid()));
  expect(readCompanionBytes(bytes.buffer)).toEqual({ ...decodeCompanion(valid()), reason: null });
  expect(readCompanionBytes(Buffer.from("{bad JSON"))).toEqual({ companion: null, issues: [], reason: "companionNotJson" });
  // JSON syntax would still parse if this invalid UTF-8 byte were replaced rather than rejected.
  const invalidUtf8 = Buffer.concat([Buffer.from('{"spinal":2,"note":"'), Buffer.from([0xff]), Buffer.from('"}')]);
  expect(readCompanionBytes(invalidUtf8).reason).toBe("companionNotJson");
  expect(readCompanionBytes(Buffer.from('{"spinal":1}'))).toEqual({
    companion: null, issues: [{ path: "spinal", code: "unsupportedVersion" }], reason: "companionUnsupported",
  });
  expect(readCompanionBytes(new Uint8Array(COMPANION_LIMITS.maxBytes + 1)).reason).toBe("companionTooLarge");
});

test("a valid file decodes to the normalised form with defaults and no issues", () => {
  expect(COMPANION_VERSION).toBe(2);
  const { companion, issues } = decodeCompanion(valid());
  expect(issues).toEqual([]);
  expect(companion).toEqual({
    spinal: 2,
    parts: { hidden: ["hat", "cape"] },
    defaultAction: { loop: true, steps: [{ type: "animation", name: "wave", repeat: 1, speed: 1 }], endIdle: "idle" },
    defaultHoldAction: null,
    hitboxes: [
      {
        id: "h1",
        name: "Head",
        bone: "head",
        shape: square,
        action: {
          loop: false,
          steps: [
            { type: "animation", name: "laugh", repeat: 2, speed: 1.5 },
            { type: "parts", show: ["hat"], hide: ["cape"] },
            { type: "bubble" },
          ],
          endIdle: "idle2",
        },
        holdAction: null,
      },
      { id: "h2", name: "", bone: "hand", shape: stroke, action: { loop: false, steps: [], endIdle: null }, holdAction: null },
    ],
    crop: null,
  });
  // Optional sections may be absent.
  expect(decodeCompanion({ spinal: 2 })).toEqual({
    companion: { spinal: 2, parts: { hidden: [] }, defaultAction: null, defaultHoldAction: null, hitboxes: [], crop: null },
    issues: [],
  });
});

test("v1, unknown or missing versions and non-objects give null", () => {
  // v1 (loop on each step) is no longer read (owner, 2026-12-15, B-065).
  const v1 = { spinal: 1, defaultAction: { steps: [{ type: "animation", name: "a", loop: true }] } };
  for (const raw of [v1, {}, { spinal: 1 }, { spinal: 3 }, { spinal: "2" }, { spinal: 0 }, { spinal: 2.5 }, { hitboxes: [] }]) {
    expect(decodeCompanion(raw)).toEqual({ companion: null, issues: [{ path: "spinal", code: "unsupportedVersion" }] });
  }
  for (const raw of [null, undefined, 1, "x", true, [], [{ spinal: 1 }]]) {
    expect(decodeCompanion(raw)).toEqual({ companion: null, issues: [{ path: "", code: "notObject" }] });
  }
});

test("malformed parts: bad names are dropped one by one, duplicates merged", () => {
  const { companion, issues } = decodeCompanion({ spinal: 2, parts: { hidden: ["a", "", 5, "a", null, "b", "x".repeat(129)] } });
  expect(companion.parts.hidden).toEqual(["a", "b"]);
  expect(issues).toEqual([
    { path: "parts.hidden[1]", code: "invalidName" },
    { path: "parts.hidden[2]", code: "invalidName" },
    { path: "parts.hidden[4]", code: "invalidName" },
    { path: "parts.hidden[6]", code: "invalidName" },
  ]);
  expect(decodeCompanion({ spinal: 2, parts: ["a"] }).issues).toEqual([{ path: "parts", code: "notObject" }]);
  expect(decodeCompanion({ spinal: 2, parts: { hidden: "a" } })).toMatchObject({
    companion: { parts: { hidden: [] } },
    issues: [{ path: "parts.hidden", code: "notArray" }],
  });
});

test("malformed steps are dropped and reported; the rest of the action stays", () => {
  const steps = [
    { type: "animation", name: "ok" },
    { type: "animation" },
    { type: "animation", name: "a", loop: false },
    { type: "animation", name: "a", repeat: 0 },
    { type: "animation", name: "a", repeat: 1.5 },
    { type: "animation", name: "a", speed: 0 },
    { type: "animation", name: "a", speed: Infinity },
    { type: "animation", name: "a", speed: "1" },
    { type: "dance" },
    "bubble",
    { type: "parts" },
    { type: "parts", show: [1, ""], hide: "cape" },
    { type: "parts", hide: ["cape", 3] },
    { type: "bubble", extra: { deep: true } },
  ];
  const { companion, issues } = decodeCompanion({ spinal: 2, defaultAction: { loop: "yes", steps, endIdle: 7 } });
  expect(companion.defaultAction).toEqual({
    loop: false,
    steps: [
      { type: "animation", name: "ok", repeat: 1, speed: 1 },
      { type: "parts", show: [], hide: ["cape"] },
      { type: "bubble" },
    ],
    endIdle: null,
  });
  const p = "defaultAction.steps";
  expect(issues).toEqual([
    { path: "defaultAction.loop", code: "invalidLoop" },
    { path: `${p}[1].name`, code: "invalidName" },
    { path: `${p}[2].loop`, code: "stepLoop" },
    { path: `${p}[3].repeat`, code: "invalidRepeat" },
    { path: `${p}[4].repeat`, code: "invalidRepeat" },
    { path: `${p}[5].speed`, code: "invalidSpeed" },
    { path: `${p}[6].speed`, code: "invalidSpeed" },
    { path: `${p}[7].speed`, code: "invalidSpeed" },
    { path: `${p}[8].type`, code: "unknownStepType" },
    { path: `${p}[9]`, code: "notObject" },
    { path: `${p}[10]`, code: "emptyParts" },
    { path: `${p}[11].show[0]`, code: "invalidName" },
    { path: `${p}[11].show[1]`, code: "invalidName" },
    { path: `${p}[11].hide`, code: "notArray" },
    { path: `${p}[11]`, code: "emptyParts" },
    { path: `${p}[12].hide[1]`, code: "invalidName" },
    { path: "defaultAction.endIdle", code: "invalidName" },
  ]);
  expect(decodeCompanion({ spinal: 2, defaultAction: [] })).toMatchObject({
    companion: { defaultAction: null },
    issues: [{ path: "defaultAction", code: "notObject" }],
  });
  expect(decodeCompanion({ spinal: 2, defaultAction: { steps: {} } }).issues).toEqual([
    { path: "defaultAction.steps", code: "notArray" },
  ]);
});

test("malformed hitboxes are dropped and reported; valid ones survive", () => {
  const ok = (id) => ({ id, bone: "b", shape: square });
  const hitboxes = [
    ok("a"),
    null,
    { ...ok("x"), id: "" },
    { ...ok("x"), id: 5 },
    { ...ok("x"), id: "i".repeat(65) },
    { ...ok("x"), name: 3 },
    { ...ok("x"), bone: "" },
    { ...ok("x"), shape: { type: "rect", x: 0, y: 0, w: 1, h: 1 } },
    { ...ok("x"), shape: { type: "polygon", points: [0, 0, 1, 1, 2, 2] } }, // no area
    { ...ok("x"), shape: { type: "stroke", points: [0, 0], width: 0 } },
    { ...ok("x"), shape: null },
    { ...ok("x"), action: "laugh" },
    ok("a"),
    { ...ok("b"), action: { steps: [{ type: "nope" }] } },
  ];
  const { companion, issues } = decodeCompanion({ spinal: 2, hitboxes });
  expect(companion.hitboxes.map((h) => h.id)).toEqual(["a", "b"]);
  expect(companion.hitboxes[1].action).toEqual({ loop: false, steps: [], endIdle: null });
  expect(issues).toEqual([
    { path: "hitboxes[1]", code: "notObject" },
    { path: "hitboxes[2].id", code: "invalidId" },
    { path: "hitboxes[3].id", code: "invalidId" },
    { path: "hitboxes[4].id", code: "invalidId" },
    { path: "hitboxes[5].name", code: "invalidName" },
    { path: "hitboxes[6].bone", code: "invalidName" },
    { path: "hitboxes[7].shape", code: "invalidShape" },
    { path: "hitboxes[8].shape", code: "invalidShape" },
    { path: "hitboxes[9].shape", code: "invalidShape" },
    { path: "hitboxes[10].shape", code: "invalidShape" },
    { path: "hitboxes[11].action", code: "notObject" },
    { path: "hitboxes[12].id", code: "duplicateId" },
    { path: "hitboxes[13].action.steps[0].type", code: "unknownStepType" },
  ]);
  expect(decodeCompanion({ spinal: 2, hitboxes: { h1: ok("h1") } }).issues).toEqual([{ path: "hitboxes", code: "notArray" }]);
});

test("size limits cap lists, shapes, names, repeats, speeds and issues", () => {
  const box = (i) => ({ id: `h${i}`, bone: "b", shape: square });
  const many = decodeCompanion({ spinal: 2, hitboxes: Array.from({ length: COMPANION_LIMITS.maxHitboxes + 5 }, (_, i) => box(i)) });
  expect(many.companion.hitboxes).toHaveLength(COMPANION_LIMITS.maxHitboxes);
  expect(many.issues).toEqual([{ path: "hitboxes", code: "tooMany" }]);

  const step = { type: "bubble" };
  const steps = decodeCompanion({ spinal: 2, defaultAction: { steps: Array(COMPANION_LIMITS.maxSteps + 1).fill(step) } });
  expect(steps.companion.defaultAction.steps).toHaveLength(COMPANION_LIMITS.maxSteps);
  expect(steps.issues).toEqual([{ path: "defaultAction.steps", code: "tooMany" }]);

  const names = Array.from({ length: COMPANION_LIMITS.maxPartNames + 1 }, (_, i) => `s${i}`);
  const parts = decodeCompanion({ spinal: 2, parts: { hidden: names } });
  expect(parts.companion.parts.hidden).toEqual(names.slice(0, COMPANION_LIMITS.maxPartNames));
  expect(parts.issues).toEqual([{ path: "parts.hidden", code: "tooMany" }]);

  // A shape over the vertex budget is rejected before any cleaning work.
  const big = Array.from({ length: MAX_VERTICES * 2 + 2 }, (_, i) => (i % 2 ? Math.sin(i) : Math.cos(i)) * i);
  const shapes = decodeCompanion({ spinal: 2, hitboxes: [{ id: "big", bone: "b", shape: { type: "stroke", points: big, width: 1 } }] });
  expect(shapes.companion.hitboxes).toEqual([]);
  expect(shapes.issues).toEqual([{ path: "hitboxes[0].shape", code: "shapeTooLarge" }]);

  const atLimit = { type: "animation", name: "n".repeat(COMPANION_LIMITS.maxNameLength), repeat: COMPANION_LIMITS.maxRepeat, speed: COMPANION_LIMITS.maxSpeed };
  const over = [{ ...atLimit, name: "n".repeat(COMPANION_LIMITS.maxNameLength + 1) }, { ...atLimit, repeat: COMPANION_LIMITS.maxRepeat + 1 }, { ...atLimit, speed: COMPANION_LIMITS.maxSpeed + 0.1 }];
  const edge = decodeCompanion({ spinal: 2, defaultAction: { steps: [atLimit, ...over] } });
  expect(edge.companion.defaultAction.steps).toEqual([atLimit]);
  expect(edge.issues.map((i) => i.code)).toEqual(["invalidName", "invalidRepeat", "invalidSpeed"]);

  const junk = Array.from({ length: COMPANION_LIMITS.maxPartNames }, () => 0);
  const noisy = decodeCompanion({ spinal: 2, parts: { hidden: junk }, defaultAction: { steps: [{ type: "parts", show: junk, hide: junk }] } });
  expect(noisy.issues).toHaveLength(COMPANION_LIMITS.maxIssues + 1);
  expect(noisy.issues.at(-1)).toEqual({ path: "", code: "tooManyIssues" });
});

test("untrusted keys are ignored and never reach the output or Object.prototype", () => {
  const raw = JSON.parse(`{
    "spinal": 2, "__proto__": { "polluted": true }, "constructor": { "prototype": { "polluted": true } },
    "extra": 1,
    "parts": { "hidden": ["a"], "__proto__": { "hidden": ["evil"] } },
    "hitboxes": [{ "id": "h", "bone": "b", "shape": { "type": "polygon", "points": [0,0,1,0,0,1], "__proto__": { "width": 3 } }, "future": [1] }]
  }`);
  const { companion, issues } = decodeCompanion(raw);
  expect(issues).toEqual([]);
  expect({}.polluted).toBeUndefined();
  expect(Object.keys(companion)).toEqual(["spinal", "parts", "defaultAction", "defaultHoldAction", "hitboxes", "crop"]);
  expect(Object.getPrototypeOf(companion)).toBe(Object.prototype);
  expect(companion.polluted).toBeUndefined();
  expect(companion.parts).toEqual({ hidden: ["a"] });
  expect(Object.keys(companion.hitboxes[0])).toEqual(["id", "name", "bone", "shape", "action", "holdAction"]);
  expect(companion.hitboxes[0].shape).toEqual({ type: "polygon", points: [0, 0, 1, 0, 0, 1] });

  // Inherited values (e.g. from a polluted prototype) are not read either.
  const inherited = Object.create({ spinal: 2 });
  expect(decodeCompanion(inherited).companion).toBeNull();
});

test("the output is a frozen copy that shares nothing with the input", () => {
  const raw = valid();
  const { companion } = decodeCompanion(raw);
  const objects = [];
  const walk = (v) => {
    if (v && typeof v === "object") {
      objects.push(v);
      Object.values(v).forEach(walk);
    }
  };
  walk(companion);
  const inputs = [];
  const walkIn = (v) => {
    if (v && typeof v === "object") {
      inputs.push(v);
      Object.values(v).forEach(walkIn);
    }
  };
  walkIn(raw);
  expect(objects.every((o) => Object.isFrozen(o))).toBe(true);
  expect(objects.some((o) => inputs.includes(o))).toBe(false);

  // Mutating the input later changes nothing in the decoded result.
  raw.hitboxes[0].shape.points[0] = 99;
  raw.parts.hidden.push("late");
  raw.hitboxes[0].action.steps[0].name = "changed";
  expect(companion.hitboxes[0].shape.points[0]).toBe(0);
  expect(companion.parts.hidden).toEqual(["hat", "cape"]);
  expect(companion.hitboxes[0].action.steps[0].name).toBe("laugh");
  expect(() => { "use strict"; companion.parts.hidden.push("x"); }).toThrow();
});

test("a step loop key is rejected on any step type", () => {
  const { companion, issues } = decodeCompanion({ spinal: 2, hitboxes: [{ id: "h", bone: "b", shape: square,
    action: { steps: [{ type: "bubble", loop: true }, { type: "animation", name: "a" }] } }] });
  expect(companion.hitboxes[0].action.steps).toEqual([{ type: "animation", name: "a", repeat: 1, speed: 1 }]);
  expect(issues).toEqual([{ path: "hitboxes[0].action.steps[0].loop", code: "stepLoop" }]);
});

test("the encoder writes v2 with the action loop, and refuses step loops and v1", () => {
  const bytes = encodeCompanionBytes(valid());
  const text = new TextDecoder().decode(bytes);
  const file = JSON.parse(text);
  expect(file).toMatchObject({ spinal: 2, defaultAction: { loop: true } });
  expect(file.hitboxes.map((hitbox) => hitbox.action.loop)).toEqual([false, false]);
  expect(file.defaultAction.steps[0]).not.toHaveProperty("loop");
  // Round trip: the written file decodes to the same companion without issues.
  expect(readCompanionBytes(bytes)).toEqual({ ...decodeCompanion(valid()), reason: null });
  // A normalised draft with no default action writes none.
  expect(JSON.parse(new TextDecoder().decode(encodeCompanionBytes({ spinal: 2, defaultAction: null })))).toEqual({
    spinal: 2, parts: { hidden: [] }, hitboxes: [],
  });
  const stepLoop = valid();
  stepLoop.defaultAction.steps[0].loop = true;
  expect(encodeCompanionBytes(stepLoop)).toBeNull();
  expect(encodeCompanionBytes({ ...valid(), spinal: 1 })).toBeNull();
});

test("B-078 crop: optional and additive, validated, null reads as absent, encoded only when set", () => {
  const crop = { x: -10.5, y: 20, width: 300, height: 400.25 };
  const { companion, issues } = decodeCompanion({ ...valid(), crop: { ...crop, extra: 1 } });
  expect(issues).toEqual([]);
  expect(companion.crop).toEqual(crop);
  expect(Object.isFrozen(companion.crop)).toBe(true);
  expect(decodeCompanion({ spinal: 2, crop: null })).toEqual(decodeCompanion({ spinal: 2 }));
  const max = COMPANION_LIMITS.maxCropCoordinate;
  for (const [bad, path, code] of [
    [[1, 2, 3, 4], "crop", "notObject"],
    ["0,0,1,1", "crop", "notObject"],
    [{ y: 0, width: 1, height: 1 }, "crop.x", "invalidCrop"],
    [{ x: 0, y: "1", width: 1, height: 1 }, "crop.y", "invalidCrop"],
    [{ x: 0, y: 0, width: 0, height: 1 }, "crop.width", "invalidCrop"],
    [{ x: 0, y: 0, width: 1, height: -1 }, "crop.height", "invalidCrop"],
    [{ x: Infinity, y: 0, width: 1, height: 1 }, "crop.x", "invalidCrop"],
    [{ x: 0, y: 0, width: max * 2, height: 1 }, "crop.width", "invalidCrop"],
  ]) {
    const out = decodeCompanion({ ...valid(), crop: bad });
    expect(out.companion.crop).toBeNull(); // the rest of the file still decodes
    expect(out.companion.hitboxes).toHaveLength(2);
    expect(out.issues).toEqual([{ path, code }]);
  }
  // Encoding: written when set (round trip), omitted when null or absent, refused when invalid.
  const file = JSON.parse(new TextDecoder().decode(encodeCompanionBytes({ ...valid(), crop })));
  expect(file.crop).toEqual(crop);
  expect(decodeCompanion(file)).toEqual({ companion, issues: [] });
  expect(JSON.parse(new TextDecoder().decode(encodeCompanionBytes({ ...valid(), crop: null })))).not.toHaveProperty("crop");
  expect(JSON.parse(new TextDecoder().decode(encodeCompanionBytes(valid())))).not.toHaveProperty("crop");
  expect(encodeCompanionBytes({ ...valid(), crop: { x: 0, y: 0, width: 0, height: 1 } })).toBeNull();
});

test("B-087 hold actions: optional and additive on hitboxes and the default, decoded like actions, encoded only when set", () => {
  const hold = { loop: true, steps: [{ animation: { name: "pet" }, voice: { line: "next" } }] };
  const raw = valid();
  raw.defaultHoldAction = { steps: [{ type: "animation", name: "wave" }], endIdle: "idle" };
  raw.hitboxes[0].holdAction = hold;
  const { companion, issues } = decodeCompanion(raw);
  expect(issues).toEqual([]);
  expect(companion.defaultHoldAction).toEqual({ loop: false, steps: [{ type: "animation", name: "wave", repeat: 1, speed: 1 }], endIdle: "idle" });
  expect(companion.hitboxes[0].holdAction).toEqual({
    loop: true, steps: [{ animation: { name: "pet", repeat: 1, speed: 1 }, voice: { line: "next" }, bubble: null, parts: null }], endIdle: null,
  });
  expect(companion.hitboxes[1].holdAction).toBeNull();
  // null reads as absent; a malformed default hold is dropped alone, a malformed hitbox hold drops the hitbox.
  expect(decodeCompanion({ spinal: 2, defaultHoldAction: null, hitboxes: [{ ...raw.hitboxes[1], holdAction: null }] }).issues).toEqual([]);
  expect(decodeCompanion({ ...valid(), defaultHoldAction: [] })).toMatchObject({
    companion: { defaultHoldAction: null }, issues: [{ path: "defaultHoldAction", code: "notObject" }],
  });
  const bad = valid();
  bad.hitboxes[0].holdAction = { steps: [{ voice: { line: -1 } }], loop: "yes" };
  const dropped = decodeCompanion(bad);
  expect(dropped.companion.hitboxes[0].holdAction).toEqual({ loop: false, steps: [], endIdle: null });
  expect(dropped.issues.map((i) => i.path)).toEqual(["hitboxes[0].holdAction.loop", "hitboxes[0].holdAction.steps[0].voice.line"]);
  bad.hitboxes[0].holdAction = "pet";
  expect(decodeCompanion(bad).companion.hitboxes.map((h) => h.id)).toEqual(["h2"]);
  // Encoding: written when set and round-tripped; files without hold actions are unchanged.
  const file = JSON.parse(new TextDecoder().decode(encodeCompanionBytes(raw)));
  expect(file.defaultHoldAction).toBeDefined();
  expect(file.hitboxes[0].holdAction.steps[0]).toEqual({ animation: { name: "pet", repeat: 1, speed: 1 }, voice: { line: "next" } });
  expect(file.hitboxes[1]).not.toHaveProperty("holdAction");
  expect(decodeCompanion(file)).toEqual({ companion, issues: [] });
  const plain = JSON.parse(new TextDecoder().decode(encodeCompanionBytes(decodeCompanion(valid()).companion)));
  expect(plain).not.toHaveProperty("defaultHoldAction");
  expect(plain.hitboxes.every((h) => !("holdAction" in h))).toBe(true);
});

/** A v2 companion whose default action uses B-069 combined steps. */
const combined = () => structuredClone({
  spinal: 2,
  defaultAction: {
    steps: [
      { animation: { name: "wave", repeat: 2 }, voice: { line: 0 }, bubble: { text: "Hi!" }, parts: { hide: ["hat"] } },
      { voice: { clip: "hero_01.wav" }, bubble: { line: "next" } },
      { bubble: { line: 3 }, voice: null },
      { voice: { line: "next" } },
    ],
  },
});

test("combined steps decode with every part present (absent or null parts as null)", () => {
  const { companion, issues } = decodeCompanion(combined());
  expect(issues).toEqual([]);
  const none = { animation: null, voice: null, bubble: null, parts: null };
  expect(companion.defaultAction.steps).toEqual([
    { animation: { name: "wave", repeat: 2, speed: 1 }, voice: { line: 0 }, bubble: { text: "Hi!" }, parts: { show: [], hide: ["hat"] } },
    { ...none, voice: { clip: "hero_01.wav" }, bubble: { line: "next" } },
    { ...none, bubble: { line: 3 } },
    { ...none, voice: { line: "next" } },
  ]);
});

test("malformed combined steps are dropped as a whole with their codes", () => {
  const steps = [
    {},
    { voice: null, bubble: null },
    { type: "animation", name: "a", voice: { line: 0 } },
    { animation: { name: "" }, voice: { line: 0 } },
    { animation: "wave" },
    { animation: { name: "a", speed: 0 } },
    { voice: {} },
    { voice: { line: 0, clip: "x.wav" } },
    { voice: { line: -1 } },
    { voice: { line: 1.5 } },
    { voice: { line: COMPANION_LIMITS.maxLineIndex + 1 } },
    { voice: { line: "first" } },
    { voice: { clip: "" } },
    { bubble: { line: 0, text: "x" } },
    { bubble: { text: "   " } },
    { bubble: { text: "x".repeat(COMPANION_LIMITS.maxBubbleText + 1) } },
    { bubble: { text: 5 } },
    { parts: { show: [] } },
    { bubble: { line: "next" }, loop: true },
    { voice: { line: COMPANION_LIMITS.maxLineIndex } },
  ];
  const { companion, issues } = decodeCompanion({ spinal: 2, defaultAction: { steps } });
  expect(companion.defaultAction.steps).toEqual([
    { animation: null, voice: { line: COMPANION_LIMITS.maxLineIndex }, bubble: null, parts: null },
  ]);
  const p = "defaultAction.steps";
  expect(issues).toEqual([
    { path: `${p}[0]`, code: "emptyStep" },
    { path: `${p}[1]`, code: "emptyStep" },
    { path: `${p}[2].type`, code: "stepType" },
    { path: `${p}[3].animation.name`, code: "invalidName" },
    { path: `${p}[4].animation`, code: "notObject" },
    { path: `${p}[5].animation.speed`, code: "invalidSpeed" },
    { path: `${p}[6].voice`, code: "invalidVoice" },
    { path: `${p}[7].voice`, code: "invalidVoice" },
    { path: `${p}[8].voice.line`, code: "invalidLine" },
    { path: `${p}[9].voice.line`, code: "invalidLine" },
    { path: `${p}[10].voice.line`, code: "invalidLine" },
    { path: `${p}[11].voice.line`, code: "invalidLine" },
    { path: `${p}[12].voice.clip`, code: "invalidName" },
    { path: `${p}[13].bubble`, code: "invalidBubble" },
    { path: `${p}[14].bubble.text`, code: "invalidText" },
    { path: `${p}[15].bubble.text`, code: "invalidText" },
    { path: `${p}[16].bubble.text`, code: "invalidText" },
    { path: `${p}[17].parts`, code: "emptyParts" },
    { path: `${p}[18].loop`, code: "stepLoop" },
  ]);
});

test("stepContent maps LEGACY one-type steps to the combined shape", () => {
  const { companion } = decodeCompanion(valid());
  const none = { animation: null, voice: null, bubble: null, parts: null };
  expect(companion.hitboxes[0].action.steps.map(stepContent)).toEqual([
    { ...none, animation: { name: "laugh", repeat: 2, speed: 1.5 } },
    { ...none, parts: { show: ["hat"], hide: ["cape"] } },
    { ...none, bubble: { line: "next" } },
  ]);
  const step = decodeCompanion(combined()).companion.defaultAction.steps[0];
  expect(stepContent(step)).toBe(step);
});

test("the encoder writes combined steps without their absent parts and round-trips them", () => {
  const bytes = encodeCompanionBytes(combined());
  const file = JSON.parse(new TextDecoder().decode(bytes));
  expect(file.defaultAction.steps).toEqual([
    { animation: { name: "wave", repeat: 2, speed: 1 }, voice: { line: 0 }, bubble: { text: "Hi!" }, parts: { show: [], hide: ["hat"] } },
    { voice: { clip: "hero_01.wav" }, bubble: { line: "next" } },
    { bubble: { line: 3 } },
    { voice: { line: "next" } },
  ]);
  expect(readCompanionBytes(bytes)).toEqual({ ...decodeCompanion(combined()), reason: null });
  const bad = combined();
  bad.defaultAction.steps[0].voice = { line: "first" };
  expect(encodeCompanionBytes(bad)).toBeNull();
});
