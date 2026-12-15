/** companion-encode.js: encode the supported fields of a validated v2 companion (`spinal: 2`). */
import { COMPANION_LIMITS, decodeCompanion } from "./companion-format.js";

/** In: one companion v2 draft. Out: UTF-8 file bytes, or null for an invalid/oversized draft.
 * Why: browser and desktop saves must write bytes their existing loader can read unchanged. */
export function encodeCompanionBytes(draft) {
  if (!draft || typeof draft !== "object" || Array.isArray(draft)) return null;
  const raw = { ...draft };
  if (raw.defaultAction === null) delete raw.defaultAction;
  const { companion, issues } = decodeCompanion(raw);
  if (!companion || issues.length) return null;
  const { defaultAction, ...file } = companion;
  if (defaultAction) file.defaultAction = defaultAction;
  const bytes = new TextEncoder().encode(`${JSON.stringify(file, null, 2)}\n`);
  return bytes.byteLength <= COMPANION_LIMITS.maxBytes ? bytes : null;
}
