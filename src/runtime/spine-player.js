/**
 * spine-player.js: model playback and shared-canvas rendering.
 *
 * INDEX (by concern)
 *   loadImageElement / loadVideoElement   decode media or reject with typed errors
 *   disposeTexture   internal: release a texture without blocking teardown
 *   SpineModel   load and render one Spine, Live2D or media sprite
 *     load / loadImageAsset / loadVideoAsset / loadGifAsset / loadLive2DAsset
 *                  load paths; still images may replay saved PNG edits before upload
 *     imageSize / applyPngEdits   still-image pixel size and transactional PNG authoring
 *     reloadPngSource   re-read the PNG file after an in-place save and replay edits on it (B-063)
 *     _imageLoadedStatus  internal: loaded still-image status with pixel dimensions
 *     _initStillImage   internal: initialise image texture and bounds, falling back to decoded source
 *     _initFromImageLike / _buildImageBody   internal: install / build a single-region media body
 *     _computeBounds / _setupGeometry   internal: setup-pose bounds and bone positions
 *     _setStatus   internal: forward one status object to onStatus
 *     _loadTextures   internal: load Spine atlas page textures
 *     companion    read-only decoded `.spinal.json` of the loaded Spine variant, or null
 *     effectiveCompanion / setCompanionOverride / _applyCompanionParts
 *     replaceFileCompanion   swap in the companion just saved to the file (B-063)
 *                  scene per-sprite edits (B-052) replacing the file companion; its default mask
 *     bounds / crop / setSpineDraftCrop / clearSpineDraftCrop / _applyCrop / _updateCropQuad
 *                  B-078 crop: cropped bounds, effective crop, draft preview, clip-space quad
 *     partNames / setHiddenParts / hidden   part list, hidden parts, hidden model
 *     setSpineDraftParts / _applySpineActionParts / _resolveHiddenSlots   asset masks and scene union
 *     playSpineAction / spineActionActive / spineActionRun / stopSpineAction   action playback, finite or looping set (preview and clicks)
 *     update / _applySpinePose / setAnimation / togglePause / restart / setLoop / setSpeed   playback controls
 *     startClickAnimation / stopClickAnimation   legacy hold-to-play controls
 *     layout / layoutPinned / _placeCamera / _orient   place the body on screen (fit a frame)
 *     rotation / setRotation / setMirror   orient the model around its own centre
 *     modelRect / worldToScreen / screenToWorld   fit geometry and point transforms
 *     boneStageTransform / boneScreenOffset   current bone affine / offset from setup pose
 *     companionHitboxAt / spineActionAtPoint   hitbox at a stage point / its action, then the artwork default (click or hold trigger)
 *     hitTest / _pointInSkeleton   tight test of a stage / world point against visible artwork (inside the crop)
 *     slotsAtPoint / slotsInRect   visible slot names at a stage point / overlapping a stage rect, top first
 *     slotBone     name of the bone a slot is attached to
 *     animationParts   bones and slots an animation keys and moves (see animation-parts.js)
 *     _outlinesVisible / _slotOutline / _outlineScratch   internal: shared visibility rule and reused outline buffer
 *     _disposeModel / dispose   discard asset state and invalidate pending loads
 *   SpinePlayer  render an offscreen thumbnail
 *     load / renderFrame / unload / dispose   load, draw one frame, free for reuse, tear down
 *     _initGL   internal: initialize thumbnail WebGL or throw
 *   StageRenderer  draw models on one stage; _layoutAll freezes each first fit;
 *                  skips models with `hidden` in _frame and hitTest
 *     _ensureGL   internal: initialize shared WebGL before attaching models
 *     setBackdrop / setModelBlendMode / setModelHaze   opt-in compositor inputs
 *     _prepareBlend / _releaseBlend     switch and manage the blended stage pass
 *     _drawShadow   contact shadow under a model's feet, before the model (B-035)
 *     _drawModel    draw one model, inside its crop mask when cropped (B-078)
 *     renderOnce / canvasPixels / pixelSignature   one frame and pixel stats (tests, screenshots)
 *
 *  - SpineModel    — one loaded skeleton with playback state. No canvas, no
 *                    GL, no render loop: it renders into a SceneRenderer
 *                    (shared by the stage) using its own camera, and can be
 *                    fitted/scaled on the shared canvas. Content may extend
 *                    beyond a sprite's fitted frame and overlap neighbours
 *                    (only the canvas edge clips).
 *  - SpinePlayer   — self-contained player (own canvas/renderer/loop) around a
 *                    SpineModel, used for offscreen preview thumbnails.
 *  - StageRenderer — renders many SpineModels on ONE shared canvas: one frame
 *                    loop, one clear, one draw per model with a per-model
 *                    camera. Every sprite keeps its own explicit layout —
 *                    there is no automatic equal-width arrangement and no
 *                    auto re-fit when sprites are added or removed.
 *
 * Runtime selection: the bundled runtimes are spine-webgl 3.7.94
 * (window.spine37), 3.8.95 (window.spine38), 4.0.31 (window.spine40),
 * 4.1.56 (window.spine41) and 4.2.120 (window.spine42); each skeleton — binary .skel or JSON, detected by
 * content sniffing — is decoded by the runtime matching its version header,
 * and each runtime gets its own SceneRenderer on the shared WebGL context.
 */
import { assetUrl, freshAssetUrl } from "./asset-source.js";
import { RuntimeLoadError, loadErrorStatus } from "./load-error.js";
import {
  detectSkeleton,
  pickRuntime,
  runtimeLabelFor,
  legacyAtlasTextureLoader,
  attachPageTexture,
} from "./runtime-loader.js";
import { parseGIF, decompressFrames } from "gifuct-js";
import { Live2DModel } from "./live2d.js";
import { isPngAsset, replayPngEdits } from "./png-replay.js";
import { loadCompanion, companionStatus } from "./companion-load.js";
import { hitboxAtPoint, projectBoneToStage } from "./companion-hitboxes.js";
import { previewAction, SpineAction } from "./spine-action.js";
import { spriteTurn, orientCamera, rotateStagePoint } from "./model-orientation.js";
import { BlendCompositor } from "./blend-compositor.js";
import { StageBackdrop } from "./stage-backdrop.js";
import { ContactShadow, shadowEllipse } from "./contact-shadow.js";
import { CropMask, croppedBounds, cropContains, clipToCrop } from "./model-crop.js";
import { pointInPolygon, polygonsOverlap } from "./outline-geometry.js";
import { timelineParts } from "./animation-parts.js";

export const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2];

/** How much of its fitted frame the model's body should fill when fitted. */
export const FIT_MARGIN = 0.9;

const WEBGL_OPTS = { alpha: true, antialias: true, premultipliedAlpha: true };

/**
 * In:   image URL or logical library path.
 *       Option fresh: bypass cached copies (B-063, re-read a just-saved file).
 * Out:  Promise of the decoded image, or a rejection on failure.
 * Why:  the texture needs the decoded source and its natural dimensions.
 */
function loadImageElement(url, { fresh = false } = {}) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new RuntimeLoadError({ errorCode: "imageLoadFailed", url }));
    img.src = fresh ? freshAssetUrl(url) : assetUrl(url);
  });
}

/** In: optional GL texture. Out: none; releases the texture if available.
 * Why: a driver teardown failure must not disrupt an already installed body. */
function disposeTexture(texture) {
  try {
    texture?.dispose?.();
  } catch (err) {
    console.warn("texture dispose failed:", err);
  }
}

/**
 * In:   video URL or logical library path.
 * Out:  Promise of a muted, looping video with known dimensions; rejects on failure.
 * Why:  some browsers only deliver frames to a playing, laid-out element.
 * Side effects: adds the video to the DOM offscreen and starts muted playback.
 */
function loadVideoElement(url) {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = "auto";
    video.crossOrigin = "anonymous";
    video.style.position = "fixed";
    video.style.left = "-9999px";
    video.style.width = "2px";
    video.style.height = "2px";
    const fail = () => reject(new RuntimeLoadError({ errorCode: "videoLoadFailed", url }));
    video.addEventListener("error", fail);
    video.addEventListener(
      "loadedmetadata",
      () => {
        if (!video.videoWidth || !video.videoHeight) return fail();
        resolve(video);
      },
      { once: true }
    );
    document.body.appendChild(video);
    video.src = assetUrl(url);
    video.load();
    video.play().catch(() => {});
  });
}

/* ------------------------------------------------------------------ *
 * SpineModel
 * ------------------------------------------------------------------ */

/** First non-whitespace byte (after an optional UTF-8 BOM) is '{'? */
function looksLikeJson(bytes) {
  const n = Math.min(bytes ? bytes.length : 0, 4);
  for (let i = 0; i < n; i++) {
    const b = bytes[i];
    if (i < 3 && (b === 0xef || b === 0xbb || b === 0xbf)) continue; // BOM bytes
    if (b === 9 || b === 10 || b === 13 || b === 32) continue; // whitespace
    return b === 0x7b; // '{'
  }
  return false;
}

/** Best-effort pma flag read from the first atlas page header (the 3.x
 *  runtimes do not parse it onto their page objects). */
function atlasTextPma(atlasText) {
  const head = String(atlasText || "").split(/\r?\n\r?\n/)[0];
  const m = /^\s*pma:\s*(true|false)\s*$/im.exec(head);
  return m ? m[1] === "true" : undefined;
}

export class SpineModel {
  /** In: none. Out: unloaded model with separate scene and asset state.
   * Why: the stage can reuse one model across asset loads without losing scene flags. */
  constructor() {
    /** Raw WebGL context (set by the owner before load()). */
    this.gl = null;
    this.runtime = null;
    this.runtimeName = null;
    this.atlas = null;
    this.skeleton = null;
    this.state = null;
    this.stateData = null;
    /** OrthoCamera from this.runtime, created on load. */
    this.camera = null;
    /** World-space bounds of the model (setup pose); `bounds` is these limited to the crop. */
    this.setupBounds = { x: 0, y: 0, w: 0, h: 0 };
    /** B-078 crop: undefined = no draft (use the effective companion), null / rect = draft. */
    this._draftCrop = undefined;
    this._crop = null; // effective crop rectangle (skeleton units) or null
    this._cropBounds = null; // setupBounds limited to the crop, or null without a crop
    /** Crop corners in clip space (Float32Array(8)) for the stage's CropMask, or null. */
    this.cropQuad = null;

    this.animationNames = [];
    this.currentAnimation = null;
    this.playing = false;
    this.paused = false;
    this.loop = true;
    this.speed = 1;
    this.mirror = false; // horizontally mirrored (flips the rendered image)
    this.blendMode = "normal"; // assigned by scene/StageRenderer, never by a loaded asset
    this.haze = null; // [r, g, b, amount] depth haze (B-036), set through StageRenderer.setModelHaze
    this.shadow = null; // normalised contact shadow settings (B-035), drawn by StageRenderer
    this._turn = null; // orientation is kept when the underlying model reloads
    this._placement = null; // fitted canvas and unrotated camera position
    /** "spine" (skeleton) | "image" (single image) | "video" (webm texture)
     *  | "gif" (gifuct-decoded animated canvas). */
    this.kind = "spine";
    /** <video> element for kind "video" (re-uploaded as a texture per frame). */
    this.videoEl = null;
    /** Offscreen canvas for kind "gif" (decoded frames painted per tick). */
    this.gifCanvas = null;
    this.gifFrames = null; // decoded patches (gifuct)
    this.gifTime = 0; // elapsed play time in seconds
    this.gifIndex = 0; // current frame index
    this.gifTotal = 0; // total duration in seconds
    this.gifLastTick = 0; // last rAF timestamp for wall-clock advancement
    /** Live2D/Cubism model for kind "live2d" (null otherwise). */
    this.live2d = null;
    /** GLTexture for kind "image"/"video" (video frames refreshed every frame). */
    this.texture = null;
    this._pngSource = null; // logical URL and decoded original, retained for live replay
    this._clickActive = false;
    /** When true the stage keeps updating this model but neither draws nor
     *  hit-tests it. Survives reloads (owned by the scene, not the asset). */
    this.hidden = false;
    /** Part names (Spine slot names / Live2D part ids) not drawn or
     *  hit-tested; kept across reloads, unknown names are ignored. */
    this.hiddenParts = new Set();
    this._assetHiddenParts = new Set();
    this._hasSpineDraftParts = false;
    this._spineAction = null;
    /** Union of asset-hidden and scene-hidden slots, and same-length scratch
     *  storage for their attachments during draw. */
    this._hiddenSlots = [];
    this._hiddenStash = [];
    /** Reused world-space outline buffer for slot queries (see _slotOutline). */
    this._outline = null;
    /** Decoded companion of the loaded Spine variant (see `companion`). */
    this._companion = null;
    /** Scene-owned per-sprite companion (B-052) that replaces `_companion`; survives reloads. */
    this._companionOverride = null;

    this._loadToken = 0;
    this.loadId = 0;
    this.onAnimationsChanged = null;
    this.onStatus = null;
  }

