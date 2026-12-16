/**
 * companion-format.js: decode a `.spinal.json` companion file (format version 2).
 * DOM-free: file bytes or parsed JSON in, a normalised frozen copy plus issue codes out.
 *
 * INDEX
 *   COMPANION_VERSION / COMPANION_LIMITS   supported version and size limits
 *   stepContent          combined { animation, voice, bubble, parts } view of any decoded step
 *   readCompanionBytes   size-check, parse and decode the same file bytes in all hosts
 *   decodeCompanion      validated, normalised, frozen companion (or null) and issues
 *   _decodeHitboxes   internal: hitbox list without invalid or duplicate entries
 *   _decodeHitbox     internal: one hitbox record, or null
 *   _decodeCrop       internal: the drawable-area rectangle (B-078), or null
 *   _decodeAction     internal: one action (loop + steps + endIdle)
 *   _decodeStep       internal: one step (animation / voice / bubble / parts together), or null
 *   _decodeLegacyStep internal: LEGACY one-type step ({ type, ... }), or null
 *   _decodeAnimation  internal: a step's animation { name, repeat, speed }, or null
 *   _decodeParts      internal: a step's parts { show, hide }, or null
 *   _decodeVoice      internal: a step's voice { line } or { clip }, or null
 *   _decodeBubble     internal: a step's bubble { line } or { text }, or null
 *   _lineRef          internal: a sprite line reference (index or "next"), or undefined
 *   _nameList         internal: valid, de-duplicated part names of a list
 *   _list             internal: an own array field capped at a limit
 *   _own              internal: own-property read (never inherited values)
 *   _isName           internal: non-empty string within the length limit
 *   _deepFreeze       internal: freeze a fresh plain-data tree
 *
 * NOTES
 *   Normalised output (every field present; arrays and objects are new and frozen):
 *     { spinal: 2,
 *       parts: { hidden: string[] },                 default part toggles (slot names)
 *       defaultAction: Action | null,                plays on a click outside every hitbox
 *       defaultHoldAction: Action | null,            plays on a hold outside every hitbox (B-087)
 *       hitboxes: [{ id, name, bone, shape, action: Action, holdAction: Action | null }],
 *       crop: { x, y, width, height } | null }       drawable area (B-078); file: omitted when none
 *     Triggers (B-087): `action` / `defaultAction` play on a click (press), `holdAction` /
 *       `defaultHoldAction` on pressing and holding (scene-press.js). Both hold fields are
 *       optional and additive: absent or null reads as none (no issue) and files omit them.
 *       A hold action is an Action like a click action (combined steps, `loop`, endIdle).
 *     crop: a rectangle in the skeleton's own world units (the space of the setup-pose
 *       bounds, y up), x/y its lower-left corner. Every sprite of the model draws, hit-tests
 *       and sizes only inside it, so it follows position, scale, rotation and mirror.
 *       Finite numbers, |value| <= maxCropCoordinate, width and height > 0; anything else
 *       drops the crop ("invalidCrop"). `crop: null` reads as absent (no issue).
 *     Action = { loop: boolean, steps: Step[], endIdle: string | null }   loop default false
 *       loop: the set plays all its steps, then starts again from the first, forever
 *       (it never reaches endIdle; a click on the sprite is not ignored meanwhile).
 *       endIdle: idle animation looped after a finite set.
 *     Step   = { animation, voice, bubble, parts }   each null when absent; at least one set;
 *       all start together (B-069, owner 2026-12-15). The next step starts when the
 *       step's animation ends (voice and bubble carry on); a step without an animation
 *       waits for its voice clip and bubble display, whichever ends later.
 *       File form: absent parts are omitted (null is read as absent).
 *       animation = { name, repeat, speed }               defaults 1, 1
 *       parts     = { show: string[], hide: string[] }
 *       voice     = { line: int | "next" }  (the sprite's own voice lines, 0-based)
 *                 | { clip: name }          (a clip of the scene's audio library, by file name)
 *       bubble    = { line: int | "next" }  (the sprite's own bubble lines, 0-based)
 *                 | { text: string }        (own text, 1..maxBubbleText chars, not blank)
 *       Both bubble forms use the sprite's bubble settings. Line numbers and clip names
 *       are resolved at play time; a missing one plays nothing (scene.js).
 *     LEGACY step (read and written until the viewer action editor moves to combined
 *       steps; decoded with `type` kept, see stepContent):
 *            { type: "animation", name, repeat, speed } | { type: "parts", show, hide }
 *            | { type: "bubble" }   (= bubble { line: "next" })
 *     shape = a src/drawing saved shape after normaliseShape:
 *       { type: "polygon", points: [x, y, ...] } or { type: "stroke", points, width }
 *   Refinements of the approved schema (B-030):
 *     - `spinal` must be the number 2; anything else (or a non-object root) gives null.
 *       Version 1 (loop on each step) is no longer read (owner, 2026-12-15, B-065).
 *     - hitbox `id` (1-64 chars) and `bone` are required, ids unique; `name` is
 *       optional (default ""); `action` is optional (default no steps).
 *     - an invalid step or hitbox is dropped as a whole (one bad part of a combined
 *       step drops the step); invalid names inside a name list (parts.hidden, show,
 *       hide) are dropped one by one; parts left with no names drop the step
 *       ("emptyParts"). Duplicate names are merged silently.
 *     - action `loop` boolean (otherwise reported and read as false); a step with
 *       a `loop` key (the v1 place) is dropped with code "stepLoop"; a step mixing
 *       `type` with combined keys is dropped with "stepType"; an unknown legacy
 *       `type` with "unknownStepType".
 *     - a step with none of animation/voice/bubble/parts is dropped ("emptyStep");
 *       voice/bubble need exactly one of their two keys ("invalidVoice"/"invalidBubble");
 *       a line is an integer 0..maxLineIndex or "next" ("invalidLine"); a clip is a
 *       name ("invalidName"); bad own text is "invalidText".
 *     - `repeat` integer 1..MAX_REPEAT; `speed` finite, > 0 and
 *       <= MAX_SPEED. Over-long lists keep their first entries (code "tooMany").
 *     - names are not checked against the skeleton here (playback is B-009).
 *   Issues are `{ path, code }`; path is "" for the root, else like
 *   "hitboxes[2].action.steps[0].animation.name" (legacy: "...steps[0].name").
 *   Codes (no words; the editor words them):
 *     notObject, notArray, unsupportedVersion, tooMany, tooManyIssues,
 *     invalidName, invalidId, duplicateId, invalidShape, shapeTooLarge,
 *     unknownStepType, stepType, emptyStep, invalidLoop, stepLoop, invalidRepeat,
 *     invalidSpeed, emptyParts, invalidVoice, invalidBubble, invalidLine, invalidText,
 *     invalidCrop
 *   Untrusted input: only own known keys are read (`__proto__`, `constructor`
 *   and other extras are ignored, never copied); every list and string is capped.
 */
