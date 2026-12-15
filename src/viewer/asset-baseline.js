/** asset-baseline.js: remember SHA-256 baselines of source files backing drafts. */
import { sha256Hex } from "../library/content-hash.js";
import { assetUrl } from "../runtime/asset-source.js";

/** In: asset URL or null when the optional file is absent.
 * Out: promise of the lowercase SHA-256 hash, or null for a 404/missing URL.
 * Why: a save must detect files changed outside the editor since the draft started. */
export async function fetchAssetHash(url) {
  if (url == null) return null;
  const response = await fetch(assetUrl(url));
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Cannot read source file (HTTP ${response.status})`);
  return sha256Hex(new Uint8Array(await response.arrayBuffer()));
}

/** In: draft record, field ("companion"|"png") and source URL (null for absent companion).
 * Out: promise of the source baseline hash; result is cached on the draft.
 * Why: one read at open preserves conflict detection across later edits and saves. */
export function prepareBaseline(draft, field, url) {
  const key = `${field}Baseline`;
  if (draft[key]) return baselineHash(draft, field, url);
  const promise = fetchAssetHash(url).then((hash) => {
    draft[key] = { hash };
    return hash;
  }, (error) => {
    draft[key] = { error };
    throw error;
  });
  draft[key] = { promise };
  promise.catch(() => {});
  return promise;
}

/** In: draft record, field and source URL. Out: promise of the baseline hash or null.
 * Why: save adapters need the original bytes' identity even after an async load. */
export async function baselineHash(draft, field, url) {
  const entry = draft[`${field}Baseline`];
  if (!entry) return prepareBaseline(draft, field, url);
  if (entry.error) throw entry.error;
  if (entry.promise) return entry.promise;
  return entry.hash;
}

/** In: draft record, field and hash returned by a successful save/undo.
 * Out: none; updates the baseline without changing any draft edits.
 * Why: the next save compares against the bytes this session last wrote or restored. */
export function setBaseline(draft, field, hash) {
  draft[`${field}Baseline`] = { hash: hash ?? null };
}