  get premultipliedAlpha() {
    if (!this.atlas || !this.atlas.pages.length) return false;
    const page = this.atlas.pages[0];
    // 4.x pages carry a parsed `pma`; 3.x pages do not, so fall back to the
    // value parsed from the atlas text in load().
    if (typeof page.pma === "boolean") return page.pma;
    return this._pmaFallback ?? false;
  }

  /**
   * In:   none.
   * Out:  the decoded, deep-frozen `.spinal.json` companion of the loaded Spine
   *       variant (format in companion-format.js), or null when absent, broken,
   *       not loaded yet, or the model holds no Spine skeleton.
   * Why:  hitboxes, actions and default part toggles travel with the model
   *       (B-030); nobody may change them through the model.
   */
  get companion() {
    return this._companion;
  }

  /**
   * In:   none.
   * Out:  the companion this model acts on: the scene's per-sprite edit when set,
   *       else the loaded file companion (`companion`), else null.
   * Why:  B-052: edits made in the configurer live per sprite in the scene;
   *       `companion` keeps meaning "the file" for the configurer.
   */
  get effectiveCompanion() {
    return this._companionOverride ?? this._companion;
  }

  /**
   * In:   companion (a decoded, frozen v2 companion) or null to fall back to the file.
   * Out:  none.
   * Why:  the scene owns the override; the model re-applies its default part mask
   *       now and after every (re)load, unless a configurer draft mask is installed.
   */
  setCompanionOverride(companion) {
    this._companionOverride = companion ?? null;
    if (!this._hasSpineDraftParts) this._applyCompanionParts();
    this._applyCrop();
  }

  /**
   * In:   companion (a decoded, frozen v2 companion) or null.
   * Out:  none.
   * Why:  after an in-place save the file on disk changed; already loaded models
   *       must act on the saved companion without reloading the skeleton (B-063).
   */
  replaceFileCompanion(companion) {
    if (this.kind !== "spine" || !this.skeleton) return;
    this._companion = companion ?? null;
    if (!this._hasSpineDraftParts) this._applyCompanionParts();
    this._applyCrop();
  }

  /** In: none. Out: none; asset-hidden parts := the effective companion's default mask.
   * Why: one place sets slot defaults from whichever companion is in effect. */
  _applyCompanionParts() {
    this._assetHiddenParts = new Set(this.effectiveCompanion?.parts.hidden ?? []);
    this._resolveHiddenSlots();
  }

  /**
   * In:   none.
   * Out:  world-space bounds used for fitting, `modelRect` and the camera pivot: the setup-pose
   *       bounds limited to the crop (B-078, see `croppedBounds`), else the setup-pose bounds.
   * Why:  a cropped model is sized, centred and selected by what it can draw.
   */
  get bounds() {
    return this._cropBounds ?? this.setupBounds;
  }

  /** In: none. Out: the crop in effect ({ x, y, width, height }, skeleton units) or null.
   * Why: B-078 read access for the configurer and tests: the draft crop while one is
   *   installed, else the effective companion's crop. */
  get crop() {
    return this._crop;
  }

  /**
   * In:   crop draft: { x, y, width, height } (already validated, see scene.setSpineDraftCrop)
   *       or null to preview the model without a crop.
   * Out:  true when installed on a loaded Spine model.
   * Why:  B-078 crop authoring previews a crop like setSpineDraftParts: no scene or file
   *       writes; the draft wins over the companion until `clearSpineDraftCrop` or the next load.
   */
  setSpineDraftCrop(crop) {
    if (this.kind !== "spine" || !this.skeleton) return false;
    this._draftCrop = crop ? { x: crop.x, y: crop.y, width: crop.width, height: crop.height } : null;
    this._applyCrop();
    return true;
  }

  /** In: none. Out: true when a draft crop was dropped.
   * Why: leaving crop authoring goes back to the effective companion's crop. */
  clearSpineDraftCrop() {
    if (this._draftCrop === undefined) return false;
    this._draftCrop = undefined;
    this._applyCrop();
    return true;
  }

  /**
   * In:   none (draft crop, effective companion, setup bounds).
   * Out:  none; sets the effective crop, the cropped bounds, and re-fits a laid-out model.
   * Why:  one place resolves the crop whenever the companion, a draft or the skeleton changes.
   *       The sprite keeps its frame (layout x/y, fw/fh): the cropped area is fitted into it,
   *       as the next layout pass would do.
   */
  _applyCrop() {
    const spine = this.kind === "spine" && !!this.skeleton;
    const crop = !spine ? null : this._draftCrop !== undefined ? this._draftCrop : this.effectiveCompanion?.crop ?? null;
    this._crop = crop;
    this._cropBounds = crop ? croppedBounds(this.setupBounds, crop) : null;
    const placed = this._placement;
    if (placed?.frameW) this._placeCamera(placed.width, placed.height, placed.x, placed.y, placed.frameW, placed.frameH);
    else this.cropQuad = null;
  }

  /** In: none. Out: none; refreshes `cropQuad` (clip-space crop corners) after any camera change.
   * Why: the stage draws every frame without allocating; the quad only changes with layout,
   *   mirror, rotation or the crop. */
  _updateCropQuad() {
    const crop = this._crop;
    if (!crop || !this._placement) {
      this.cropQuad = null;
      return;
    }
    const quad = this.cropQuad ?? new Float32Array(8);
    const corners = [crop.x, crop.y, crop.x + crop.width, crop.y, crop.x + crop.width, crop.y + crop.height, crop.x, crop.y + crop.height];
    for (let i = 0; i < 8; i += 2) {
      const p = this.worldToScreen(corners[i], corners[i + 1], 1, 1);
      quad[i] = p.x * 2 - 1;
      quad[i + 1] = 1 - p.y * 2;
    }
    this.cropQuad = quad;
  }

  /**
   * In:   entry { skel, atlas, companion? } asset paths; this.gl must be set.
   * Out:  Promise resolved once the skeleton is ready (or superseded); status
   *       objects: loading/parsingSkeleton/loaded (kind "spine") or typed error.
   *       The optional companion is fetched in parallel and set on `companion`
   *       after "loaded" (never delays it); then "loaded" is re-emitted with
   *       the companion outcome fields and applying any default part mask.
   * Why:  one SpineModel is reused across variant/character changes, so a
   *       reload re-resolves the kept hidden parts against the new skeleton.
   * Side effects / errors: cancels Play and replaces the model; rejects on fetch/parse errors.
   */
  async load(entry) {
    this.stopSpineAction();
    const token = ++this._loadToken;
    this._setStatus({ code: "loading", kind: "spine" });
    const companionJob = typeof entry?.companion === "string" ? loadCompanion(entry.companion) : null;
    try {
      const [skelRes, atlasRes] = await Promise.all([fetch(assetUrl(entry.skel)), fetch(assetUrl(entry.atlas))]);
      if (!skelRes.ok) {
        throw new RuntimeLoadError({ errorCode: "httpFetchFailed", path: entry.skel, httpStatus: skelRes.status });
      }
      if (!atlasRes.ok) {
        throw new RuntimeLoadError({ errorCode: "httpFetchFailed", path: entry.atlas, httpStatus: atlasRes.status });
      }
      if (token !== this._loadToken) return;

      const skeletonBytes = new Uint8Array(await skelRes.arrayBuffer());
      const atlasText = await atlasRes.text();

      // Content sniff: .skel files are normally Spine binary, but many game
      // folders ship JSON skeletons — sometimes misnamed with a .skel
      // extension — so decide from the payload, not the filename.
      const jsonText = looksLikeJson(skeletonBytes) ? new TextDecoder().decode(skeletonBytes) : null;
      const { kind, version } = detectSkeleton(skeletonBytes, jsonText ?? "");
      const runtime = pickRuntime(version);
      if (token !== this._loadToken) return;
      if (!this.gl) throw new RuntimeLoadError({ errorCode: "spineContextMissing" });

      this._disposeModel();
      this.runtime = runtime;
      this.runtimeName = runtimeLabelFor(version) || version || "?";
      this._setStatus({ code: "parsingSkeleton", version, runtime: this.runtimeName });

      const atlas = new runtime.TextureAtlas(atlasText, legacyAtlasTextureLoader(runtime));
      this._pmaFallback =
        typeof atlas.pages?.[0]?.pma === "boolean" ? undefined : atlasTextPma(atlasText);
      await this._loadTextures(atlas, entry.atlas);
      if (token !== this._loadToken) return;

      const loader = new runtime.AtlasAttachmentLoader(atlas);
      const data =
        kind === "json"
          ? new runtime.SkeletonJson(loader).readSkeletonData(jsonText)
          : new runtime.SkeletonBinary(loader).readSkeletonData(skeletonBytes);
      if (token !== this._loadToken) return;

      this.atlas = atlas;
      this.skeleton = new runtime.Skeleton(data);
      this.stateData = new runtime.AnimationStateData(data);
      this.state = new runtime.AnimationState(this.stateData);
      this.state.timeScale = this.speed;
      this.animationNames = data.animations.map((a) => a.name);
      this.camera = new runtime.OrthoCamera(1, 1);
      this._applyCompanionParts(); // scene override now; the file companion arrives below

      this._computeBounds();
      this._applyCrop();

      // Default animation: exact "idle", else any name containing "idle",
      // else the first animation.
      const wanted =
        this.animationNames.find((n) => n === "idle") ??
        this.animationNames.find((n) => n.includes("idle")) ??
        this.animationNames[0] ??
        null;
      this.currentAnimation = wanted;
      if (wanted) this.state.setAnimation(0, wanted, this.loop);
      this.playing = !!wanted;
      this.paused = false;

      this.onAnimationsChanged?.(this.animationNames, wanted);
      const loaded = {
        code: "loaded",
        kind: "spine",
        name: this.skeleton.data.name || "",
        animations: this.animationNames.length,
      };
      this._setStatus(loaded);
      this.loadId++;
      companionJob?.then((result) => {
        if (token !== this._loadToken) return;
        this._companion = result.companion;
        if (!this._hasSpineDraftParts && this._companion) this._applyCompanionParts();
        this._applyCrop();
        this._setStatus(companionStatus(loaded, result)); // B-041 arrival signal
      });
    } catch (err) {
      if (token === this._loadToken) {
        console.error("[SpineModel] load failed:", err);
        this._companion = null;
        this._setStatus(loadErrorStatus(err));
        this.animationNames = [];
        this.currentAnimation = null;
        this.playing = false;
        this.onAnimationsChanged?.(this.animationNames, null);
        this.loadId++;
        throw err;
      }
      // A newer load superseded this one; silently ignore.
    }
  }