import { normaliseShape, MAX_VERTICES } from "../drawing/shapes.js";

export const COMPANION_VERSION = 2;

export const COMPANION_LIMITS = Object.freeze({
  /** Largest companion file the loader parses, in bytes. */
  maxBytes: 1024 * 1024,
  maxHitboxes: 64,
  maxSteps: 32,
  /** Per name list: parts.hidden, a step's show, a step's hide. */
  maxPartNames: 256,
  maxNameLength: 128,
  maxIdLength: 64,
  /** Raw point numbers per shape (x and y each count); normaliseShape keeps MAX_VERTICES. */
  maxShapeNumbers: MAX_VERTICES * 2,
  maxRepeat: 100,
  /** Largest sprite line index a voice or bubble step may name (0-based). */
  maxLineIndex: 999,
  /** Own bubble text, in UTF-16 units (the same cap as a sprite bubble line). */
  maxBubbleText: 200,
  maxSpeed: 10,
  /** Largest absolute crop coordinate or size, in skeleton units (B-078). */
  maxCropCoordinate: 1e6,
  maxIssues: 200,
});

const L = COMPANION_LIMITS;

/** Keys of a combined step, in decode order. */
const STEP_KEYS = Object.freeze(["animation", "voice", "bubble", "parts"]);

/**
 * In:   a decoded step (combined or LEGACY one-type).
 * Out:  { animation, voice, bubble, parts } (absent ones null); a legacy step maps to
 *       one of them, a legacy bubble to `{ line: "next" }`. Combined steps return as-is.
 * Why:  playback and the click's default replacement read one shape while the viewer
 *       still writes the legacy one (B-069).
 */
