/**
 * status-text.js: words for the runtime's load status objects, shown in the editor's status line.
 *
 * INDEX
 *   LOADING_TEXT    loading `kind` -> text
 *   PREPARING_TEXT  preparing `kind` -> text
 *   statusText      text for one status object ("" for null or an unknown code/kind)
 *   loadedText      internal: text for a `loaded` status (per kind)
 *   errorMessage    internal: wording for a runtime error code or its raw message
 *
 * NOTES
 *   src/runtime/ emits `{ code, ...data }`; runtime-owned wording lives here.
 *   Unknown status codes and media kinds give "" (nothing shown). Error statuses
 *   without a wording match use the message as-is, including undefined.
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

/** In: status ({ code: "error", errorCode, ...data }).
 * Out: the previous runtime error wording, or the raw message (possibly undefined).
 * Why: editor wording belongs here; native errors must keep their original text. */
function errorMessage(status) {
  switch (status.errorCode) {
    case "httpFetchFailed": return `Cannot fetch ${status.path} (HTTP ${status.httpStatus})`;
    case "imageLoadFailed": return `Cannot load image: ${status.url}`;
    case "videoLoadFailed": return `Cannot load video: ${status.url}`;
    case "spineContextMissing": return "SpineModel.gl must be set before load()";
    case "gifNoFrames": return `No frames found in ${status.url}`;
    case "live2dCanvasMissing": return "Live2D offscreen canvas unavailable";
    case "spineTextureLoadFailed": return `Failed to load texture image: ${status.path}`;
    case "spineVersionUnsupported":
      return `Unsupported Spine skeleton version "${status.version || "unknown"}" — Spinal Board supports Spine 3.7, 3.8, 4.0, 4.1 and 4.2 exports.`;
    case "spineRuntimeMissing":
      return `Spine ${status.runtime} runtime failed to load (vendor/spine-${status.runtime}).`;
    case "cubismScriptLoadFailed": return `Failed to load Cubism script: ${status.src}`;
    case "cubismRuntimeMissing": return "Cubism runtime is not installed (see vendor/cubism/README.md)";
    case "live2dMocUnreferenced": return `${status.url}: no model (.moc3) referenced`;
    case "live2dMocFetchFailed": return `Cannot fetch ${status.path}`;
    case "live2dMocLoadFailed": return `${status.name}: failed to load .moc3`;
    case "live2dBoundsMissing": return `${status.name}: could not measure model bounds`;
    case "live2dWebglUnavailable": return "WebGL unavailable for Live2D offscreen canvas";
    case "live2dTextureLoadFailed": return `Cannot load texture ${status.name}`;
    case "libraryFileMissing": return `Missing library file: ${status.path}`;
    default: return status.message;
  }
}

/** In: status ({ code, ...data } from the scene's "status" event or sprite.status, or null).
 * Out: status-line text, including the "Error: " prefix for errors; "" for absent/unknown statuses.
 * Why: editor text is independent of how the runtime loads sprites. */
export function statusText(status) {
  if (!status) return "";
  switch (status.code) {
    case "loading": return Object.hasOwn(LOADING_TEXT, status.kind) ? LOADING_TEXT[status.kind] : "";
    case "parsingSkeleton": return `Parsing skeleton (Spine ${status.version}, runtime ${status.runtime})…`;
    case "preparing": return Object.hasOwn(PREPARING_TEXT, status.kind) ? PREPARING_TEXT[status.kind] : "";
    case "loaded": return loadedText(status);
    case "error": return `Error: ${errorMessage(status)}`;
    case "variantMissing": return `Variant "${status.variant}" is not available for ${status.characterId}.`;
    default: return "";
  }
}
