/**
 * status-text.js: words for the runtime's load status objects, shown in the editor's status line.
 *
 * INDEX
 *   LOADING_TEXT    loading `kind` -> text
 *   PREPARING_TEXT  preparing `kind` -> text
 *   statusText      text for one status object ("" for null or an unknown code/kind)
 *   loadedText      internal: text for a `loaded` status (per kind)
 *
 * NOTES
 *   src/runtime/ (spine-player.js, live2d.js, scene.js) emits `{ code, ...data }`;
 *   only the wording lives here, unchanged from the runtime's former English text.
 *   Unknown codes and kinds give "" (nothing shown), never a throw.
 */

export const LOADING_TEXT = {
  spine: "Loading…",
  image: "Loading image…",
  video: "Loading video…",
  gif: "Loading GIF…",
  live2d: "Loading Live2D…",
  live2dModel: "Loading Live2D model…",
};

export const PREPARING_TEXT = {
  image: "Preparing image…",
  video: "Preparing video…",
  gif: "Preparing GIF…",
  live2dRenderer: "Preparing Live2D renderer…",
};

/** In: status ({ code: "loaded", kind, ...data }).
 * Out: the loaded text for that kind, or "" for an unknown kind.
 * Why: each media kind reports different data (name/animations, url, frames). */
function loadedText(status) {
  switch (status.kind) {
    case "spine": return `Loaded ${status.name || "character"} — ${status.animations} animation(s)`;
    case "image": return `Loaded image ${status.url}`;
    case "video": return `Loaded video ${status.url}`;
    case "gif": return `Loaded GIF ${status.url} — ${status.frames} frame(s)`;
    case "live2d": return `Loaded Live2D ${status.url}`;
    default: return "";
  }
}

/** In: status ({ code, ...data } from the scene's "status" event or sprite.status, or null).
 * Out: the status line text; "" for null/undefined or an unknown code or kind.
 * Why: the runtime returns codes and data, not words; the editor shows these words. */
export function statusText(status) {
  if (!status) return "";
  switch (status.code) {
    case "loading": return Object.hasOwn(LOADING_TEXT, status.kind) ? LOADING_TEXT[status.kind] : "";
    case "parsingSkeleton": return `Parsing skeleton (Spine ${status.version}, runtime ${status.runtime})…`;
    case "preparing": return Object.hasOwn(PREPARING_TEXT, status.kind) ? PREPARING_TEXT[status.kind] : "";
    case "loaded": return loadedText(status);
    case "error": return `Error: ${status.message}`;
    case "variantMissing": return `Variant "${status.variant}" is not available for ${status.characterId}.`;
    default: return "";
  }
}