export function stepContent(step) {
  if (!Object.hasOwn(step, "type")) return step;
  const none = { animation: null, voice: null, bubble: null, parts: null };
  if (step.type === "animation") return { ...none, animation: { name: step.name, repeat: step.repeat, speed: step.speed } };
  if (step.type === "parts") return { ...none, parts: { show: step.show, hide: step.hide } };
  return { ...none, bubble: { line: "next" } };
}

/**
 * In:   UTF-8 companion file bytes (ArrayBuffer or Uint8Array/Buffer).
 * Out:  { companion, issues, reason }; reason is null on success, or
 *       companionTooLarge, companionNotJson or companionUnsupported.
 * Why:  the runtime and both exporters must agree on what counts as unusable.
 */
export function readCompanionBytes(bytes) {
  if (bytes.byteLength > L.maxBytes) return { companion: null, issues: [], reason: "companionTooLarge" };
  let raw;
  try {
    raw = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    return { companion: null, issues: [], reason: "companionNotJson" };
  }
  const { companion, issues } = decodeCompanion(raw);
  return { companion, issues, reason: companion ? null : "companionUnsupported" };
}

/**
 * In:   raw: anything (normally the JSON.parse result of a `.spinal.json` file).
 * Out:  { companion, issues }: companion is the normalised, deep-frozen v2 data
 *       (see NOTES) or null for a non-object root or an unsupported version;
 *       issues lists every dropped part as { path, code }.
 * Why:  the file is untrusted user data; the runtime and editor must be able to
 *       trust the result without re-checking, and never share it with the input.
 */
export function decodeCompanion(raw) {
  const issues = [];
  const report = (path, code) => {
    if (issues.length < L.maxIssues) issues.push({ path, code });
    else if (issues.length === L.maxIssues) issues.push({ path: "", code: "tooManyIssues" });
  };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    report("", "notObject");
    return { companion: null, issues };
  }
  if (_own(raw, "spinal") !== COMPANION_VERSION) {
    report("spinal", "unsupportedVersion");
    return { companion: null, issues };
  }

  let hidden = [];
  const parts = _own(raw, "parts");
  if (parts !== undefined) {
    if (!parts || typeof parts !== "object" || Array.isArray(parts)) report("parts", "notObject");
    else hidden = _nameList(parts, "hidden", "parts.hidden", report);
  }

  const rawDefault = _own(raw, "defaultAction");
  const defaultAction = rawDefault === undefined ? null : _decodeAction(rawDefault, "defaultAction", report);
  const rawHold = _own(raw, "defaultHoldAction") ?? null;
  const defaultHoldAction = rawHold === null ? null : _decodeAction(rawHold, "defaultHoldAction", report);
  const hitboxes = _decodeHitboxes(raw, report);
  const crop = _decodeCrop(_own(raw, "crop") ?? null, report);

  const companion = _deepFreeze({ spinal: COMPANION_VERSION, parts: { hidden }, defaultAction, defaultHoldAction, hitboxes, crop });
  return { companion, issues };
}

/**
 * In:   raw crop value (null when absent), report(path, code).
 * Out:  { x, y, width, height } (new object) or null; a bad crop is reported and dropped.
 * Why:  B-078: the crop is optional and additive; files without it decode unchanged, and a
 *       broken one must not cost the rest of the companion.
 */