  /**
   * In:   logical image URL and optional normalised PNG edit list.
   * Out:  Promise resolved once loaded as kind "image" (or superseded); status
   *       objects: loading/preparing/loaded (kind "image", loaded has url and pixel size) or typed error.
   * Why:  edited pixels use the same skeleton as the original, so fit, mirror,
   *       hit-testing, tint, opacity and layers work unchanged. Edits replay
   *       (async) before the old model goes, so a superseded load changes nothing.
   * Side effects / errors: replaces the current model; rejects on load errors.
   */
  async loadImageAsset(url, imageEdits) {
    const token = ++this._loadToken;
    this._setStatus({ code: "loading", kind: "image" });
    try {
      const img = await loadImageElement(url);
      if (token !== this._loadToken) return;
      if (!this.gl) throw new RuntimeLoadError({ errorCode: "spineContextMissing" });
      this._setStatus({ code: "preparing", kind: "image" });
      const edited = imageEdits?.ops?.length && isPngAsset(url)
        ? await replayPngEdits(img, imageEdits, this.gl)
        : null;
      if (token !== this._loadToken) {
        if (edited) edited.width = 0; // release the unused canvas surface
        return;
      }
      this._disposeModel();
      this.runtime = pickRuntime("4.1");
      this.runtimeName = "4.1.56";
      this.kind = "image";
      this._initStillImage(img, edited);
      if (isPngAsset(url)) this._pngSource = { url, original: img };
      this._setStatus(this._imageLoadedStatus(url));
      this.onAnimationsChanged?.(this.animationNames, null);
      this.loadId++;
    } catch (err) {
      if (token === this._loadToken) {
        console.error("[SpineModel] image load failed:", err);
        this._setStatus(loadErrorStatus(err));
        this.animationNames = [];
        this.currentAnimation = null;
        this.playing = false;
        this.onAnimationsChanged?.(this.animationNames, null);
        this.loadId++;
        throw err;
      }
    }
  }

  /** In: none.
   * Out: a fresh { width, height } in rendered still-image pixels, or null.
   * Why: PNG edit coordinates follow replayed pixels, not the fitted stage box. */
  imageSize() {
    if (this.kind !== "image" || !this.skeleton) return null;
    const { width, height } = this.skeleton.data;
    return { width, height };
  }

  /** In: the logical URL of the current still image.
   * Out: the loaded status with the dimensions of its installed texture.
   * Why: regular load and authoring must report the same pixel coordinates. */
  _imageLoadedStatus(url) {
    return { code: "loaded", kind: "image", url, ...this.imageSize() };
  }

  /** In: logical URL, normalised edits, { allowFallback, isCurrent, commit } from the scene;
   *   optional `original` replaces the decoded source the edits replay from (reloadPngSource).
   * Out: Promise<boolean>; false leaves the installed image untouched.
   * Why: prepare a replacement from the original without changing transforms or
   *   disturbing the GL texture on failure. Commit the scene list before notifying listeners. */
  async applyPngEdits(url, edits, { allowFallback, isCurrent, commit, original = this._pngSource?.original }) {
    if (this.kind !== "image" || this._pngSource?.url !== url || !this.gl) return false;
    const token = ++this._loadToken;
    const edited = await (edits.ops.length
      ? replayPngEdits(original, edits, this.gl, { strictLatest: !allowFallback })
      : null);
    let body;
    let usesEdited = false;
    try {
      if (token !== this._loadToken || !isCurrent()) return false;
      if (edited) {
        try {
          body = this._buildImageBody(edited, edited.width, edited.height, true);
          usesEdited = true;
        } catch {
          if (!allowFallback) return false;
        }
      } else if (edits.ops.length && !allowFallback) {
        return false;
      }
      if (!body) body = this._buildImageBody(original, original.naturalWidth, original.naturalHeight, true);
    } catch {
      return false;
    } finally {
      if (edited && !usesEdited) edited.width = 0;
    }
    const previous = this.texture;
    Object.assign(this, body);
    disposeTexture(previous);
    this._pngSource = { url, original };
    commit();
    this._setStatus(this._imageLoadedStatus(url));
    return true;
  }

  /** In: logical URL of the installed PNG, its normalised edits, { isCurrent, commit } from the scene.
   * Out: Promise<boolean>; false (unreadable file, superseded, other asset) keeps the current picture.
   * Why: B-063: after an in-place save the file changed under the decoded original; replay must
   *   start from the saved bytes. Like a load, unreplayable edits fall back to the file and stay saved. */
  async reloadPngSource(url, edits, { isCurrent, commit }) {
    if (this.kind !== "image" || this._pngSource?.url !== url) return false;
    const token = this._loadToken;
    let original;
    try {
      original = await loadImageElement(url, { fresh: true });
    } catch {
      return false;
    }
    if (token !== this._loadToken) return false;
    return this.applyPngEdits(url, edits, { allowFallback: true, isCurrent, commit, original });
  }

  /**
   * In:   url of a webm video.
   * Out:  Promise resolved once loaded as kind "video" (or superseded); status
   *       objects: loading/preparing/loaded (kind "video", loaded has url) or typed error.
   * Why:  the muted looping element plays in the background and the
   *       StageRenderer re-uploads its current frame as the texture each frame.
   * Side effects / errors: adds an off-screen <video> to the DOM; rejects on load errors.
   */
  async loadVideoAsset(url) {
    const token = ++this._loadToken;
    this._setStatus({ code: "loading", kind: "video" });
    try {
      const video = await loadVideoElement(url);
      if (token !== this._loadToken) return;
      if (!this.gl) throw new RuntimeLoadError({ errorCode: "spineContextMissing" });
      this._disposeModel();
      this.runtime = pickRuntime("4.1");
      this.runtimeName = "4.1.56";
      this.kind = "video";
      this.videoEl = video;
      this._setStatus({ code: "preparing", kind: "video" });
      this._initFromImageLike(video, video.videoWidth, video.videoHeight);
      video.play().catch(() => {});
      this._setStatus({ code: "loaded", kind: "video", url });
      this.onAnimationsChanged?.(this.animationNames, null);
      this.loadId++;
    } catch (err) {
      if (token === this._loadToken) {
        console.error("[SpineModel] video load failed:", err);
        this._setStatus(loadErrorStatus(err));
        this.animationNames = [];
        this.currentAnimation = null;
        this.playing = false;
        this.onAnimationsChanged?.(this.animationNames, null);
        this.loadId++;
        throw err;
      }
    }
  }

