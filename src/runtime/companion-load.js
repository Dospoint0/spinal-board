/**
 * companion-load.js: fetch, check and decode a model's optional `.spinal.json` companion.
 *
 * INDEX
 *   loadCompanion        fetch + readCompanionBytes for one companion; never rejects
 *   companionStatus      the model's `loaded` status enriched with the companion outcome
 */
import { assetUrl } from "./asset-source.js";
import { readCompanionBytes, COMPANION_LIMITS } from "./companion-format.js";

/**
 * In:   logical companion path or URL (a Spine variant entry's `companion`).
 * Out:  Promise of readCompanionBytes' result; a failed fetch gives
 *       { companion: null, issues: [], reason: "companionFetchFailed" }.
 * Why:  companion data is optional: a broken file must never fail or delay the
 *       model, so failures become a code (status data + one console diagnostic).
 * Side effects / errors: network/file read; console.warn with a code on any
 *       failure or dropped content; never throws.
 */
export async function loadCompanion(path) {
  const warn = (code, data) => console.warn("[companion]", code, path, data ?? "");
  const fail = (reason, data) => (warn(reason, data), { companion: null, issues: [], reason });
  let bytes;
  try {
    const res = await fetch(assetUrl(path));
    if (!res.ok) return fail("companionFetchFailed", { httpStatus: res.status });
    if (Number(res.headers.get("content-length")) > COMPANION_LIMITS.maxBytes) return fail("companionTooLarge");
    bytes = await res.arrayBuffer();
  } catch {
    return fail("companionFetchFailed");
  }
  const result = readCompanionBytes(bytes);
  if (result.reason) warn(result.reason, result.issues.length ? result.issues : undefined);
  else if (result.issues.length) warn("companionIssues", result.issues);
  return result;
}

/**
 * In:   the `loaded` status a Spine load just emitted; loadCompanion's result.
 * Out:  a new status: the same fields plus `companion` ("loaded" | "rejected"),
 *       `companionIssues` (count) and, when rejected, `companionReason` (code).
 * Why:  the arrival signal (B-041) re-uses the existing `loaded` status, so
 *       `sprite.status.code` stays "loaded" and the editor's wording is unchanged.
 * Side effects / errors: none.
 */
export function companionStatus(loaded, { companion, issues, reason }) {
  const status = { ...loaded, companion: companion ? "loaded" : "rejected", companionIssues: issues.length };
  if (reason) status.companionReason = reason;
  return status;
}