function _decodeCrop(raw, report) {
  if (raw === null) return null;
  if (typeof raw !== "object" || Array.isArray(raw)) return report("crop", "notObject"), null;
  const crop = {};
  for (const key of ["x", "y", "width", "height"]) {
    const value = _own(raw, key);
    const size = key === "width" || key === "height";
    const ok = typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= L.maxCropCoordinate && (!size || value > 0);
    if (!ok) return report(`crop.${key}`, "invalidCrop"), null;
    crop[key] = value;
  }
  return crop;
}

/**
 * In:   raw root object, report(path, code).
 * Out:  new array of decoded hitboxes; invalid entries and repeated ids dropped.
 * Why:  one broken hitbox must not cost the others; ids must stay unique so the
 *       editor can address hitboxes.
 */
function _decodeHitboxes(raw, report) {
  const list = _list(raw, "hitboxes", "hitboxes", L.maxHitboxes, report);
  const out = [];
  const ids = new Set();
  list.forEach((item, i) => {
    const path = `hitboxes[${i}]`;
    const hitbox = _decodeHitbox(item, path, report);
    if (!hitbox) return;
    if (ids.has(hitbox.id)) return report(`${path}.id`, "duplicateId");
    ids.add(hitbox.id);
    out.push(hitbox);
  });
  return out;
}

/**
 * In:   raw hitbox, its path, report(path, code).
 * Out:  { id, name, bone, shape, action, holdAction } or null (reported) when unusable.
 * Why:  a hitbox needs an id, a bone to follow and a hittable shape; a missing
 *       action just means "no steps yet", a malformed one drops the hitbox. The optional
 *       hold action (B-087) is null when absent; a malformed one drops the hitbox too.
 */
function _decodeHitbox(raw, path, report) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return report(path, "notObject"), null;
  const id = _own(raw, "id");
  if (typeof id !== "string" || !id || id.length > L.maxIdLength) return report(`${path}.id`, "invalidId"), null;
  const name = _own(raw, "name") ?? "";
  if (typeof name !== "string" || name.length > L.maxNameLength) return report(`${path}.name`, "invalidName"), null;
  const bone = _own(raw, "bone");
  if (!_isName(bone)) return report(`${path}.bone`, "invalidName"), null;
  const rawShape = _own(raw, "shape");
  const points = rawShape && typeof rawShape === "object" ? _own(rawShape, "points") : undefined;
  if (Array.isArray(points) && points.length > L.maxShapeNumbers) return report(`${path}.shape`, "shapeTooLarge"), null;
  const shape = rawShape && typeof rawShape === "object"
    ? normaliseShape({ type: _own(rawShape, "type"), points, width: _own(rawShape, "width") })
    : null;
  if (!shape) return report(`${path}.shape`, "invalidShape"), null;
  const rawAction = _own(raw, "action");
  const action = rawAction === undefined ? { loop: false, steps: [], endIdle: null } : _decodeAction(rawAction, `${path}.action`, report);
  if (!action) return null;
  const rawHold = _own(raw, "holdAction") ?? null;
  const holdAction = rawHold === null ? null : _decodeAction(rawHold, `${path}.holdAction`, report);
  if (rawHold !== null && !holdAction) return null;
  return { id, name, bone, shape, action, holdAction };
}

/**
 * In:   raw action, its path, report(path, code).
 * Out:  { loop, steps, endIdle } with only valid steps, or null (reported) for a non-object.
 * Why:  actions are inline step lists per trigger (owner decision 2026-12-14) and
 *       looping belongs to the whole set (B-065); an invalid loop or endIdle is
 *       dropped on its own so the steps still play.
 */