  /**
   * In:   url of an animated GIF.
   * Out:  Promise resolved once loaded as kind "gif" (or superseded); status
   *       objects: loading/preparing/loaded (kind "gif", url, frames = count) or typed error.
   * Why:  gifuct-js patches are painted onto an offscreen canvas the stage
   *       re-uploads like video. Patches composite by overlay, so GIFs relying
   *       on partial-frame disposal may keep stale pixels until the loop wraps.
   * Side effects / errors: replaces the current model; rejects on fetch/decode errors.
   */
  async loadGifAsset(url) {
    const token = ++this._loadToken;
    this._setStatus({ code: "loading", kind: "gif" });
    try {
      const res = await fetch(assetUrl(url));
      if (!res.ok) throw new RuntimeLoadError({ errorCode: "httpFetchFailed", path: url, httpStatus: res.status });
      const buffer = await res.arrayBuffer();
      if (token !== this._loadToken) return;

      const gif = parseGIF(buffer);
      const frames = decompressFrames(gif, true);
      if (!frames || !frames.length) throw new RuntimeLoadError({ errorCode: "gifNoFrames", url });
      if (!this.gl) throw new RuntimeLoadError({ errorCode: "spineContextMissing" });

      this._disposeModel();
      this.runtime = pickRuntime("4.1");
      this.runtimeName = "4.1.56";
      this.kind = "gif";

      const w = gif.lsd?.width ?? frames[0].dims?.width ?? 1;
      const h = gif.lsd?.height ?? frames[0].dims?.height ?? 1;
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(w));
      canvas.height = Math.max(1, Math.round(h));

      this.gifCanvas = canvas;
      this.gifFrames = frames;
      this.gifTime = 0;
      this.gifIndex = 0;
      this.gifTotal = frames.reduce((sum, f) => sum + ((f.delay || 100) / 1000), 0);

      this._setStatus({ code: "preparing", kind: "gif" });
      // Frame 0 must be on the canvas before the texture is created/uploaded.
      this._paintGifFrame(frames[0], true);
      this._initFromImageLike(canvas, canvas.width, canvas.height);
      this._uploadTexturePremultiplied(this.texture, canvas);

      // The GIF advances on wall clock via gifTick() (see StageRenderer); the
      // single-region skeleton has no animations, so mark it playing.
      this.playing = true;
      this.paused = false;
      this.gifLastTick = 0;

      this._setStatus({ code: "loaded", kind: "gif", url, frames: frames.length });
      this.onAnimationsChanged?.(this.animationNames, null);
      this.loadId++;
    } catch (err) {
      if (token === this._loadToken) {
        console.error("[SpineModel] GIF load failed:", err);
        this._setStatus(loadErrorStatus(err));
        this.animationNames = [];
        this.currentAnimation = null;
        this.playing = false;
        this.onAnimationsChanged?.(this.animationNames, null);
        this.loadId++;
        throw err;
      }
    }
  }

  /**
   * In:   url of a Live2D/Cubism .model3.json.
   * Out:  Promise resolved once loaded as kind "live2d" (or superseded); status
   *       objects: loading (live2d), then Live2DModel's own, loaded (live2d) or typed error.
   * Why:  the model renders into its own offscreen canvas, composited through
   *       the single-region texture path (like video/GIF) so layout, mirror,
   *       tint and hit-testing reuse the spine pipeline; kept hidden parts are
   *       re-applied to the new model.
   * Side effects / errors: rejects without the Cubism runtime (placeholder).
   */
  async loadLive2DAsset(url) {
    const token = ++this._loadToken;
    this._setStatus({ code: "loading", kind: "live2d" });
    try {
      this._disposeModel();
      this.runtime = pickRuntime("4.1");
      this.runtimeName = "4.1.56";
      this.kind = "live2d";
      const lm = new Live2DModel();
      lm.onStatus = (status) => this._setStatus(status);
      this.live2d = lm;
      await lm.load(url);
      if (token !== this._loadToken) return;
      if (!lm.canvas) throw new RuntimeLoadError({ errorCode: "live2dCanvasMissing" });
      // Build the single-region skeleton around the offscreen canvas: bounds,
      // layout, mirror, tint/opacity and hit-testing then come from the normal
      // image/video pipeline.
      this._initFromImageLike(lm.canvas, lm.canvas.width, lm.canvas.height);
      this.kind = "live2d";
      lm.setHiddenParts(this.hiddenParts);
      this.playing = true;
      this.paused = !!lm.paused;
      // The model's motion files become the sprite's animations (like Spine
      // skeleton animations), so the editor's Animation/Click selects and the
      // click/hold behaviour work identically for Live2D sprites.
      this.animationNames = lm.animNames.slice();
      this.currentAnimation = lm.currentAnimation;
      this._setStatus({ code: "loaded", kind: "live2d", url });
      this.onAnimationsChanged?.(this.animationNames, this.currentAnimation);
      this.loadId++;
    } catch (err) {
      if (token === this._loadToken) {
        console.error("[SpineModel] Live2D load failed:", err);
        this._setStatus(loadErrorStatus(err));
        this.animationNames = [];
        this.currentAnimation = null;
        this.playing = false;
        this.onAnimationsChanged?.(this.animationNames, null);
        this.loadId++;
        throw err;
      }
    }
  }

  /** Paint one decoded GIF frame (patch) onto the sprite canvas. gifuct-js
   *  2.x exposes each patch as a raw RGBA Uint8ClampedArray covering the
   *  frame's dims area — wrap it in an ImageData before putImageData. */
  _paintGifFrame(frame, clear) {
    if (!this.gifCanvas || !frame) return;
    const ctx = this.gifCanvas.getContext("2d");
    if (clear) ctx.clearRect(0, 0, this.gifCanvas.width, this.gifCanvas.height);
    const patch = frame.patch;
    if (!patch) return;
    const d = frame.dims || {};
    const w = d.width || this.gifCanvas.width;
    const h = d.height || this.gifCanvas.height;
    if (patch.length !== w * h * 4) return; // defensive: skip malformed frames
    const img = ctx.createImageData(w, h);
    img.data.set(patch);
    ctx.putImageData(img, d.left || 0, d.top || 0);
  }

  /** In: decoded original image and an optional canvas with replayed pixels.
   * Out: none; installs a still-image texture and skeleton at the chosen dimensions.
   * Why: a browser upload failure on edited pixels must not block the original load. */
  _initStillImage(original, edited) {
    if (edited) {
      try {
        this._initFromImageLike(edited, edited.width, edited.height);
        this._uploadTexturePremultiplied(this.texture, edited);
        return;
      } catch {
        const { runtime, runtimeName } = this;
        this._disposeModel();
        this.runtime = runtime;
        this.runtimeName = runtimeName;
        this.kind = "image";
        edited.width = 0;
      }
    }
    this._initFromImageLike(original, original.naturalWidth, original.naturalHeight);
    this._uploadTexturePremultiplied(this.texture, original);
  }

  /** In: image-like source and pixel dimensions.
   * Out: none; installs a single-region media body and resets playback.
   * Why: all media load paths use the same geometry, camera and state setup. */
  _initFromImageLike(source, w, h) {
    Object.assign(this, this._buildImageBody(source, w, h));
    this.animationNames = [];
    this.currentAnimation = null;
    this.playing = false;
    this.paused = false;
    this.camera = new this.runtime.OrthoCamera(1, 1);
  }

  /** In: image-like source, pixel dimensions, optional checked premultiplied upload.
   * Out: a single-region media body not yet installed on the model.
   * Why: live PNG edits must be able to fail texture allocation without disposing the old body. */
  _buildImageBody(source, w, h, checkedUpload = false) {
    const runtime = this.runtime;
    const gl = this.gl;
    if (checkedUpload) {
      const max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      if (gl.isContextLost() || !w || !h || w > max || h > max) throw new Error("image-texture-unavailable");
    }
    w = Math.max(1, Math.round(w));
    h = Math.max(1, Math.round(h));
    const atlasText = [
      "img.png",
      `size: ${w}, ${h}`,
      "format: RGBA8888",
      "filter: Linear, Linear",
      "repeat: none",
      "pma: true",
      // NOTE: no blank line here — the atlas parser treats a blank line as a
      // page separator, so the first region must follow the page header
      // directly (like a real Spine .atlas file).
      "img",
      "  rotate: false",
      "  xy: 0, 0",
      `  size: ${w}, ${h}`,
      `  orig: ${w}, ${h}`,
      "  offset: 0, 0",
      "  index: -1",
      "",
    ].join("\n");
    const atlas = new runtime.TextureAtlas(atlasText);
    const texture = new runtime.GLTexture(gl, source);
    try {
      atlas.pages[0].setTexture(texture);
      const loader = new runtime.AtlasAttachmentLoader(atlas);
      const data = new runtime.SkeletonJson(loader).readSkeletonData(
        JSON.stringify({
          skeleton: { hash: "", spine: "4.1.0", width: w, height: h },
          bones: [{ name: "root" }],
          slots: [{ name: "img", bone: "root", attachment: "img" }],
          // 4.1's SkeletonJson expects skins as an ARRAY of skin objects.
          skins: [
            { name: "default", attachments: { img: { img: { width: w, height: h, type: "region" } } } },
          ],
        })
      );
      const skeleton = new runtime.Skeleton(data);
      const stateData = new runtime.AnimationStateData(data);
      const state = new runtime.AnimationState(stateData);
      state.timeScale = this.speed;
      if (checkedUpload) {
        this._uploadTexturePremultiplied(texture, source);
        if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw new Error("image-texture-upload-failed");
      }
      return { atlas, texture, skeleton, stateData, state, ...this._setupGeometry(skeleton) };
    } catch (err) {
      disposeTexture(texture);
      throw err;
    }
  }

  /**
   * Re-upload an image/video texture with premultiplied alpha. The shared
   * canvas and the spine characters use a premultiplied-alpha pipeline, so
   * straight-alpha images/videos must be premultiplied at upload or their
   * translucent edges would composite incorrectly.
   */
  _uploadTexturePremultiplied(texture, source) {
    if (!texture || !this.gl) return;
    const gl = this.gl;
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    try {
      texture.update(false);
    } finally {
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }
  }

  /**
   * In:   parsed Spine atlas and its logical asset path.
   * Out:  Promise that resolves once textures are attached, or rejects on failure.
   * Why:  every atlas page needs a real texture before drawing its regions.
   */
  async _loadTextures(atlas, atlasUrl) {
    const baseDir = atlasUrl.slice(0, atlasUrl.lastIndexOf("/") + 1);
    await Promise.all(
      atlas.pages.map(
        (page) =>
          new Promise((resolve, reject) => {
            const image = new Image();
            image.onload = () => {
              try {
                const texture = new this.runtime.GLTexture(this.gl, image);
                // Wires the texture onto the page AND (for the 3.x runtimes)
                // every region, which the renderer reads from directly.
                attachPageTexture(page, texture, atlas);
                resolve();
              } catch (err) {
                reject(err);
              }
            };
            image.onerror = () =>
              reject(new RuntimeLoadError({ errorCode: "spineTextureLoadFailed", path: baseDir + page.name }));
            try { image.src = assetUrl(baseDir + page.name); } catch (err) { reject(err); }
          })
      )
    );
  }

  /** In: none. Out: refreshes setup-pose bounds (`setupBounds`) and bone locations.
   * Why: camera fit and bone overlays depend on the newly loaded skeleton; callers then
   *   re-apply the crop (`_applyCrop`), which limits `bounds` to it. */
  _computeBounds() {
    Object.assign(this, this._setupGeometry(this.skeleton));
  }

  /** In: skeleton. Out: its setup-pose bounds and bone locations.
   * Why: geometry must be available before a replacement body is installed. */
  _setupGeometry(s) {
    s.setToSetupPose();
    s.updateWorldTransform(this._physics("reset"));
    const offset = new this.runtime.Vector2();
    const size = new this.runtime.Vector2();
    s.getBounds(offset, size);
    // Setup-pose bone positions: speech bubbles that follow a bone move by
    // how far it is from here.
    return {
      setupBounds: { x: offset.x, y: offset.y, w: size.x, h: size.y },
      setupBones: new Map(s.bones.map((b) => [b.data.name, { x: b.worldX, y: b.worldY }])),
    };
  }

  /** Bone names of a Spine skeleton (none for media sprites). */
  get boneNames() {
    return this.kind === "spine" && this.skeleton ? this.skeleton.bones.map((b) => b.data.name) : [];
  }

  /**
   * In:   none.
   * Out:  part names: Spine slot names in setup order, Live2D part ids, or
   *       [] for media sprites and models that are not loaded.
   * Why:  parts are what the scene can hide or lock inside one sprite.
   */
  get partNames() {
    if (this.kind === "live2d") return this.live2d?.partIds ?? [];
    return this.kind === "spine" && this.skeleton ? this.skeleton.data.slots.map((s) => s.name) : [];
  }

  /**
   * In:   names (iterable of part-name strings; unknown names are kept).
   * Out:  none.
   * Why:  hides parts without touching the pose, so it works while paused and
   *       survives reloads (names are re-resolved on every load).
   * Side effects: updates the Live2D part opacities when kind is "live2d".
   */
  setHiddenParts(names) {
    this.hiddenParts = new Set(names);
    this._resolveHiddenSlots();
    if (this.kind === "live2d") this.live2d?.setHiddenParts(this.hiddenParts);
  }

  /** In: draft list of hidden part names. Out: true when installed on loaded Spine.
   * Why: preview replaces asset defaults without changing scene visibility or the file. */
  setSpineDraftParts(names) {
    if (this.kind !== "spine" || !this.skeleton || !Array.isArray(names)) return false;
    const requested = new Set(names);
    this._assetHiddenParts = new Set(this.partNames.filter((name) => requested.has(name)));
    this._hasSpineDraftParts = true;
    this._resolveHiddenSlots();
    return true;
  }

  /** In: names to show and hide from a validated action step. Out: none.
   * Why: actions only change asset visibility; they cannot reveal scene-hidden slots. */
  _applySpineActionParts(show, hide) {
    const names = this._assetHiddenParts;
    const slots = this.skeleton;
    for (const name of show) names.delete(name);
    for (const name of hide) if (slots.findSlot(name)) names.add(name);
    this._resolveHiddenSlots();
  }

  /**
   * In:   none (uses both visibility sources and the loaded skeleton).
   * Out:  none; refills _hiddenSlots and sizes the _hiddenStash scratch array.
   * Why:  draw() must not search slots by name or allocate every frame.
   */
  _resolveHiddenSlots() {
    const scene = this.hiddenParts;
    const asset = this._assetHiddenParts;
    this._hiddenSlots =
      this.kind === "spine" && this.skeleton && (scene.size || asset.size)
        ? this.skeleton.slots.filter(({ data }) => scene.has(data.name) || asset.has(data.name))
        : [];
    this._hiddenStash = new Array(this._hiddenSlots.length).fill(null);
  }

  /** In: a world-space point and canvas size in CSS px.
   * Out: stage point including mirror and rotation, or null before layout.
   * Why: bone-following overlays must see the same transform as the renderer. */
  worldToScreen(wx, wy, canvasW, canvasH) {
    const placed = this._placement;
    if (!placed) return null;
    const { baseX, baseY, width, height, zoom } = placed;
    const cw = canvasW || 1, ch = canvasH || 1;
    const u = 0.5 + (wx - baseX) / (zoom * width);
    const x = (this.mirror ? 1 - u : u) * cw;
    const y = (0.5 - (wy - baseY) / (zoom * height)) * ch;
    return this._turn ? rotateStagePoint(x, y, cw, ch, placed, this._turn, 1) : { x, y };
  }

  /** In: bone name and canvas width/height in CSS px.
   * Out: bone-local → stage affine transform, or null without a valid bone and layout.
   * Why: hitbox overlays must follow the same current pose and camera as the sprite. */
  boneStageTransform(name, canvasW, canvasH) {
    if (this.kind !== "spine" || typeof name !== "string" || !name) return null;
    if (!Number.isFinite(canvasW) || !Number.isFinite(canvasH) || canvasW <= 0 || canvasH <= 0) return null;
    const bone = this.skeleton?.findBone(name);
    return projectBoneToStage(bone, (x, y) => this.worldToScreen(x, y, canvasW, canvasH));
  }

  /** How far (CSS px) a bone has moved on screen from its setup pose. */
  boneScreenOffset(name, canvasW, canvasH) {
    if (this.kind !== "spine" || !name) return null;
    const bone = this.skeleton?.findBone?.(name);
    const setup = this.setupBones?.get(name);
    if (!bone || !setup) return null;
    const now = this.worldToScreen(bone.worldX, bone.worldY, canvasW, canvasH);
    const then = this.worldToScreen(setup.x, setup.y, canvasW, canvasH);
    return now && then ? { x: now.x - then.x, y: now.y - then.y } : null;
  }

  /** In: stage frame delta in seconds. Out: none; applies the current pose.
   * Why: advance the Spine action on the same clock as its animation (GIFs use
   * wall time, Live2D advances its own motion manager). */
  update(delta) {
    if (this.kind === "live2d") {
      this.live2d?.update(delta);
      return;
    }
    if (!this.state || !this.skeleton || ((this.paused || !this.playing) && !this._spineAction?.track)) return;
    this._applySpinePose(delta);
    this._spineAction?.update();
  }

  /** In: delta in seconds. Out: updates the loaded Spine pose.
   * Why: a cancelled or completed action must restore the pose even while paused. */
  _applySpinePose(delta) {
    this.state.update(delta);
    this.state.apply(this.skeleton);
    // 4.2 physics constraints advance on the skeleton's own clock; older
    // runtimes ignore both the clock and the extra argument.
    this.skeleton.update?.(delta);
    this.skeleton.updateWorldTransform(this._physics("update"));
  }

  /** Spine 4.2 Physics mode (`update`/`reset`), undefined on older runtimes. */
  _physics(mode) {
    return this.runtime?.Physics?.[mode];
  }

  /**
   * Advance the GIF clock using the real elapsed wall time between render
   * frames (the caller passes the rAF timestamp). GIF playback therefore
   * tracks real time even when the render loop is throttled (e.g. headless
   * Firefox), matching how video sprites behave.
   */
  gifTick(nowMs) {
    if (this.kind !== "gif" || !this.gifFrames || !this.gifCanvas) return;
    if (!this.gifLastTick) this.gifLastTick = nowMs;
    const dt = Math.max(0, (nowMs - this.gifLastTick) / 1000);
    this.gifLastTick = nowMs;
    if (dt > 0 && this.playing && !this.paused) {
      this.gifTime += dt * (Number.isFinite(this.speed) ? this.speed : 1);
      if (this.gifTotal > 0 && this.gifTime >= this.gifTotal) {
        if (this.loop) {
          this.gifTime %= this.gifTotal;
        } else {
          this.gifTime = this.gifTotal - 0.001; // hold the last frame
        }
      }
    } else if (this.paused) {
      this.gifLastTick = nowMs; // no catch-up jump when resumed
    }

    const t = Math.max(0, this.gifTime);
    const frames = this.gifFrames;
    let acc = 0;
    let idx = frames.length - 1;
    for (let i = 0; i < frames.length; i++) {
      const d = (frames[i].delay || 100) / 1000;
      if (acc + d > t || (i === frames.length - 1 && acc <= t)) {
        idx = i;
        break;
      }
      acc += d;
    }
    if (idx !== this.gifIndex) {
      this.gifIndex = idx;
      this._paintGifFrame(frames[idx], idx === 0);
    }
  }

  /**
   * In:   renderer (SceneRenderer of this model's runtime).
   * Out:  none; draws the current pose with this model's camera.
   * Why:  hidden slots get a null attachment only for the draw call and are
   *       restored after, so the pose, deform and animation are untouched
   *       (works while paused); no extra work when nothing is hidden.
   */
  draw(renderer) {
    if (!renderer || !this.skeleton || !this.camera) return;
    const hidden = this._hiddenSlots;
    const stash = this._hiddenStash;
    // Assign the `attachment` field directly (all runtimes 3.7–4.2 read it via
    // getAttachment): setAttachment() would also clear deform/sequence state.
    for (let i = 0; i < hidden.length; i++) {
      stash[i] = hidden[i].attachment;
      hidden[i].attachment = null;
    }
    try {
      renderer.camera = this.camera;
      renderer.begin();
      renderer.drawSkeleton(this.skeleton, this.premultipliedAlpha);
      renderer.end();
    } finally {
      for (let i = 0; i < hidden.length; i++) {
        hidden[i].attachment = stash[i];
        stash[i] = null;
      }
    }
  }

  /**
   * Fit the model body (~FIT_MARGIN of the fit frame) centred at
   * (portionCenterX, portionCenterY) in viewport CSS pixels. The camera
   * viewport is the full canvas, so content may extend beyond the fitted
   * frame and overlap neighbours (only the canvas edge clips).
   * @param {number} scale multiplier (>1 enlarges the sprite)
   */
  layout(viewportW, viewportH, portionW, portionH, portionCenterX, portionCenterY, scale = 1) {
    if (!this.camera || !this.skeleton) return;
    const { w, h } = this.bounds;
    if (w <= 0 || h <= 0 || viewportW <= 0 || viewportH <= 0) return;
    const frameW = FIT_MARGIN * portionW * scale, frameH = FIT_MARGIN * portionH * scale;
    this._placeCamera(viewportW, viewportH, portionCenterX, portionCenterY, frameW, frameH);
  }

  /**
   * Position the camera so the model's body fits an exact on-screen size
   * (widthPx × heightPx, in CSS pixels) centred at (centerX, centerY), scaled
   * by `scale` (default 1). Every sprite uses this once it has an explicit
   * layout (user-moved/resized, or the frozen default fit) — it never
   * re-flows or re-fits automatically.
   */
  layoutPinned(viewportW, viewportH, centerX, centerY, widthPx, heightPx, scale = 1) {
    if (!this.camera || !this.skeleton) return;
    const { w, h } = this.bounds;
    if (w <= 0 || h <= 0 || viewportW <= 0 || viewportH <= 0) return;
    this._placeCamera(viewportW, viewportH, centerX, centerY, Math.max(widthPx * scale, 1), Math.max(heightPx * scale, 1));
  }

  /**
   * In:   viewport size, on-screen centre (centerX, centerY) for the body
   *       centre, and the frame (frameW × frameH) the body must fit, all in CSS px.
   * Out:  none; saves the fitting frame, sets zoom (world units per stage px) so `bounds`
   *       fits the frame, and updates the camera.
   * Why:  layout and later mirror/rotation/crop changes (B-078) use the same centre and frame.
   */
  _placeCamera(viewportW, viewportH, centerX, centerY, frameW, frameH) {
    const placed = this._placement ??= {};
    const { w, h } = this.bounds;
    placed.width = viewportW;
    placed.height = viewportH;
    placed.x = centerX;
    placed.y = centerY;
    placed.frameW = frameW;
    placed.frameH = frameH;
    placed.zoom = Math.max(w / frameW, h / frameH);
    this._orient();
  }

  /** In: none. Out: none; sets the camera from the placement, mirror and turn, and the crop quad.
   * Why: every orientation change must also move the crop mask (B-078). */
  _orient() {
    orientCamera(this.camera, this.bounds, this._placement, this.mirror, this._turn);
    this._updateCropQuad();
  }

  /** In: truthy for a horizontal reflection in the asset's own frame.
   * Out: none; updates the camera when the model has been laid out.
   * Why: mirror changes must leave the on-screen centre and the rotation unchanged. */
  setMirror(mirror) {
    mirror = !!mirror;
    if (this.mirror === mirror) return;
    this.mirror = mirror;
    if (this._placement) this._orient();
  }

  /** In: none. Out: clockwise rotation in degrees, zero by default.
   * Why: scene serialization can read it without accessing camera internals. */
  get rotation() {
    return this._turn?.degrees ?? 0;
  }

  /** In: finite degrees, clockwise. Out: true if orientation changed.
   * Why: rotation is a model transform independent of its fit and animation. */
  setRotation(degrees) {
    if (!Number.isFinite(degrees)) return false;
    const turn = spriteTurn(degrees);
    if ((turn?.degrees ?? 0) === this.rotation) return false;
    this._turn = turn;
    if (this._placement) this._orient();
    return true;
  }

  /**
   * Apply a tint colour (hex), opacity (0..1), brightness (0..2) and
   * per-channel RGB multipliers (0..2) to the whole skeleton. The final
   * channel value is `tint channel × channel multiplier × brightness`,
   * clamped to 0..1 (matching the framebuffer clamp at draw time).
   */
  setColor(tintHex, opacity, brightness = 1, rMul = 1, gMul = 1, bMul = 1) {
    if (!this.skeleton) return;
    const c = this.skeleton.color;
    let r = 1;
    let g = 1;
    let b = 1;
    if (tintHex) {
      const n = parseInt(String(tintHex).slice(1), 16);
      if (!Number.isNaN(n)) {
        r = ((n >> 16) & 255) / 255;
        g = ((n >> 8) & 255) / 255;
        b = (n & 255) / 255;
      }
    }
    const bri = Number.isFinite(brightness) ? brightness : 1;
    const mul = (v) => (Number.isFinite(v) ? v : 1);
    const clamp = (v) => Math.min(1, Math.max(0, v));
    c.set(
      clamp(r * mul(rMul) * bri),
      clamp(g * mul(gMul) * bri),
      clamp(b * mul(bMul) * bri),
      opacity
    );
  }

  /* ------------------------------------------------------------------ *
   * Playback controls
   * ------------------------------------------------------------------ */

  /** In: action draft and optional media { voice(voice), bubble(bubble) } callbacks (see
   *   SpineAction; each returns a Promise settled when it ends, or null).
   * Out: Promise<boolean>: true when a finite set completes; false on rejection or cancellation
   *   (a looping set settles false when stopped or replaced, true when ended by `endAfterPass`).
   * Why: preview executes independently from configured playback and rejects overlapping Plays,
   *   except that a running looping set acts as an idle and gives way (owner, 2026-12-15). */
  playSpineAction(raw, media) {
    if (this.kind !== "spine" || !this.state || this._clickActive || this.spineActionActive) return Promise.resolve(false);
    const action = previewAction(raw, this.animationNames);
    if (!action) return Promise.resolve(false);
    this._spineAction?.finish(false);
    const run = this._spineAction = new SpineAction(this, action, media);
    run.advance();
    return run.promise;
  }

  /** In: none. Out: true while a finite action's steps are running (not its endIdle,
   *   and never for a looping set).
   * Why: a click during a running action is ignored, but a looping set is essentially an
   *   idle and does not block clicks (owner, 2026-12-15). */
  get spineActionActive() {
    return this._spineAction !== null && !this._spineAction.action.loop;
  }

  /** In: none. Out: the running SpineAction (finite or looping), or null.
   * Why: a press identifies the run it started, so its release can end that run's loop
   *   (B-087 Q18) and leave any later action alone. Runtime-internal. */
  get spineActionRun() {
    return this._spineAction;
  }

  /** In: none. Out: true if a running action was cancelled.
   * Why: a manual playback change must stop the preview before changing the main track. */
  stopSpineAction() {
    if (!this._spineAction) return false;
    this._spineAction.finish(false);
    return true;
  }

  /** In: animation name and optional loop flag. Out: true if selected.
   * Why: explicit selection replaces the current animation and any preview. */
  setAnimation(name, loop = this.loop) {
    if (this.kind === "live2d") {
      if (!this.live2d || !this.live2d.animNames.includes(name)) return false;
      this.currentAnimation = name;
      this.live2d.setMainAnimation(name); // async; load failures warn and no-op
      this.playing = true;
      this.paused = false;
      return true;
    }
    if (!this.state || !this.animationNames.includes(name)) return false;
    this.stopSpineAction();
    this.currentAnimation = name;
    this.loop = loop;
    this._clickActive = false;
    this.state.setAnimation(0, name, loop);
    this.playing = true;
    this.paused = false;
    return true;
  }

  /** In: none. Out: the new paused flag, or false without an animation state.
   * Why: pause is a main playback control, not a way to stall a temporary action. */
  togglePause() {
    if (this.kind === "live2d") {
      if (!this.live2d) return false;
      this.paused = !this.paused;
      this.live2d.paused = this.paused;
      return this.paused;
    }
    if (!this.state) return false;
    this.stopSpineAction();
    this.paused = !this.paused;
    if (!this.paused && this.currentAnimation) this.playing = true;
    return this.paused;
  }

  /** In: none. Out: true if the configured animation restarted.
   * Why: replay from its first frame instead of a temporary action pose. */
  restart() {
    if (this.kind === "live2d") {
      if (!this.live2d) return false;
      const ok = this.live2d.restartMain();
      if (ok) {
        this.playing = true;
        this.paused = false;
        this.live2d.paused = false;
      }
      return ok;
    }
    if (!this.state || !this.currentAnimation) return false;
    this.stopSpineAction();
    this._clickActive = false;
    this.state.setAnimation(0, this.currentAnimation, this.loop);
    this.playing = true;
    this.paused = false;
    return true;
  }

  /** In: loop flag. Out: none. Why: update normal playback, not an action step. */
  setLoop(loop) {
    this.stopSpineAction();
    this.loop = !!loop;
    const track = this.state?.tracks[0];
    if (track) track.loop = this.loop;
  }

  /** In: playback speed. Out: none. Why: update normal playback, not an action step. */
  setSpeed(speed) {
    this.stopSpineAction();
    this.speed = Number(speed);
    if (this.state) this.state.timeScale = this.speed;
  }

  /** In: held animation name. Out: true when accepted.
   * Why: legacy hold-to-play owns its track until release; it takes over any preview. */
  startClickAnimation(name) {
    if (this.kind === "live2d") {
      if (!this.live2d || !this.live2d.animNames.includes(name)) return false;
      this.live2d.startClickAnimation(name); // async; failures warn and no-op
      this.playing = true;
      this.paused = false;
      return true;
    }
    if (!this.state || !this.currentAnimation) return false;
    if (!this.animationNames.includes(name)) return false;
    this.stopSpineAction();
    if (name === this.currentAnimation) return true;
    this._clickActive = true;
    this.state.setAnimation(0, name, true);
    this.playing = true;
    this.paused = false;
    return true;
  }

  /** End the held click animation gracefully (finish the current instance). */
  stopClickAnimation() {
    if (this.kind === "live2d") {
      if (!this.live2d) return false;
      this.live2d.stopClickAnimation();
      return true;
    }
    if (!this.state || !this.currentAnimation) return false;
    if (!this._clickActive) return true;
    this._clickActive = false;
    const track = this.state.tracks[0];
    if (track) {
      track.loop = false;
      this.state.addAnimation(0, this.currentAnimation, this.loop, 0);
    }
    this.playing = true;
    this.paused = false;
    return true;
  }

  /* ------------------------------------------------------------------ *
   * Hit testing (screen coords in canvas CSS pixels)
   * ------------------------------------------------------------------ */

  /** In: canvas width and height in CSS px.
   * Out: fitted body rectangle before rotation, or null before layout.
   * Why: saved fit and perspective sizing use body dimensions, not the rotated AABB. */
  modelRect(canvasW, canvasH) {
    const placed = this._placement;
    if (!placed) return null;
    const { x, y, width, height, zoom } = placed;
    const { w, h } = this.bounds;
    const sx = (canvasW || 1) / width, sy = (canvasH || 1) / height;
    const hx = w / (2 * zoom), hy = h / (2 * zoom);
    return { left: (x - hx) * sx, right: (x + hx) * sx, top: (y - hy) * sy, bottom: (y + hy) * sy };
  }

  /** Tight hit test against the visible attachment geometry (current pose), inside the crop (B-078). */
  hitTest(x, y, canvasW, canvasH) {
    const w = this.screenToWorld(x, y, canvasW, canvasH);
    if (!w || !cropContains(this._crop, w.x, w.y)) return false;
    return this._pointInSkeleton(w.x, w.y);
  }

  /** In: stage point and canvas size in CSS px, an optional companion draft, and the trigger:
   *   "click" (default; `action`), "hold" (`holdAction`, B-087) or "any" (either).
   * Out: the first hitbox with steps for that trigger, on an active bone, containing the point; or null (also when hidden).
   * Why: B-061 click routing must find hitboxes outside the visible artwork. A hitbox whose action
   *   has no steps counts as absent, so the click falls through to the default (owner, 2026-12-15);
   *   the hold trigger resolves the same way on its own action. */
  companionHitboxAt(x, y, canvasW, canvasH, companion = this.effectiveCompanion, trigger = "click") {
    if (this.kind !== "spine" || !this.skeleton || this.hidden || !companion?.hitboxes.length) return null;
    const playable = companion.hitboxes.filter((hitbox) =>
      (trigger !== "hold" && hitbox.action?.steps.length) || (trigger !== "click" && hitbox.holdAction?.steps.length));
    if (!playable.length) return null;
    const point = this.screenToWorld(x, y, canvasW, canvasH);
    if (!point || !cropContains(this._crop, point.x, point.y)) return null; // B-078: outside the crop
    return hitboxAtPoint(playable, (name) => this.skeleton.findBone(name), point);
  }

  /** In: stage point and canvas size in CSS px, an optional companion draft (default:
   *   `effectiveCompanion`; `undefined` keeps the default), and the trigger "click" (default) or "hold".
   * Out: the matched hitbox's action for the trigger (hitboxes without such steps are skipped),
   *   else the artwork default for it (`defaultAction`; `defaultHoldAction` only with steps), or null.
   * Why: authored hitboxes can extend outside the visible attachment geometry; a press resolves
   *   its click and its hold action separately (B-087). */
  spineActionAtPoint(x, y, canvasW, canvasH, companion = this.effectiveCompanion, trigger = "click") {
    if (this.kind !== "spine" || !this.skeleton || this.hidden || !companion) return null;
    const hitbox = this.companionHitboxAt(x, y, canvasW, canvasH, companion, trigger);
    if (hitbox) return trigger === "hold" ? hitbox.holdAction : hitbox.action;
    const fallback = trigger === "hold"
      ? (companion.defaultHoldAction?.steps.length ? companion.defaultHoldAction : null)
      : companion.defaultAction;
    return fallback && this.hitTest(x, y, canvasW, canvasH) ? fallback : null;
  }

  /** In: slot name. Out: name of the bone that slot is attached to, or null
   * (not a loaded Spine model, or unknown slot).
   * Why: callers working with part names can place things on the part's bone. */
  slotBone(slotName) {
    if (this.kind !== "spine" || !this.skeleton) return null;
    return this.skeleton.findSlot(slotName)?.bone?.data?.name ?? null;
  }

  /**
   * In:   stage point and canvas size in CSS px.
   * Out:  names of visible slots whose outline contains the point, topmost
   *       (last drawn) first; [] if not a laid-out Spine model.
   * Why:  lets the asset configurer pick parts by clicking (B-047), using the
   *       same visibility and outline rules as hitTest.
   */
  slotsAtPoint(x, y, canvasW, canvasH) {
    if (this.kind !== "spine" || !this._outlinesVisible()) return [];
    const point = this.screenToWorld(x, y, canvasW, canvasH);
    if (!point || !cropContains(this._crop, point.x, point.y)) return [];
    const names = [];
    const order = this.skeleton.drawOrder;
    for (let i = order.length - 1; i >= 0; i--) {
      const vertexCount = this._slotOutline(order[i]);
      if (vertexCount && pointInPolygon(point.x, point.y, this._outline, vertexCount)) names.push(order[i].data.name);
    }
    return names;
  }

  /**
   * In:   stage-px rectangle edges (any order) and canvas size in CSS px.
   * Out:  names of visible slots whose outline overlaps the rectangle at all,
   *       topmost first; [] if not a laid-out Spine model.
   * Why:  box selection of parts (B-048); the rectangle is mapped into world
   *       space so rotation and mirror are honoured.
   */
  slotsInRect(left, top, right, bottom, canvasW, canvasH) {
    if (this.kind !== "spine" || !this._outlinesVisible()) return [];
    let rect = new Float32Array(8), rectCount = 4;
    const corners = [left, top, right, top, right, bottom, left, bottom];
    for (let i = 0; i < 8; i += 2) {
      const point = this.screenToWorld(corners[i], corners[i + 1], canvasW, canvasH);
      if (!point) return [];
      rect[i] = point.x;
      rect[i + 1] = point.y;
    }
    if (this._crop) {
      // B-078: only the part of the box inside the crop selects.
      ({ points: rect, count: rectCount } = clipToCrop(rect, 4, this._crop));
      if (rectCount < 3) return [];
    }
    const names = [];
    const order = this.skeleton.drawOrder;
    for (let i = order.length - 1; i >= 0; i--) {
      const vertexCount = this._slotOutline(order[i]);
      if (vertexCount && polygonsOverlap(this._outline, vertexCount, rect, rectCount)) names.push(order[i].data.name);
    }
    return names;
  }

  /**
   * In:   animation name.
   * Out:  { slots: { keyed, moved }, bones: { keyed, moved } } name lists in
   *       skeleton order, or null for an unknown animation or a non-Spine model.
   * Why:  finding parts by animation (B-049) needs what a clip keys and what it
   *       moves; timelines are read by fields so 3.7-4.2 runtimes all work.
   */
  animationParts(name) {
    if (this.kind !== "spine" || !this.skeleton || typeof name !== "string") return null;
    const animation = this.skeleton.data.findAnimation(name);
    return animation ? timelineParts(this.skeleton, animation, this.runtime) : null;
  }

  /** In: stage point and canvas size in CSS px.
   * Out: model world position, or null before layout.
   * Why: undo rotation then mirror before hit-testing the unmodified skeleton. */
  screenToWorld(x, y, canvasW, canvasH) {
    const placed = this._placement;
    if (!placed) return null;
    const { baseX, baseY, width, height, zoom } = placed;
    const cw = canvasW || 1, ch = canvasH || 1;
    if (this._turn) ({ x, y } = rotateStagePoint(x, y, cw, ch, placed, this._turn, -1));
    const u = x / cw;
    return {
      x: baseX + ((this.mirror ? 1 - u : u) - 0.5) * zoom * width,
      y: baseY + (0.5 - y / ch) * zoom * height,
    };
  }

  /**
   * In:   wx, wy world-space point.
   * Out:  true if it lies inside any visible attachment polygon.
   * Why:  tight hit test on the current pose; hidden parts are not visible,
   *       so they never catch clicks.
   */
  _pointInSkeleton(wx, wy) {
    if (!this._outlinesVisible()) return false;
    for (const slot of this.skeleton.slots) {
      const vertexCount = this._slotOutline(slot);
      if (vertexCount && pointInPolygon(wx, wy, this._outline, vertexCount)) return true;
    }
    return false;
  }

  /** In: none. Out: true when slot outlines can be computed and the skeleton is not fully transparent.
   * Why: the shared precondition of every outline query (hit test, parts at point / in rect). */
  _outlinesVisible() {
    const skeleton = this.skeleton;
    return !!skeleton && !!this.runtime && !(skeleton.color && skeleton.color.a <= 0);
  }

  /**
   * In:   slot of the loaded skeleton (caller checked _outlinesVisible).
   * Out:  vertex count of its visible outline written to this._outline (world
   *       space, flat [x, y, ...]), or 0 when it is not visible or not drawn artwork.
   * Why:  one visibility and outline rule for every point and part query; the
   *       scratch buffer is reused so per-click hit tests do not allocate.
   */
  _slotOutline(slot) {
    if (!slot.bone || slot.bone.active === false) return 0; // 3.7 bones have no `active` field
    const hidden = this._hiddenSlots;
    if (hidden.length && hidden.includes(slot)) return 0;
    const attachment = slot.getAttachment ? slot.getAttachment() : slot.attachment;
    if (!attachment) return 0;
    if (slot.color && slot.color.a <= 0) return 0;
    const runtime = this.runtime;
    if (runtime.RegionAttachment && attachment instanceof runtime.RegionAttachment) {
      // 4.1+ regions (they have a `sequence` field) take the slot; 3.7-4.0 take its bone.
      attachment.computeWorldVertices("sequence" in attachment ? slot : slot.bone, this._outlineScratch(8), 0, 2);
      return 4;
    }
    if (
      (runtime.MeshAttachment && attachment instanceof runtime.MeshAttachment) ||
      (runtime.SkinnedMeshAttachment && attachment instanceof runtime.SkinnedMeshAttachment)
    ) {
      // The hull (first hullLength floats, in outline order) is the outline; interior
      // vertices would zigzag the even-odd test. Meshes without a hull use every vertex.
      const hull = attachment.hullLength || 0;
      const count = hull >= 6 ? hull : attachment.worldVerticesLength || 0;
      if (count < 6) return 0;
      attachment.computeWorldVertices(slot, 0, count, this._outlineScratch(count), 0, 2);
      return count / 2;
    }
    return 0; // bounding box / path / point / clipping — not rendered
  }

  /** In: number of floats needed. Out: this._outline, grown when too small.
   * Why: keeps outline queries allocation-free after the largest mesh was seen once. */
  _outlineScratch(length) {
    if (!this._outline || this._outline.length < length) this._outline = new Float32Array(Math.max(length, 8));
    return this._outline;
  }

  /* ------------------------------------------------------------------ *
   * Teardown
   * ------------------------------------------------------------------ */

  /**
   * In:   none.
   * Out:  none; frees the loaded asset, its companion state and active playback.
   * Why:  `hidden` and `hiddenParts` belong to the scene, so only asset-specific
   *       visibility is discarded; scene names are re-resolved on reload.
   */
  _disposeModel() {
    this._spineAction?.finish(false, false);
    this._companion = null;
    this._assetHiddenParts.clear();
    this._hasSpineDraftParts = false;
    this._draftCrop = undefined;
    this._crop = null;
    this._cropBounds = null;
    this.cropQuad = null;
    this._pngSource = null;
    this._hiddenSlots = [];
    this._hiddenStash = [];
    if (this.videoEl) {
      try {
        this.videoEl.pause();
        this.videoEl.removeAttribute("src");
        this.videoEl.load();
        this.videoEl.remove();
      } catch (err) {
        console.warn("video dispose failed:", err);
      }
      this.videoEl = null;
    }
    this.gifCanvas = null;
    this.gifFrames = null;
    this.gifTime = 0;
    this.gifIndex = 0;
    this.gifTotal = 0;
    this.gifLastTick = 0;
    if (this.live2d) {
      try {
        this.live2d.dispose();
      } catch (err) {
        console.warn("live2d dispose failed:", err);
      }
      this.live2d = null;
    }
    this.texture = null;
    this.kind = "spine";
    if (this.atlas) {
      for (const page of this.atlas.pages) {
        disposeTexture(page.texture);
      }
      this.atlas = null;
    }
    this.skeleton = null;
    this.state = null;
    this.stateData = null;
    this.camera = null;
    this._placement = null;
    this.runtime = null;
    this.runtimeName = null;
    this.animationNames = [];
    this.currentAnimation = null;
    this.playing = false;
    this.paused = false;
    this._clickActive = false;
  }

  dispose() {
    this._loadToken++;
    this._disposeModel();
  }

  /**
   * In:   status ({ code, ...data }; codes in src/runtime/SUMMARY.md).
   * Out:  none; forwards it to `onStatus` when set.
   * Why:  the runtime reports load progress as data; the editor turns it
   *       into words (no user-facing text in the runtime).
   */
  _setStatus(status) {
    if (this.onStatus) this.onStatus(status);
  }
}

