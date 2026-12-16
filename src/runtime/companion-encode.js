/**
 * companion-encode.js: encode the supported fields of a validated v2 companion (`spinal: 2`).
 *
 * INDEX
 *   encodeCompanionBytes  validate a draft and serialise it as file bytes
 *   _fileHitbox           internal: a hitbox in file form (hold action only when set)
 *   _fileAction           internal: an action with absent combined-step parts omitted
 */
import { COMPANION_LIMITS, decodeCompanion } from "./companion-format.js";

/** In: one companion v2 draft. Out: UTF-8 file bytes, or null for an invalid/oversized draft.
 * Why: browser and desktop saves must write bytes their existing loader can read unchanged. */
export function encodeCompanionBytes(draft) {
  if (!draft || typeof draft !== "object" || Array.isArray(draft)) return null;
  const raw = { ...draft };
  if (raw.defaultAction === null) delete raw.defaultAction;
  const { companion, issues } = decodeCompanion(raw);
  if (!companion || issues.length) return null;
  const { defaultAction, defaultHoldAction, hitboxes, crop, ...rest } = companion;
  const file = { ...rest, hitboxes: hitboxes.map(_fileHitbox) };
  if (defaultAction) file.defaultAction = _fileAction(defaultAction);
  if (defaultHoldAction) file.defaultHoldAction = _fileAction(defaultHoldAction); // B-087: omitted when none
  if (crop) file.crop = { ...crop }; // B-078: additive, omitted when there is none
  const bytes = new TextEncoder().encode(`${JSON.stringify(file, null, 2)}\n`);
  return bytes.byteLength <= COMPANION_LIMITS.maxBytes ? bytes : null;
}

/** In: a decoded hitbox. Out: its file form: actions as `_fileAction`, `holdAction` only when set.
 * Why: the hold trigger (B-087) is additive; files without hold actions stay unchanged. */
function _fileHitbox({ holdAction, ...hitbox }) {
  const file = { ...hitbox, action: _fileAction(hitbox.action) };
  if (holdAction) file.holdAction = _fileAction(holdAction);
  return file;
}

/** In: a decoded action. Out: a plain copy whose combined steps omit their null parts.
 * Why: files list only the parts a step has (B-069); LEGACY `type` steps have no nulls
 *   and pass unchanged. */
function _fileAction(action) {
  const steps = action.steps.map((step) => Object.fromEntries(Object.entries(step).filter(([, v]) => v !== null)));
  return { ...action, steps };
}