function _decodeAction(raw, path, report) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return report(path, "notObject"), null;
  let loop = _own(raw, "loop") ?? false;
  if (typeof loop !== "boolean") {
    report(`${path}.loop`, "invalidLoop");
    loop = false;
  }
  const steps = [];
  _list(raw, "steps", `${path}.steps`, L.maxSteps, report).forEach((item, i) => {
    const step = _decodeStep(item, `${path}.steps[${i}]`, report);
    if (step) steps.push(step);
  });
  let endIdle = _own(raw, "endIdle") ?? null;
  if (endIdle !== null && !_isName(endIdle)) {
    report(`${path}.endIdle`, "invalidName");
    endIdle = null;
  }
  return { loop, steps, endIdle };
}

/**
 * In:   raw step, its path, report(path, code).
 * Out:  { animation, voice, bubble, parts } (absent ones null), a LEGACY one-type step,
 *       or null (reported).
 * Why:  playback must never meet a half-valid step, so any bad part drops the whole
 *       step; a v1 step `loop` never decodes (B-065). A step with `type` is the earlier
 *       one-type shape (see NOTES), still read until the viewer writes combined steps.
 */
function _decodeStep(raw, path, report) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return report(path, "notObject"), null;
  if (Object.hasOwn(raw, "loop")) return report(`${path}.loop`, "stepLoop"), null;
  if (Object.hasOwn(raw, "type")) {
    if (STEP_KEYS.some((key) => Object.hasOwn(raw, key))) return report(`${path}.type`, "stepType"), null;
    return _decodeLegacyStep(raw, path, report);
  }
  const step = {};
  for (const key of STEP_KEYS) {
    const value = _own(raw, key) ?? null;
    step[key] = value === null ? null : STEP_DECODERS[key](value, `${path}.${key}`, report);
    if (value !== null && !step[key]) return null;
  }
  if (!step.animation && !step.voice && !step.bubble && !step.parts) return report(path, "emptyStep"), null;
  return step;
}

/**
 * In:   raw step with a `type` key, its path, report(path, code).
 * Out:  { type: "animation", name, repeat, speed } | { type: "parts", show, hide } |
 *       { type: "bubble" }, or null (reported).
 * Why:  LEGACY: the viewer action editor still reads and writes this shape; remove it
 *       (and its tests) when the viewer's B-069 step lands. Output keeps `type` so the
 *       viewer's round trip is unchanged; stepContent maps it for playback.
 */
function _decodeLegacyStep(raw, path, report) {
  const type = _own(raw, "type");
  if (type === "bubble") return { type };
  if (type === "parts") {
    const parts = _decodeParts(raw, path, report);
    return parts && { type, ...parts };
  }
  if (type !== "animation") return report(`${path}.type`, "unknownStepType"), null;
  const animation = _decodeAnimation(raw, path, report);
  return animation && { type, ...animation };
}

/** In: raw step animation, its path, report. Out: { name, repeat, speed } or null (reported).
 *  Why: repeat and speed default to 1 and stay within the playback limits. */
function _decodeAnimation(raw, path, report) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return report(path, "notObject"), null;
  const name = _own(raw, "name");
  if (!_isName(name)) return report(`${path}.name`, "invalidName"), null;
  const repeat = _own(raw, "repeat") ?? 1;
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > L.maxRepeat) return report(`${path}.repeat`, "invalidRepeat"), null;
  const speed = _own(raw, "speed") ?? 1;
  if (typeof speed !== "number" || !Number.isFinite(speed) || speed <= 0 || speed > L.maxSpeed) {
    return report(`${path}.speed`, "invalidSpeed"), null;
  }
  return { name, repeat, speed };
}

/** In: raw step parts, its path, report. Out: { show, hide } or null (reported).
 *  Why: a parts entry that toggles nothing is a mistake, not a no-op to keep. */
function _decodeParts(raw, path, report) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return report(path, "notObject"), null;
  const show = _nameList(raw, "show", `${path}.show`, report);
  const hide = _nameList(raw, "hide", `${path}.hide`, report);
  if (!show.length && !hide.length) return report(path, "emptyParts"), null;
  return { show, hide };
}

