/**
 * sprite-adapters.js — the SpriteAdapter layer.
 *
 * Classifies manifest entries and loads them into the shared SpineModel
 * pipeline. Every adapter produces a uniform renderable model (a skeleton,
 * or a single-region "skeleton" around an image / GIF canvas / video), so the
 * StageRenderer, hit-testing, colour/transform handling and the editor UI
 * need no per-kind code — the adapter is the only extension point when a new
 * sprite media kind is added.
 *
 * Kind map (see the project brief):
 *   spine  — Spine binary .skel and JSON skeletons (3.7.x–4.2.x), format and
 *            version sniffed from content, dispatched by runtime-loader
 *   image  — PNG/JPEG/WebP (animated WebP shows its first frame)
 *   video  — WebM/MP4, looped via a muted <video> element
 *   gif    — animated GIF, decoded by gifuct-js and played on a canvas
 *   live2d — (reserved, NOT implemented) Cubism 3/4/5 once the user places
 *            their licensed runtime in vendor/cubism/ — never shipped.
 *
 * Character-centric scenes (characterId + variant) remain the persisted unit;
 * the adapters operate underneath that model.
 */

/** Kinds that render from a plain asset URL (no variant/skeleton files). */
const URL_KINDS = new Set(["image", "video", "gif", "live2d"]);

/** Adapters by kind. `live2d` loads a .model3.json model through the
 *  user-provided Cubism runtime (degrading when it is absent). */
export const SpriteAdapters = {
  image: {
    kind: "image",
    /** In: model, logical asset URL, optional normalised image edit list.
     * Out: image loader's promise.
     * Why: only still-image sprites can request PNG replay. */
    load(model, url, imageEdits) {
      return model.loadImageAsset(url, imageEdits);
    },
  },
  video: {
    kind: "video",
    load(model, url) {
      return model.loadVideoAsset(url);
    },
  },
  gif: {
    kind: "gif",
    load(model, url) {
      return model.loadGifAsset(url);
    },
  },
  live2d: {
    kind: "live2d",
    load(model, url) {
      return model.loadLive2DAsset(url);
    },
  },
};

/** Sprite kind for a manifest character: URL-only entries carry their kind on
 *  the record; everything else (standard characters and custom .skel) is a
 *  spine sprite. */
export function classifyCharacter(character) {
  if (!character) return "spine";
  if (URL_KINDS.has(character.kind)) return character.kind;
  return "spine";
}

/** Adapter for a sprite kind, or null when not implemented. */
export function adapterForKind(kind) {
  return SpriteAdapters[kind] ?? null;
}

/** In: model, media kind, logical asset URL, optional normalised PNG edits.
 * Out: adapter's promise, or a resolved promise for absent/unsupported media.
 * Why: each media kind uses the same scene load path; Spine needs its variant entry instead. */
export function loadSpriteMedia(model, kind, url, imageEdits) {
  const adapter = adapterForKind(kind);
  if (!adapter || !adapter.load || typeof url !== "string") {
    return Promise.resolve();
  }
  return adapter.load(model, url, imageEdits);
}
