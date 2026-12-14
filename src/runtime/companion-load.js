/**
 * companion-load.js: fetch and decode a model's optional `.spinal.json` companion.
 *
 * INDEX
 *   loadCompanion   fetch, size-check, parse and decode one companion; never rejects
 */
import { assetUrl } from "./asset-source.js";
import { decodeCompanion, COMPANION_LIMITS } from "./companion-format.js";

/**
 * In:   logical companion path or URL (a Spine variant entry's `companion`).
 * Out:  Promise of the decoded, frozen companion, or null when it is missing,
 *       unreadable, too large, not JSON or of an unsupported version.
 * Why:  companion data is optional: a broken file must never fail or delay the
 *       model, so failures become one console diagnostic with a code.
 * Side effects / errors: network/file read; console.warn with a code on any
 *       failure or dropped content; never throws.
 */
export async function loadCompanion(path) {
  const warn = (code, data) => console.warn("[companion]", code, path, data ?? "");
  let text;
  try {
    const res = await fetch(assetUrl(path));
    if (!res.ok) return warn("companionFetchFailed", { httpStatus: res.status }), null;
    if (Number(res.headers.get("content-length")) > COMPANION_LIMITS.maxBytes) return warn("companionTooLarge"), null;
    const bytes = await res.arrayBuffer();
    if (bytes.byteLength > COMPANION_LIMITS.maxBytes) return warn("companionTooLarge"), null;
    text = new TextDecoder().decode(bytes);
  } catch {
    return warn("companionFetchFailed"), null;
  }
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return warn("companionNotJson"), null;
  }
  const { companion, issues } = decodeCompanion(raw);
  if (!companion) return warn("companionUnsupported", issues), null;
  if (issues.length) warn("companionIssues", issues);
  return companion;
}
