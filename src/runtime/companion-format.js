/**
 * companion-format.js: decode a `.spinal.json` companion file (format version 2).
 * DOM-free: file bytes or parsed JSON in, a normalised frozen copy plus issue codes out.
 *
 * INDEX
 *   COMPANION_VERSION / COMPANION_LIMITS   supported version and size limits
 *   readCompanionBytes   size-check, parse and decode the same file bytes in all hosts
 *   decodeCompanion      validated, normalised, frozen companion (or null) and issues
 *   _decodeHitboxes   internal: hitbox list without invalid or duplicate entries
 *   _decodeHitbox     internal: one hitbox record, or null
 *   _decodeAction     internal: one action (loop + steps + endIdle)
 *   _decodeStep       internal: one step, or null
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
 *       hitboxes: [{ id, name, bone, shape, action: Action }] }
 *     Action = { loop: boolean, steps: Step[], endIdle: string | null }   loop default false
 *       loop: the set plays all its steps, then starts again from the first, forever
 *       (it never reaches endIdle; a click on the sprite is not ignored meanwhile).
 *       endIdle: idle animation looped after a finite set.
 *     Step   = { type: "animation", name, repeat, speed }   defaults 1, 1
 *            | { type: "parts", show: string[], hide: string[] }
 *            | { type: "bubble" }
 *     shape = a src/drawing saved shape after normaliseShape:
 *       { type: "polygon", points: [x, y, ...] } or { type: "stroke", points, width }
 *   Refinements of the approved schema (B-030):
 *     - `spinal` must be the number 2; anything else (or a non-object root) gives null.
 *       Version 1 (loop on each step) is no longer read (owner, 2026-12-15, B-065).
 *     - hitbox `id` (1-64 chars) and `bone` are required, ids unique; `name` is
 *       optional (default ""); `action` is optional (default no steps).
 *     - an invalid step or hitbox is dropped as a whole; invalid names inside a
 *       name list (parts.hidden, show, hide) are dropped one by one; a parts step
 *       left with no names is dropped. Duplicate names are merged silently.
 *     - action `loop` boolean (otherwise reported and read as false); a step with
 *       a `loop` key (the v1 place) is dropped with code "stepLoop".
 *     - `repeat` integer 1..MAX_REPEAT; `speed` finite, > 0 and
 *       <= MAX_SPEED. Over-long lists keep their first entries (code "tooMany").
 *     - names are not checked against the skeleton here (playback is B-009).
 *   Issues are `{ path, code }`; path is "" for the root, else like
 *   "hitboxes[2].action.steps[0].name". Codes (no words; the editor words them):
 *     notObject, notArray, unsupportedVersion, tooMany, tooManyIssues,
 *     invalidName, invalidId, duplicateId, invalidShape, shapeTooLarge,
 *     unknownStepType, invalidLoop, stepLoop, invalidRepeat, invalidSpeed, emptyParts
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
  maxSpeed: 10,
  maxIssues: 200,
});

const L = COMPANION_LIMITS;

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
  const hitboxes = _decodeHitboxes(raw, report);

  const companion = _deepFreeze({ spinal: COMPANION_VERSION, parts: { hidden }, defaultAction, hitboxes });
  return { companion, issues };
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
 * Out:  { id, name, bone, shape, action } or null (reported) when unusable.
 * Why:  a hitbox needs an id, a bone to follow and a hittable shape; a missing
 *       action just means "no steps yet", a malformed one drops the hitbox.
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
  return { id, name, bone, shape, action };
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
 * Out:  a normalised animation, parts or bubble step, or null (reported).
 * Why:  playback (B-009) must never meet a half-valid step, so any bad field
 *       drops the whole step (including a v1-style step `loop`); optional
 *       animation fields get their defaults.
 */
function _decodeStep(raw, path, report) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return report(path, "notObject"), null;
  const type = _own(raw, "type");
  if (Object.hasOwn(raw, "loop")) return report(`${path}.loop`, "stepLoop"), null;
  if (type === "bubble") return { type };
  if (type === "parts") {
    const show = _nameList(raw, "show", `${path}.show`, report);
    const hide = _nameList(raw, "hide", `${path}.hide`, report);
    if (!show.length && !hide.length) return report(path, "emptyParts"), null;
    return { type, show, hide };
  }
  if (type !== "animation") return report(`${path}.type`, "unknownStepType"), null;
  const name = _own(raw, "name");
  if (!_isName(name)) return report(`${path}.name`, "invalidName"), null;
  const repeat = _own(raw, "repeat") ?? 1;
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > L.maxRepeat) return report(`${path}.repeat`, "invalidRepeat"), null;
  const speed = _own(raw, "speed") ?? 1;
  if (typeof speed !== "number" || !Number.isFinite(speed) || speed <= 0 || speed > L.maxSpeed) {
    return report(`${path}.speed`, "invalidSpeed"), null;
  }
  return { type, name, repeat, speed };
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
