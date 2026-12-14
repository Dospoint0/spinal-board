/**
 * Loads the character manifest.
 *
 * Primary source: the local server's dynamic `api/manifest` endpoint, which
 * scans the current library folder on every request — newly added folders
 * show up on the next page load with no manual step. An empty library is a
 * valid state and must NOT fall back to the bundled manifest.
 *
 * Fallback: the bundled src/library/manifest.js (generated), used only when the app is
 * served WITHOUT the API (plain static hosting) — i.e. when the fetch fails or
 * returns no characters array.
 */
import { CHARACTERS as BUNDLED_CHARACTERS } from "./manifest.js";

/**
 * @returns {Promise<{characters: Array<object>, root: string|null, warnings: string[], live: boolean}>}
 *   `root` is the library folder the server scanned (null without a server),
 *   `warnings` lists files the scanner skipped, `live` is false when the
 *   bundled fallback was used.
 */
export async function loadLibrary() {
  try {
    const res = await fetch("api/manifest", { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.characters)) {
        return {
          characters: data.characters,
          root: typeof data.root === "string" ? data.root : null,
          warnings: Array.isArray(data.warnings) ? data.warnings : [],
          live: true,
        };
      }
    }
  } catch {
    // No API (static deployment) — fall through to the bundled manifest.
  }
  return { characters: BUNDLED_CHARACTERS, root: null, warnings: [], live: false };
}
