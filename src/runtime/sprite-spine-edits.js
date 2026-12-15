/**
 * sprite-spine-edits.js: per-sprite Spine asset edits stored in the scene (B-052).
 * A sprite's `spineEdits` is a whole companion v1 object that replaces the
 * loaded `.spinal.json` for that sprite only (owner decision 2026-12-15).
 *
 * INDEX
 *   normaliseSpineEdits   validated, frozen companion or null
 *   serialiseSpineEdits   detached plain copy for the scene file
 *
 * NOTES
 *   Valid means exactly what encodeCompanionBytes accepts (decodes with no
 *   issues and fits the file size limit), so a stored edit can always be saved
 *   to the source file unchanged.
 */
import { decodeCompanion } from "./companion-format.js";
import { encodeCompanionBytes } from "./companion-encode.js";

/** In: raw companion (anything; `defaultAction: null` allowed). Out: deep-frozen decoded companion, or null.
 * Why: scene data is untrusted; invalid edits are ignored rather than half-applied. */
export function normaliseSpineEdits(raw) {
  if (!encodeCompanionBytes(raw)) return null;
  const copy = { ...raw };
  if (copy.defaultAction === null) delete copy.defaultAction;
  return decodeCompanion(copy).companion;
}

/** In: normalised companion. Out: a new unfrozen plain object with the same fields.
 * Why: captured scene state is mutated and cloned by callers; the live edit must stay frozen. */
export function serialiseSpineEdits(companion) {
  return JSON.parse(JSON.stringify(companion));
}