/** In: raw step voice, its path, report. Out: { line } or { clip }, or null (reported).
 *  Why: a voice is either one of the sprite's own lines or a library clip by file name
 *    (owner 2026-12-15, Option C); exactly one source keeps playback unambiguous. */
function _decodeVoice(raw, path, report) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return report(path, "notObject"), null;
  const hasLine = Object.hasOwn(raw, "line"), hasClip = Object.hasOwn(raw, "clip");
  if (hasLine === hasClip) return report(path, "invalidVoice"), null;
  if (hasClip) return _isName(raw.clip) ? { clip: raw.clip } : (report(`${path}.clip`, "invalidName"), null);
  const line = _lineRef(raw.line);
  return line === undefined ? (report(`${path}.line`, "invalidLine"), null) : { line };
}

/** In: raw step bubble, its path, report. Out: { line } or { text }, or null (reported).
 *  Why: a bubble shows one of the sprite's own lines or the step's own text, both with
 *    the sprite's bubble settings; the text cap matches a sprite bubble line. */
function _decodeBubble(raw, path, report) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return report(path, "notObject"), null;
  const hasLine = Object.hasOwn(raw, "line"), hasText = Object.hasOwn(raw, "text");
  if (hasLine === hasText) return report(path, "invalidBubble"), null;
  if (hasText) {
    const { text } = raw;
    const ok = typeof text === "string" && text.trim().length > 0 && text.length <= L.maxBubbleText;
    return ok ? { text } : (report(`${path}.text`, "invalidText"), null);
  }
  const line = _lineRef(raw.line);
  return line === undefined ? (report(`${path}.line`, "invalidLine"), null) : { line };
}

/** Step key -> its decoder (function declarations are hoisted, so this may sit here). */
const STEP_DECODERS = Object.freeze({ animation: _decodeAnimation, voice: _decodeVoice, bubble: _decodeBubble, parts: _decodeParts });

/** In: anything. Out: an integer 0..maxLineIndex, "next", or undefined when invalid.
 *  Why: voice and bubble steps name sprite lines the same way. */
function _lineRef(value) {
  if (value === "next") return value;
  return Number.isInteger(value) && value >= 0 && value <= L.maxLineIndex ? value : undefined;
}

/**
 * In:   owner object, key, path, report(path, code).
 * Out:  new array of valid, de-duplicated names (first occurrence order).
 * Why:  one misspelt entry should not discard the whole list.
 */
function _nameList(owner, key, path, report) {
  const out = [];
  _list(owner, key, path, L.maxPartNames, report).forEach((name, i) => {
    if (!_isName(name)) report(`${path}[${i}]`, "invalidName");
    else if (!out.includes(name)) out.push(name);
  });
  return out;
}

/**
 * In:   owner object, key, path, max entries, report(path, code).
 * Out:  the first `max` entries as a new array; [] when absent or not an array.
 * Why:  caps work on huge files; a wrong type is reported, absence is not.
 */
function _list(owner, key, path, max, report) {
  const value = _own(owner, key);
  if (value === undefined) return [];
  if (!Array.isArray(value)) return report(path, "notArray"), [];
  if (value.length > max) report(path, "tooMany");
  return value.slice(0, max);
}

/** In: object, key. Out: the own property value, else undefined.
 *  Why: never read inherited values (e.g. through a polluted prototype). */
function _own(obj, key) {
  return Object.hasOwn(obj, key) ? obj[key] : undefined;
}

/** In: anything. Out: true for a non-empty string up to maxNameLength chars.
 *  Why: slot, bone and animation names are matched as exact strings. */
function _isName(value) {
  return typeof value === "string" && value.length > 0 && value.length <= L.maxNameLength;
}

/** In: a freshly built plain-data tree. Out: the same tree, frozen throughout.
 *  Why: models share the decoded result read-only; nobody may mutate it. */
function _deepFreeze(value) {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) _deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}