/* ------------------------------------------------------------------ *
 * SpinePlayer — self-contained player (own canvas), used for thumbnails
 * ------------------------------------------------------------------ */

export class SpinePlayer {
  constructor(canvas) {
    this.canvas = canvas;
    this.gl = null;
    this.renderer = null;
    this.model = new SpineModel();
    this._raf = 0;
    this._lastTime = 0;
    this._disposed = false;
    this.onAnimationsChanged = null;
    this.model.onAnimationsChanged = (names, sel) =>
      this.onAnimationsChanged && this.onAnimationsChanged(names, sel);
  }

  /**
   * In:   Spine variant entry ({ skel, atlas }).
   * Out:  Promise that resolves once the player starts drawing, or rejects on load failure.
   * Why:  thumbnails use their own renderer and can reuse it across assets;
   *       they never need the companion, so it is not fetched.
   */
  async load(entry) {
    this._initGL();
    this.model.gl = this.gl;
    await this.model.load({ skel: entry.skel, atlas: entry.atlas });
    this.resize();
    this._startLoop();
  }

  /**
   * In:   none; uses the thumbnail canvas.
   * Out:  none; initializes and clears WebGL once, or throws if unsupported.
   * Why:  subsequent thumbnails reuse this canvas's context.
   */
  _initGL() {
    if (this.gl) return;
    const gl =
      this.canvas.getContext("webgl", WEBGL_OPTS) ||
      this.canvas.getContext("experimental-webgl", WEBGL_OPTS);
    if (!gl) throw new RuntimeLoadError({ errorCode: "webglUnavailable" });
    this.gl = gl;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  _createRenderer() {
    if (!this.model.runtime) return;
    const ManagedWebGLRenderingContext = this.model.runtime.ManagedWebGLRenderingContext;
    const context = new ManagedWebGLRenderingContext(this.gl);
    this.renderer = new this.model.runtime.SceneRenderer(this.canvas, context);
  }

  resize() {
    if (!this.model.runtime) return;
    if (!this.renderer) this._createRenderer();
    if (!this.renderer) return;
    this.renderer.resize(this.model.runtime.ResizeMode.Expand);
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    this.model.layout(w, h, w, h, w / 2, h / 2); // single sprite fills the canvas
  }

  _startLoop() {
    if (this._raf || this._disposed) return;
    this._lastTime = performance.now();
    const tick = (now) => {
      if (!this._raf || this._disposed) return;
      const delta = Math.min((now - this._lastTime) / 1000, 0.1);
      this._lastTime = now;
      this.model.update(delta);
      this.renderFrame();
      this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  }

  /**
   * In:   none.
   * Out:  none; clears the canvas and draws the model's current pose once.
   * Why:  the loop's per-frame draw, also called directly by thumbnailers that
   *       need a frame on the canvas right now (no-op until a skeleton loads).
   */
  renderFrame() {
    if (!this.gl || !this.renderer || !this.model.skeleton) return;
    const gl = this.gl;
    gl.clear(gl.COLOR_BUFFER_BIT);
    this.model.draw(this.renderer);
  }

  // Delegate playback API to the model.
  get animationNames() {
    return this.model.animationNames;
  }
  get currentAnimation() {
    return this.model.currentAnimation;
  }
  get skeleton() {
    return this.model.skeleton;
  }
  get state() {
    return this.model.state;
  }
  get speed() {
    return this.model.speed;
  }
  get loop() {
    return this.model.loop;
  }
  get paused() {
    return this.model.paused;
  }
  get playing() {
    return this.model.playing;
  }
  get loadId() {
    return this.model.loadId;
  }
  setAnimation(name, loop) {
    return this.model.setAnimation(name, loop);
  }
  togglePause() {
    return this.model.togglePause();
  }
  restart() {
    return this.model.restart();
  }
  setLoop(loop) {
    this.model.setLoop(loop);
  }
  setSpeed(speed) {
    this.model.setSpeed(speed);
  }
  startClickAnimation(name) {
    return this.model.startClickAnimation(name);
  }
  stopClickAnimation() {
    return this.model.stopClickAnimation();
  }
  hitTest(x, y) {
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    return this.model.hitTest(x, y, w, h);
  }

  /**
   * In:   none.
   * Out:  none; stops the loop and frees the model, its textures and the renderer.
   * Why:  lets one player (and its canvas/GL context) be reused for the next
   *       load, e.g. a thumbnail queue; load() starts the loop again.
   */
  unload() {
    this._raf && cancelAnimationFrame(this._raf);
    this._raf = 0;
    this.model.dispose();
    if (this.renderer) {
      try {
        this.renderer.dispose();
      } catch (err) {
        console.warn("renderer dispose failed:", err);
      }
      this.renderer = null;
    }
  }

  /**
   * In:   none.
   * Out:  none; unloads and marks the player disposed (the loop never restarts).
   * Why:  final teardown, unlike unload() which allows another load().
   */
  dispose() {
    this._disposed = true;
    this.unload();
  }

  canvasPixels() {
    if (!this.gl) return null;
    const gl = this.gl;
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    if (!w || !h) return null;
    const buf = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    let drawn = 0;
    for (let i = 3; i < buf.length; i += 4) if (buf[i] > 0) drawn++;
    return { w, h, drawn, total: w * h };
  }
}

/* ------------------------------------------------------------------ *
 * StageRenderer — many models on one shared canvas
 * ------------------------------------------------------------------ */

export class StageRenderer {
  /** In: stage canvas and callback for switching its DOM backdrop.
   * Out: an empty stage renderer. Why: Normal uses only the original CSS and draw path. */
  constructor(canvas, onBackdropComposited) {
    this.canvas = canvas;
    this.gl = null;
    /** runtime -> { renderer, runtime } — one SceneRenderer per runtime. */
    this.renderers = new Map();
    /** SpineModels in stable insertion order. */
    this.models = [];
    /** SpineModels in z-order — later drawn on top ("last moved" wins). */
    this._drawOrder = [];
    this._compositeCandidates = new Set();
    this._backdrop = new StageBackdrop(onBackdropComposited);
    this._compositor = null;
    this._blendUnavailable = false;
    this._shadows = null; // ContactShadow, created by the first shadowed model
    this._shadowUnavailable = false;
    this._raf = 0;
    this._lastTime = 0;
    this._disposed = false;
  }

  /**
   * In:   none; uses the shared stage canvas.
   * Out:  none; initializes and clears WebGL once, or throws if unsupported.
   * Why:  all stage models draw into the same context.
   */
  _ensureGL() {
    if (this.gl) return;
    const gl =
      this.canvas.getContext("webgl", WEBGL_OPTS) ||
      this.canvas.getContext("experimental-webgl", WEBGL_OPTS);
    if (!gl) throw new RuntimeLoadError({ errorCode: "webglUnavailable" });
    this.gl = gl;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  _rendererFor(runtime) {
    let entry = this.renderers.get(runtime);
    if (!entry) {
      const ManagedWebGLRenderingContext = runtime.ManagedWebGLRenderingContext;
      const context = new ManagedWebGLRenderingContext(this.gl);
      const renderer = new runtime.SceneRenderer(this.canvas, context);
      // Size the renderer to the canvas immediately: a freshly created
      // SceneRenderer otherwise keeps the default 300×150 backing store until
      // the next resize(), which never arrives for a single-sprite scene.
      renderer.resize(runtime.ResizeMode.Expand);
      entry = { renderer, runtime };
      this.renderers.set(runtime, entry);
    }
    return entry.renderer;
  }

  /** In: a model about to be attached. Out: none; starts stage drawing.
   * Why: the stage owns the shared context and the set of requested blended models. */
  addModel(model) {
    this._ensureGL();
    model.gl = this.gl;
    this.models.push(model);
    this._drawOrder.push(model);
    if (model.blendMode !== "normal" || model.haze) this._compositeCandidates.add(model);
    this.resize();
    this._startLoop();
  }

  /** In: a stage model. Out: none; detaches and disposes it.
   * Why: the last sprite clears the stage and the last blended model restores CSS. */
  removeModel(model) {
    const i = this.models.indexOf(model);
    if (i >= 0) this.models.splice(i, 1);
    const di = this._drawOrder.indexOf(model);
    if (di >= 0) this._drawOrder.splice(di, 1);
    if (this._compositeCandidates.delete(model) && !this._compositeCandidates.size) this._releaseBlend();
    model.dispose();
    this.resize();
    if (!this.models.length) {
      // The render loop stops with the last model, so nothing else would
      // repaint the canvas: clear it now or the removed sprite stays on screen.
      this._stopLoop();
      this._clearCanvas();
    }
  }

  /** In: stage model and a validated blend mode. Out: none.
   * Why: track requests on edits, with no candidate scan in Normal-only scenes. */
  setModelBlendMode(model, mode) {
    model.blendMode = mode;
    this._trackComposite(model);
  }

  /** In: stage model and [r, g, b, amount] (0..1) or null. Out: none.
   * Why: depth haze (B-036) fades the whole sprite toward a colour in the compositor;
   *   it does not need the WebGL backdrop. */
  setModelHaze(model, haze) {
    model.haze = haze && haze[3] > 0 ? haze : null;
    this._trackComposite(model);
  }

  /** In: stage model. Out: none.
   * Why: only blended or hazed models go through the offscreen compositor. */
  _trackComposite(model) {
    if (model.blendMode !== "normal" || model.haze) this._compositeCandidates.add(model);
    else if (this._compositeCandidates.delete(model) && !this._compositeCandidates.size) this._releaseBlend();
  }

  /** In: optional colour, image URL, video element or adjusted-image painter. Out: none.
   * Why: a blend pass can use the same backdrop as CSS without reading back the DOM. */
  setBackdrop(color, imageUrl, video, painter = null) {
    this._backdrop.update(color, imageUrl, video, painter);
    this._compositor?.resetBackdrop();
  }

  /** In: none. Out: ready compositor, or null if no visible blended/hazed model can draw.
   * Why: lazily switch paths; only a non-Normal blend moves the backdrop into WebGL, and
   *   the CSS backdrop stays on allocation or source failure. */
  _prepareBlend() {
    let drawable = null, needsBackdrop = false;
    if (!this._blendUnavailable) {
      for (const model of this._compositeCandidates) {
        if (model.hidden || !model.skeleton || !model.camera || !model.runtime) continue;
        drawable ??= model;
        if (model.blendMode !== "normal") needsBackdrop = true;
      }
    }
    if (drawable) {
      // The first vendor renderer can resize the drawing buffer from its default 300×150.
      this._rendererFor(drawable.runtime);
      try {
        const blend = this._compositor ??= new BlendCompositor(this.gl);
        if (blend.prepare()) {
          if (needsBackdrop) this._backdrop.draw(blend, this.canvas.clientWidth || 1, this.canvas.clientHeight || 1);
          else this._backdrop.setComposited(false);
          return blend;
        }
      } catch (error) {
        this._blendUnavailable = true;
        this._releaseBlend();
        console.warn("[stage] blend compositor unavailable", error);
      }
    }
    this._backdrop.setComposited(false);
    return null;
  }

  /** In: a visible, laid-out model with `shadow` settings. Out: none.
   * Why: the shadow sits on the ground under the feet and must draw before the model.
   * Side effects / errors: creates the shadow pass once; on failure shadows are skipped. */
  _drawShadow(model) {
    const placed = model._placement;
    if (this._shadowUnavailable || !placed || !model.bounds.w) return;
    try {
      this._shadows ??= new ContactShadow(this.gl);
    } catch (error) {
      this._shadowUnavailable = true;
      console.warn("[stage] contact shadows unavailable", error);
      return;
    }
    const hx = model.bounds.w / (2 * placed.zoom), hy = model.bounds.h / (2 * placed.zoom);
    const e = shadowEllipse(placed, hx, hy, model._turn, model.mirror, model.shadow);
    this._shadows.draw(e, placed.width, placed.height, model.shadow);
  }

  /** In: none. Out: none; restores CSS and disposes blend targets.
   * Why: a return to Normal should not keep stage-sized textures around. */
  _releaseBlend() {
    this._backdrop.setComposited(false);
    this._compositor?.dispose();
    this._compositor = null;
  }

  _clearCanvas() {
    if (!this.gl) return;
    const gl = this.gl;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /**
   * Move a model to the top of its OWN layer (rendered last within the layer).
   * Layers stack by the order given to applyLayerOrder(); a sprite can never
   * pass over sprites in a higher layer.
   */
  bringToFront(model) {
    const i = this._drawOrder.indexOf(model);
    if (i < 0) return;
    const layer = model.layer;
    // Find the contiguous run of models in the same layer (the draw order is
    // kept grouped per layer by applyLayerOrder()).
    let runStart = i;
    let runEnd = i;
    while (runStart > 0 && this._drawOrder[runStart - 1].layer === layer) runStart--;
    while (runEnd < this._drawOrder.length - 1 && this._drawOrder[runEnd + 1].layer === layer) runEnd++;
    if (i === runEnd) return; // already top of its layer
    this._drawOrder.splice(i, 1);
    this._drawOrder.splice(runEnd, 0, model);
  }

  /**
   * Rebuild the draw order from a bottom→top list of layer ids, preserving the
   * relative (last-moved) order of the models within each layer.
   */
  applyLayerOrder(layerIds) {
    const ordered = [];
    for (const layerId of layerIds) {
      for (const m of this._drawOrder) {
        if (m.layer === layerId) ordered.push(m);
      }
    }
    // Any model whose layer is missing from the list goes on top (fallback).
    for (const m of this._drawOrder) {
      if (!ordered.includes(m)) ordered.push(m);
    }
    this._drawOrder = ordered;
  }

  /** Models in z-order, bottom to top (topmost last). */
  drawOrder() {
    return this._drawOrder.slice();
  }

  /**
   * Replace the z-order. `models` must be a permutation of the current models;
   * invalid input is ignored so a stale save can't corrupt the stage.
   */
  setDrawOrder(models) {
    if (!Array.isArray(models) || models.length !== this.models.length) return;
    const set = new Set(models);
    if (set.size !== this.models.length) return;
    for (const m of this.models) {
      if (!set.has(m)) return;
    }
    this._drawOrder = models.slice();
  }

  resize() {
    if (!this.gl) return;
    for (const { renderer, runtime } of this.renderers.values()) {
      renderer.resize(runtime.ResizeMode.Expand);
    }
    this._layoutAll();
  }

  /**
   * In: stage canvas and the models' layout configurations.
   * Out: no return value; positions model cameras and freezes the first fit.
   * Why: canvas resizes and other sprites must not alter a saved placement.
   * A sprite that has never been touched is given ONE
   * default centred fit when its bounds first become available, which is then
   * frozen into canvas fractions (x/y centre + fw/fh size) exactly like a
   * user-pinned sprite. From then on (siblings added/removed, window resized)
   * every sprite keeps its own layout and only scales proportionally with the
   * canvas. Users arrange sprites explicitly in edit mode.
   */
  _layoutAll() {
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    for (const m of this.models) {
      const cfg = m.layoutConfig || {};
      const x = cfg.x != null ? cfg.x : 0.5;
      const y = cfg.y != null ? cfg.y : 0.5;
      if (cfg.fw != null && cfg.fh != null) {
        // Pinned (user-moved/resized, or the frozen default below): fixed
        // fractions — the sprite never re-flows and never refits.
        m.layoutPinned(w, h, x * w, y * h, cfg.fw * w, cfg.fh * h, cfg.scale || 1);
        continue;
      }
      if (!m.skeleton || !m.camera) continue; // still loading — retried on the next resize
      // Never-touched sprite: fit it once to the canvas (the classic
      // single-sprite look), then freeze that fit into fractions.
      const scale = cfg.scale || 1;
      m.layout(w, h, w, h, x * w, y * h, scale);
      const r = m.modelRect(w, h);
      if (r) {
        cfg.x = (r.left + r.right) / (2 * w); // on-screen centre, mirrored or not
        cfg.y = (r.top + r.bottom) / (2 * h);
        cfg.fw = (r.right - r.left) / (w * scale);
        cfg.fh = (r.bottom - r.top) / (h * scale);
      }
    }
  }

  _startLoop() {
    if (this._raf || this._disposed) return;
    this._lastTime = performance.now();
    const tick = (now) => {
      if (!this._raf || this._disposed) return;
      const delta = Math.min((now - this._lastTime) / 1000, 0.1);
      this._lastTime = now;
      this._frame(now, delta);
      this._raf = requestAnimationFrame(tick);
    };
    this._raf = requestAnimationFrame(tick);
  }

  _stopLoop() {
    if (this._raf) {
      cancelAnimationFrame(this._raf);
      this._raf = 0;
    }
  }

  /**
   * In:   now (rAF timestamp, ms), delta (seconds since the last frame).
   * Out:  none; clears the canvas and advances + draws every model.
   * Why:  one shared loop for all sprites; hidden models still advance (so
   *       they are in sync when shown) but skip texture upload and drawing.
   * Performance-critical: runs every frame for every sprite; no allocations.
   */
  _frame(now, delta) {
    if (!this.gl) return;
    const gl = this.gl;
    // Cubism's mask rendering mutates gl.clearColor (white) without restoring
    // it — reassert transparent before each clear or the stage turns white.
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const compositor = this._compositeCandidates.size ? this._prepareBlend() : null;
    for (const model of this._drawOrder) {
      model.update(delta);
      // GIF sprites advance on wall clock (robust to rAF throttling).
      if (model.kind === "gif") model.gifTick(now || performance.now());
      // Live2D sprites render into their own offscreen Cubism canvas each
      // frame; the canvas is then re-uploaded as the sprite texture below.
      if (model.kind === "live2d") model.live2d?.render();
      if (model.hidden) continue;
      // Refresh animated media textures every frame before drawing: <video>
      // frames, the GIF canvas, and the Live2D offscreen canvas.
      const animatedSource =
        model.kind === "video"
          ? model.videoEl
          : model.kind === "gif"
            ? model.gifCanvas
            : model.kind === "live2d"
              ? model.live2d?.canvas ?? null
              : null;
      if (model.texture && animatedSource) {
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        try {
          model.texture.update(false);
        } finally {
          gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
        }
      }
      const renderer = model.runtime ? this._rendererFor(model.runtime) : null;
      if (!renderer) continue;
      if (model.shadow && model.skeleton) this._drawShadow(model);
      if (!compositor || (model.blendMode === "normal" && !model.haze)) this._drawModel(model, renderer);
      else if (model.skeleton && model.camera) {
        compositor.beginSprite();
        try { this._drawModel(model, renderer); }
        finally { compositor.endSprite(model.blendMode, model.haze); }
      }
    }
  }

  /**
   * In:   a visible model and its runtime's SceneRenderer.
   * Out:  none; draws the model into the bound framebuffer, inside its crop (B-078) if any.
   * Why:  the crop mask works for rotated and mirrored sprites; uncropped models cost one
   *       null check. If the mask pass cannot be created the model draws uncropped.
   * Performance-critical: called per model per frame; no allocations.
   */
  _drawModel(model, renderer) {
    const quad = model.cropQuad;
    if (!quad || this._cropUnavailable) {
      model.draw(renderer);
      return;
    }
    try {
      this._cropMask ??= new CropMask(this.gl);
    } catch (error) {
      this._cropUnavailable = true;
      console.warn("[stage] crop mask unavailable", error);
      model.draw(renderer);
      return;
    }
    this._cropMask.begin(quad);
    try { model.draw(renderer); }
    finally { this._cropMask.end(); }
  }

  /** Draw one frame synchronously (tests / screenshots). */
  renderOnce() {
    this._frame(0, 0);
  }

  /**
   * In:   x, y canvas-relative CSS pixels.
   * Out:  topmost visible model under the point, or null.
   * Why:  hidden models are not drawn, so clicks pass through them.
   */
  hitTest(x, y) {
    const w = this.canvas.clientWidth || 1;
    const h = this.canvas.clientHeight || 1;
    for (let i = this._drawOrder.length - 1; i >= 0; i--) {
      const model = this._drawOrder[i];
      if (!model.hidden && model.hitTest(x, y, w, h)) return model;
    }
    return null;
  }

  canvasPixels() {
    if (!this.gl) return null;
    const gl = this.gl;
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    if (!w || !h) return null;
    const buf = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    let drawn = 0;
    for (let i = 3; i < buf.length; i += 4) if (buf[i] > 0) drawn++;
    return { w, h, drawn, total: w * h };
  }

  /** Colour-weighted sum over the whole framebuffer — a cheap signature that
   *  changes whenever ANY pixel changes (used to detect animation). */
  pixelSignature() {
    if (!this.gl) return null;
    const gl = this.gl;
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    if (!w || !h) return null;
    const buf = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i += 4) {
      sum += buf[i] * 3 + buf[i + 1] * 5 + buf[i + 2] * 7;
    }
    return sum;
  }

  dispose() {
    this._disposed = true;
    this._stopLoop();
    this._releaseBlend();
    this._shadows?.dispose();
    this._shadows = null;
    this._cropMask?.dispose();
    this._cropMask = null;
    this._compositeCandidates.clear();
    for (const { renderer } of this.renderers.values()) {
      try {
        renderer.dispose();
      } catch (err) {
        console.warn("stage renderer dispose failed:", err);
      }
    }
    this.renderers.clear();
    for (const m of this.models) m.dispose();
    this.models = [];
    this._drawOrder = [];
  }
}
