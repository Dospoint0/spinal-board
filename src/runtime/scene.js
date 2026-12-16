import { assetUrl } from "./asset-source.js";
/**
 * scene.js — shared scene runtime for the Spine viewer.
 *
 * SceneController owns everything that is NOT user interface:
 *   - the shared StageRenderer (many SpineModels on one canvas)
 *   - the sprite records (character, variant, animation, click animation,
 *     speed, loop, pause, position, scale, opacity, tint, brightness/RGB,
 *     audio, lock/hidden flags of the sprite and its parts)
 *   - persistence of the current stage (localStorage "spineViewer.stage")
 *   - persistence of the background (localStorage "spineViewer.bg" + IndexedDB)
 *   - the audio catalog + per-sprite voice-line playback
 *   - the click/hold "on_click" behaviour (press → voice + bubble, then the
 *     companion action at the point, else the hold click animation)
 *
 * Both entry points use this class:
 *   - the editor (src/editor/main.js) drives the UI and subscribes to the events
 *     below to keep its controls in sync;
 *   - the wallpaper (src/wallpaper/wallpaper.js) uses it headless — no UI, only the
 *     render + click behaviour — and constructs it with { persist: false } so
 *     it never writes over the editor's saved scene.
 *
 * Events emitted (subscribe with `on`): status, animationsChanged,
 * settingsApplied, spriteAdded, spriteRemoved, activeChanged, audioReady,
 * editsReset, bgChanged, layersChanged, bubbleMoved, elementFlagsChanged,
 * bubbleElementsChanged.
 * `elementFlagsChanged` passes the sprite, or null when a group flag (layer,
 * category) or the view-only target changed (refresh every element).
 * `bubbleElementsChanged` (B-056) passes the sprite, or null when a sprite with a
 * bubble was removed: re-read `bubbleElements()` (content, look or bubble eye/lock).
 * `status` passes (sprite, { code, ...data }); error statuses carry an
 * `errorCode` with data, not an editor-formatted message.
 *
 * INDEX
 *   MAX_SPRITES, CLICK_DEFAULTS   sprite cap; per-variant click animation names
 *   defaultClickAnimation         variant-aware default click animation
 *   defaultVariant                default variant of a character
 *   partNameList, withPartName    internal: clean / edit saved part-name lists
 *   savedMirrorX                  internal: saved <-> live layout x of a mirrored sprite
 *   normaliseSpriteImageEdits     internal: keep nonempty, valid edits in a detached copy
 *   validateImageEditUpdate       internal: accept only a complete v1 update (or explicit reset)
 *   SceneController               the scene runtime (sections below)
 *     on / off / emit                         events
 *     setCharacters, getActiveSprite, getActivePlayer, findSpriteByModel,
 *       spriteAtPoint, spriteForPress         sprite access / click target (B-061)
 *     addSprite, removeSprite, activateSprite, loadSprite   manage sprites and relay load statuses
 *     getSpriteImageEdits, setSpriteImageEdits, _pngCharacter, _loadedPng,
 *       _pngInstalled                         still-PNG edits
 *     reloadFileImage        loaded sprites of a PNG re-read the just-saved file, keeping their edits (B-063)
 *     getSpriteSpineEdits, setSpriteSpineEdits, _applySpineEdits   per-sprite Spine edits (B-052)
 *     replaceFileCompanion   loaded sprites of a variant act on a just-saved file (B-063)
 *     loadSpriteAudio, playSpriteAudio, setAudioSnippet, _stopSpriteAudio,
 *       playAudioUrl, _playActionVoice, _voiceLine, _libraryClip, voiceClipNames,
 *       _playVoiceClip, _playSnippet          voice audio (defaults and action voices, B-069)
 *     pressSprite, _clickAction, releaseSprite   click/hold behaviour (voice + bubble, then companion action or hold animation)
 *     setSpineDraftParts, playSpineAction, _showActionBubble, stopSpineAction   Spine action runs
 *     showSpriteBubble, _nextBubbleIndex, editSpriteBubble, stopBubbleEdit, setSpriteBubble,
 *       spriteBones, bubbleKeys, bubbleBox, _bubbleLayer, _spriteRect,
 *       _bubbleSource, _bubblePlaceFrom       speech bubbles
 *     setSpriteBubbleLook, setBubbleHidden, setBubbleLocked, _setBubbleFlag, bubbleElements,
 *       bubbleAtPoint, setBubblePlace, pinBubbleElements, _bubbleMovable, _bubbleShowable,
 *       _syncBubbleVisibility, _redrawBubble, _refreshPinnedBubbles, _showPinned
 *                                             bubble elements (B-056: look, eye/lock, hit test, pinning)
 *     setSpriteRotation, setSpriteBlendMode, setSpriteGrade, setSpriteHaze,
 *       setSpriteHazeDepth, setSpriteShadow, resetEdits,
 *       applySpriteColor                      sprite appearance
 *     spriteParts, setSpriteLocked, setSpriteHidden, setPartLocked,
 *       setPartHidden, _updateFlags, _applySpriteFlags   lock / visibility flags
 *     isSpriteHidden, isSpriteLocked, setLayerHidden, setLayerLocked,
 *       setCategoryHidden, setCategoryLocked, viewOnly, setViewOnly,
 *       _groupFlagsChanged                    group flags and view-only (B-057/059/060)
 *     addLayer, renameLayer, removeLayer, reorderLayer, setSpriteLayer,
 *       _syncLayers                           layers
 *     serializeSprite, captureStage, applyZOrder, persistStage, restoreStage,
 *       resetStage                            stage persistence
 *     spriteDrawOrder, bringSpriteToFront,
 *       setSpriteDrawOrder                    z-order by sprite id
 *     applyBackground, _backdropSource, backdropColourAround, autoMatchSprite (B-037),
 *       _showCssBackdrop, setBackdropAdjust, backgroundState, _ensureBgVideo,
 *       _clearBgVideo, persistBg, restoreBg, openBgDb, saveBgImage,
 *       loadBgImageBlob, deleteBgImage, applyBgImage
 *                                             background
 *     applyState, _restoreGroups, restoreSprites, relayout   whole-scene state
 *     renderOnce, canvasPixels, pixelSignature   diagnostics (tests, screenshots)
 */
import { SpineModel, StageRenderer } from "./spine-player.js";
import { AudioCatalog } from "./audio.js";
import { classifyCharacter, loadSpriteMedia } from "./sprite-adapters.js";
import { isPngAsset } from "./png-replay.js";
import { normaliseEdits } from "../pixel-editing/edit-list.js";
import { normaliseBubble, withKeptBubbleFields, bubbleColour, bubbleOpacity, bubbleScale } from "./bubble-config.js";
import { BubbleLayer } from "./speech-bubble.js";
import { blendMode } from "./blend-compositor.js";
import { normaliseBackdropAdjust } from "./backdrop-adjust.js";
import { normaliseGrade, gradeFactors, normaliseHaze, normaliseDepth, hazeUniform, normaliseShadow } from "./scene-look.js";
import { BackdropPainter } from "./backdrop-painter.js";
import { sampleArea, backdropColourIn } from "./backdrop-sample.js";
import { matchLook } from "./colour-match.js";
import {
  normaliseLayers, serialiseLayers, normaliseCategoryFlags, serialiseCategoryFlags,
  normaliseViewOnly, effectiveHidden, effectiveLocked, SPRITE_CATEGORIES,
} from "./group-flags.js";
import { normaliseSpineEdits, serialiseSpineEdits } from "./sprite-spine-edits.js";
import { stepContent } from "./companion-format.js";

export const MAX_SPRITES = 30;

/** Per-variant default "click" (hold-to-play) animation. */
export const CLICK_DEFAULTS = {
  normal: ["action"],
  aim: ["aim_fire"],
  cover: ["cover_reload", "reload"],
};

/** Variant-aware default click animation, or "none" if none exists. */
export function defaultClickAnimation(variant, names) {
  const preferred = CLICK_DEFAULTS[variant] ?? CLICK_DEFAULTS.normal;
  return preferred.find((n) => names.includes(n)) ?? "none";
}

/** Default variant for a character: "normal" when present, else the first. */
export function defaultVariant(character) {
  if (!character || !character.variants) return "normal";
  if (character.variants.normal) return "normal";
  const keys = Object.keys(character.variants);
  return keys.length ? keys[0] : "normal";
}

/**
 * In:   value (saved part-name list; anything else is treated as empty).
 * Out:  new array of the unique non-empty strings, in saved order.
 * Why:  scene files may be hand-edited or old; bad entries must not break load.
 */
function partNameList(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((n) => typeof n === "string" && n))];
}

/**
 * In:   list (part names), name, on (bool).
 * Out:  new list with name added (on) or removed (off); order kept.
 * Why:  part flags are stored as plain arrays so they serialise as-is.
 */
function withPartName(list, name, on) {
  const rest = list.filter((n) => n !== name);
  return on ? [...rest, name] : rest;
}

/**
 * In:   x (layout x fraction or null), mirror (bool).
 * Out:  x converted between the saved form and the live form (null stays null).
 * Why:  B-025: live layoutConfig.x is the on-screen centre, but scene files keep
 *       the old form, in which a mirrored sprite stores the reflected fraction
 *       (1 - centre). Converting on load and save keeps every saved scene, and
 *       older builds reading new files, showing sprites where they were.
 *       The conversion is its own inverse, so both directions use it.
 */
function savedMirrorX(x, mirror) {
  return x != null && mirror ? 1 - x : x;
}

/** In: raw scene imageEdits for a PNG sprite.
 * Out: a fresh nonempty edit list, or undefined to omit the field.
 * Why: persisted edits belong to the sprite even when its pixels cannot be replayed. */
function normaliseSpriteImageEdits(raw) {
  if (raw == null) return undefined;
  const edits = normaliseEdits(raw);
  return edits.ops.length ? edits : undefined;
}

/** In: raw live edit-list update.
 * Out: a detached v1 list, or null if normalization drops any supplied operation.
 * Why: unlike forgiving scene import, a malformed live update must not replace good edits. */
function validateImageEditUpdate(raw) {
  if (Array.isArray(raw) || raw?.v !== 1 || !Array.isArray(raw.ops)) return null;
  const edits = normaliseEdits(raw);
  return edits.ops.length === raw.ops.length ? edits : null;
}

const STAGE_KEY = "spineViewer.stage";
const BG_KEY = "spineViewer.bg";
const BG_DB = "spine-viewer-bg";
const BG_DB_STORE = "images";
const BG_DB_KEY = "current";

// A sprite can swap characters in place; each list belongs to its own original source.
const imageEditsBySprite = new WeakMap();
// Per-sprite Spine edits (B-052), keyed like PNG edits: sprite -> Map(characterId -> companion).
const spineEditsBySprite = new WeakMap();

export class SceneController {
  /**
   * In:   canvas (shared stage canvas), stageEl (gets the background style),
   *       characters (library entries), options { persist?, audioNoDb?,
   *       bubbleFontBase?, bgDbKey?, applyHidden? }.
   * Out:  a controller with an empty stage.
   * Why:  one class serves the editor and wallpapers; persist:false keeps a
   *       wallpaper from overwriting the editor's scene, and applyHidden:true
   *       (editor only) makes hidden sprites/parts invisible and unclickable.
   */
  constructor(canvas, stageEl, characters, options = {}) {
    this.canvas = canvas;
    this.stage = stageEl;
    this.charactersById = new Map();
    this.audioNoDb = options.audioNoDb === true;
    this.setCharacters(characters);
    this.stageRenderer = new StageRenderer(canvas, (composited) => this._showCssBackdrop(composited));
    this.persist = options.persist !== false;
    /** Hide flags only take visual effect when true; otherwise they are just
     *  stored and serialised (wallpapers). */
    this.applyHidden = options.applyHidden === true;

    this.audioVolume = 1; // 0..1, global
    this.sprites = new Map(); // id -> sprite record
    this.activeSpriteId = null;
    this.spriteSeq = 0;
    this.holdingSprite = null; // sprite with an active click animation
    /** Speech bubbles shown on click (created on first use). Exported
     *  wallpapers load the bubble fonts from their own fonts/ folder. */
    this.bubbles = null;
    this.bubbleEditId = null; // sprite whose bubble is being positioned
    this.bubblesPinned = false; // B-056: every visible bubble element stays up (pinBubbleElements)
    this.bubbleFontBase = options.bubbleFontBase ?? "assets/fonts/";

    // Background state: "transparent" | "#hex" | "custom" | "image".
    this.bgMode = "transparent";
    this.bgColor = "#000000";
    this.bgImageUrl = null; // object URL of the applied image/video
    this.bgImageBlob = null; // the applied blob (kept for scene saves)
    this.bgIsVideo = false; // true when the applied blob is a video (webm)
    /** Image adjustments (backdrop-adjust.js), null = plain cover framing; images only. */
    this.bgAdjust = null;
    this._painter = null; // BackdropPainter while an adjusted image is shown
    this.bgVideoEl = null; // <video class="bg-video"> behind the canvas, if any
    /** IndexedDB key under which the current background blob is stored.
     *  Scenes set this to their own scene id (see applyState / main.js). */
    this.bgDbKey = options.bgDbKey || BG_DB_KEY;

    // Layers: bottom→top stack. Every sprite belongs to one layer; within a
    // layer sprites follow the last-moved-on-top rule (see StageRenderer).
    // Records are { id, name, hidden, locked } (group-flags.js).
    this.layers = normaliseLayers(null);
    /** Category group flags { media|models|overlays: { hidden, locked } } (group-flags.js). */
    this.categoryFlags = normaliseCategoryFlags(null);
    /** Editor-only "view only" target ({ layerId } | { category } | null); never saved. */
    this._viewOnly = null;

    /** Perspective guides + auto-size settings of the current scene (owned
     *  and normalised by the editor's src/editor/guide-tools/perspective/ and src/guides/guide-settings.js). */
    this.perspective = null;

    /** Called with captureStage() every time the stage is persisted (the
     *  editor wires this to keep its current scene record up to date). */
    this.onPersist = null;

    this._listeners = new Map();
  }

  /* ------------------------------------------------------------------ *
   * Event helpers
   * ------------------------------------------------------------------ */

  on(event, cb) {
    if (!this._listeners.has(event)) this._listeners.set(event, []);
    this._listeners.get(event).push(cb);
    return () => this.off(event, cb);
  }

  off(event, cb) {
    const cbs = this._listeners.get(event);
    if (!cbs) return;
    this._listeners.set(event, cbs.filter((fn) => fn !== cb));
  }

  emit(event, ...args) {
    const cbs = this._listeners.get(event);
    if (cbs) for (const cb of cbs.slice()) cb(...args);
  }

  /* ------------------------------------------------------------------ *
   * Sprite access
   * ------------------------------------------------------------------ */

  /** Replace the asset catalogue once sprites using the old one are removed. */
  setCharacters(characters) {
    this.charactersById.clear();
    for (const character of characters) this.charactersById.set(character.id, character);
    this.audioCatalog = new AudioCatalog(this.charactersById, { noIdb: this.audioNoDb });
  }

  getActiveSprite() {
    return this.sprites.get(this.activeSpriteId) ?? null;
  }

  getActivePlayer() {
    return this.getActiveSprite()?.model ?? null;
  }

  /**
   * In:   model (a SpineModel, e.g. from sprite.model or getActivePlayer()).
   * Out:  the sprite record that owns it, or null.
   * Why:  public lookup for callers that hold a model rather than a sprite id.
   */
  findSpriteByModel(model) {
    for (const s of this.sprites.values()) {
      if (s.model === model) return s;
    }
    return null;
  }

  /** In: canvas-relative CSS-pixel point. Out: topmost sprite there, or null.
   * Why: shared click/selection lookup for the editor and wallpapers. */
  spriteAtPoint(x, y) {
    const model = this.stageRenderer.hitTest(x, y);
    return model ? this.findSpriteByModel(model) : null;
  }

  /**
   * In:   canvas-relative CSS-pixel point.
   * Out:  the topmost sprite with an effective-companion hitbox (active bone) at the
   *       point, else spriteAtPoint(x, y); hidden sprites are skipped like spriteAtPoint.
   * Why:  B-061: hitboxes may reach outside the artwork; Preview and wallpaper clicks
   *       use this, editor selection keeps spriteAtPoint. Clicks only (not per frame).
   */
  spriteForPress(x, y) {
    const w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1;
    const order = this.stageRenderer.drawOrder();
    for (let i = order.length - 1; i >= 0; i--) {
      if (order[i].companionHitboxAt(x, y, w, h)) return this.findSpriteByModel(order[i]);
    }
    return this.spriteAtPoint(x, y);
  }

  /* ------------------------------------------------------------------ *
   * Sprites: add / remove / activate
   * ------------------------------------------------------------------ */

  /**
   * In:   characterId (library entry id), opts { settings?, activate? };
   *       settings is a serialised sprite (see serializeSprite) to restore.
   * Out:  the new sprite record, or null (unknown id or MAX_SPRITES reached).
   * Why:  single entry point for adding and restoring sprites, so every saved
   *       field (including PNG edits) is read in one place; a mirrored
   *       sprite's saved x is converted to the on-screen centre here.
   * Side effects: starts loading the model and audio; emits spriteAdded; persists.
   */
  addSprite(characterId, opts = {}) {
    if (this.sprites.size >= MAX_SPRITES) return null;
    const character = this.charactersById.get(characterId);
    if (!character) return null;

    const settings = opts.settings || null;
    // Media custom assets (image/gif/video) keep their own kind; everything
    // else (including custom .skel) is a spine character. See sprite-adapters.
    const kind = classifyCharacter(character);
    const imageEdits = kind === "image" && isPngAsset(character.url)
      ? normaliseSpriteImageEdits(settings?.imageEdits)
      : undefined;
    const id = `sprite-${++this.spriteSeq}`;
    const model = new SpineModel();
    const sprite = {
      id,
      model,
      characterId,
      kind,
      variant:
        kind === "spine"
          ? settings && character.variants[settings.variant]
            ? settings.variant
            : defaultVariant(character)
          : "main",
      // Spine + Live2D sprites support a click/hold reaction animation; media
      // sprites (image/gif/video) have none.
      clickAnimation:
        (kind === "spine" || kind === "live2d") && settings
          ? (settings.clickAnimation ?? null)
          : null,
      opacity: settings && typeof settings.opacity === "number" ? settings.opacity : 1,
      tint: settings ? settings.tint ?? "#ffffff" : "#ffffff",
      /** Colour balance: overall brightness (0..2) and per-channel RGB
       *  multipliers (0..2). Multiplied onto the tint on the model. */
      brightness: settings && typeof settings.brightness === "number" ? settings.brightness : 1,
      rgb: {
        r: settings && settings.rgb && typeof settings.rgb.r === "number" ? settings.rgb.r : 1,
        g: settings && settings.rgb && typeof settings.rgb.g === "number" ? settings.rgb.g : 1,
        b: settings && settings.rgb && typeof settings.rgb.b === "number" ? settings.rgb.b : 1,
      },
      /** Scene look: light / colour grade (scene-look.js), null = off. */
      grade: normaliseGrade(settings?.grade),
      /** Scene look: depth haze and its 0..1 perspective depth (null = no perspective). */
      haze: normaliseHaze(settings?.haze),
      hazeDepth: normaliseDepth(settings?.hazeDepth),
      /** Scene look: contact shadow under the feet (null = off). */
      shadow: normaliseShadow(settings?.shadow),
      audioEntry: null,
      audioCategories: new Set(),
      savedAudioCategories:
        settings && Array.isArray(settings.audioCategories) ? settings.audioCategories : null,
      /** Audio snippet { file?, name, start, end } — play only this segment
       *  (seconds) of one of the sprite's audio files on press; null = play
       *  the element's audio normally. `file` is the relative path for
       *  manifest-backed files (stable across reloads); `name` identifies the
       *  audio line when blob-backed (IndexedDB uploads) URLs are rebuilt. */
      audioSnippet:
        settings && settings.audioSnippet && typeof settings.audioSnippet === "object"
          ? {
              file: settings.audioSnippet.file ?? null,
              name: settings.audioSnippet.name ?? null,
              start: Number(settings.audioSnippet.start) || 0,
              end: settings.audioSnippet.end != null ? Number(settings.audioSnippet.end) : null,
            }
          : null,
      muted: settings ? !!settings.muted : false,
      /** Speech bubble shown on click (see bubble-config.js) and the index
       *  of the line shown last. */
      bubble: normaliseBubble(settings?.bubble),
      bubbleIndex: -1,
      /** Index of the voice line an action's `{ line: "next" }` voice played last. */
      voiceIndex: -1,
      /** Settles the running action voice's wait (see _playVoiceClip); null otherwise. */
      audioDone: null,
      /** Perspective auto-sizing: character scale (0.1–2, 1 = standing at
       *  full height) and an optional real-height override in cm for this
       *  sprite (null = the character's / scene default height). */
      charScale: settings && typeof settings.charScale === "number" ? settings.charScale : 1,
      heightCm: settings && Number(settings.heightCm) > 0 ? Number(settings.heightCm) : null,
      perspInvalid: false,
      groundAnchor: Number.isFinite(settings?.groundAnchor?.u) && Number.isFinite(settings?.groundAnchor?.v)
        ? { u: settings.groundAnchor.u, v: settings.groundAnchor.v, key: settings.groundAnchor.key ?? null }
        : null,
      audio: null, // currently playing Audio, if any
      layer: settings && this.layers.some((l) => l.id === settings.layer)
        ? settings.layer
        : (this.layers[0]?.id ?? "layer-1"),
      /** Lock/visibility flags (enforced by the editor; hidden ones are drawn
       *  only when applyHidden is false). Part lists hold part names (see
       *  spriteParts); names the model does not have are kept. */
      locked: !!settings?.locked,
      hidden: !!settings?.hidden,
      hiddenParts: partNameList(settings?.hiddenParts),
      lockedParts: partNameList(settings?.lockedParts),
      /** Last load status object ({ code, ...data }, see SUMMARY.md), or
       *  null before the first one; the editor turns it into words. */
      status: null,
      settings,
    };
    if (imageEdits) imageEditsBySprite.set(sprite, new Map([[characterId, imageEdits]]));
    const spineEdits = kind === "spine" ? normaliseSpineEdits(settings?.spineEdits) : null;
    if (spineEdits) spineEditsBySprite.set(sprite, new Map([[characterId, spineEdits]]));
    // Edit layout (position is a fraction of the canvas). Every sprite ends
    // up with an explicit x/y/fw/fh (the stage freezes a default centred fit
    // into fractions the first time it is laid out); sprites never auto
    // re-flow into an equal-width row.
    model.layoutConfig = {
      x: settings && settings.x != null ? savedMirrorX(settings.x, !!settings.mirror) : null,
      y: settings && settings.y != null ? settings.y : null,
      scale: settings && typeof settings.scale === "number" ? settings.scale : 1,
      fw: settings && typeof settings.fw === "number" ? settings.fw : null,
      fh: settings && typeof settings.fh === "number" ? settings.fh : null,
    };
    model.mirror = settings ? !!settings.mirror : false;
    model.setRotation(settings?.rotation);
    model.blendMode = blendMode(settings?.blendMode) ?? "normal";
    model.haze = hazeUniform(sprite.haze, sprite.hazeDepth); // read by addModel below
    model.shadow = sprite.shadow;
    model.layer = sprite.layer;
    this._applySpriteFlags(sprite); // before load: the model re-applies parts on every load
    this.sprites.set(id, sprite);
    this.stageRenderer.addModel(model);
    // Keep the draw order grouped by layer (a sprite in a lower layer must
    // never draw above a sprite in a higher layer).
    this.stageRenderer.applyLayerOrder(this.layers.map((l) => l.id));

    /**
     * In:   model load status ({ code, ...data }; errors include errorCode).
     * Out:  none; stores and emits the same status object unchanged.
     * Why:  live subscribers and later reads of sprite.status need identical data.
     */
    model.onStatus = (status) => {
      sprite.status = status;
      this.emit("status", sprite, status);
    };
    model.onAnimationsChanged = (names, selected) => {
      this.emit("animationsChanged", sprite, names, selected);
      // Apply saved playback settings once, after the first load. Live2D
      // sprites share the animation/click/pause handling (their motion files
      // are exposed as animations); speed/loop are Spine-only.
      if (sprite.settings) {
        const st = sprite.settings;
        sprite.settings = null;
        if (kind === "spine" || kind === "live2d") {
          if (st.animation && names.includes(st.animation)) {
            model.setAnimation(st.animation, st.loop !== false);
          }
          if (kind === "spine") {
            if (typeof st.speed === "number") model.setSpeed(st.speed);
            model.setLoop(st.loop !== false);
          }
          if (
            st.clickAnimation != null &&
            (st.clickAnimation === "none" || names.includes(st.clickAnimation))
          ) {
            sprite.clickAnimation = st.clickAnimation;
          }
          if (st.paused) model.togglePause();
        }
        this.applySpriteColor(sprite);
        this.emit("settingsApplied", sprite);
      }
      this.stageRenderer.resize(); // bounds are ready — position the sprite
      if (this.bubblesPinned) this._refreshPinnedBubbles(); // a pinned bubble needs the sprite box
    };

    this.emit("spriteAdded", sprite);
    if (sprite.bubble) this.emit("bubbleElementsChanged", sprite);
    if (opts.activate !== false) this.activateSprite(id);
    this.loadSprite(sprite);
    if (kind === "spine") this.loadSpriteAudio(sprite);
    this.persistStage();
    return sprite;
  }

  removeSprite(id) {
    const sprite = this.sprites.get(id);
    if (!sprite) return;
    this._stopSpriteAudio(sprite);
    if (this.holdingSprite === sprite) this.holdingSprite = null;
    // Revoke object URLs of IndexedDB audio uploads.
    for (const line of sprite.audioEntry?.custom || []) {
      if (line.idb && line.url) {
        try {
          URL.revokeObjectURL(line.url);
        } catch {}
      }
    }
    if (this.bubbleEditId === id) this.bubbleEditId = null;
    this.bubbles?.hide(id, { immediate: true });
    this.stageRenderer.removeModel(sprite.model);
    this.stageRenderer.applyLayerOrder(this.layers.map((l) => l.id));
    this.sprites.delete(id);
    if (this.activeSpriteId === id) this.activeSpriteId = null;
    this.emit("spriteRemoved", sprite);
    if (sprite.bubble) this.emit("bubbleElementsChanged", null);
    if (this.activeSpriteId) {
      // Another sprite is still active — nothing to resync (already current).
      this.activateSprite(this.activeSpriteId);
    } else {
      const first = this.sprites.keys().next().value;
      if (first) this.activateSprite(first);
      else this.emit("activeChanged", null);
    }
    this.persistStage();
  }

  activateSprite(id) {
    if (!this.sprites.has(id)) return;
    if (this.activeSpriteId === id) return; // already active — nothing to resync
    this.activeSpriteId = id;
    this.emit("activeChanged", this.getActiveSprite());
  }

  /**
   * In:   sprite record (model already created by addSprite).
   * Out:  Promise resolved when loading ends; never rejects.
   * Why:  media and PNG replay go through the adapter, Spine through the variant
   *       entry; a missing variant reports status { code: "variantMissing" }.
   *       Also refreshes `sprite.kind` (a Character swap may change it, and with
   *       it the group-flag category) and installs the character's spineEdits.
   * Side effects: emits progress/errors and "animationsChanged" via the model callbacks.
   */
  async loadSprite(sprite) {
    sprite.model.stopSpineAction();
    // Media custom assets load through their kind's adapter; spine sprites
    // load a skeleton via the character's variant entry.
    const character = this.charactersById.get(sprite.characterId);
    const kind = classifyCharacter(character);
    if (sprite.kind !== kind) {
      // A Character swap may change the kind (and so the category of group flags).
      sprite.kind = kind;
      this._applySpriteFlags(sprite);
    }
    this._applySpineEdits(sprite);
    if (kind !== "spine") {
      if (!character?.url) return;
      const imageEdits = imageEditsBySprite.get(sprite)?.get(sprite.characterId);
      try {
        await loadSpriteMedia(sprite.model, kind, character.url, imageEdits);
        this.stageRenderer.resize();
      } catch {
        // player.load already surfaced the error via onStatus.
      }
      return;
    }
    const entry = character?.variants?.[sprite.variant];
    if (!entry) {
      sprite.model.onStatus({ code: "variantMissing", variant: sprite.variant, characterId: sprite.characterId });
      sprite.model.onAnimationsChanged([], null);
      return;
    }
    try {
      await sprite.model.load(entry);
      this.stageRenderer.resize();
    } catch {
      // player.load already surfaced the error via onStatus.
    }
  }

  /** In: sprite record, possibly absent.
   * Out: its current still-PNG library character, or null.
   * Why: the sprite record is reused on swaps; trust the logical asset instead of the old model. */
  _pngCharacter(sprite) {
    const character = sprite && this.charactersById.get(sprite.characterId);
    return classifyCharacter(character) === "image" && isPngAsset(character.url) ? character : null;
  }

  /** In: scene sprite id.
   * Out: a detached normalised v1 list (possibly empty) for the current PNG, else null.
   * Why: authoring appends to the saved source-specific history without mutating it. */
  getSpriteImageEdits(id) {
    const sprite = this.sprites.get(id);
    if (!this._pngCharacter(sprite)) return null;
    return normaliseEdits(imageEditsBySprite.get(sprite)?.get(sprite.characterId));
  }

  /** In: scene sprite id.
   * Out: the sprite's frozen companion v2 edit for its current character, or null (none / not Spine).
   * Why: B-052: configurer edits are stored per sprite and replace the file companion. */
  getSpriteSpineEdits(id) {
    const sprite = this.sprites.get(id);
    if (!sprite || classifyCharacter(this.charactersById.get(sprite.characterId)) !== "spine") return null;
    return spineEditsBySprite.get(sprite)?.get(sprite.characterId) ?? null;
  }

  /**
   * In:   sprite id, companion v2 object (decodeCompanion / encodeCompanionBytes shape) or null to clear.
   * Out:  true when accepted (also when unchanged); false for unknown / non-Spine sprites or an invalid companion.
   * Why:  B-052: the edit replaces the file companion for this sprite only (slot defaults,
   *       hitboxes, actions) in the editor and in wallpapers; saving to the file is separate.
   * Side effects: on change, installs it on the model, emits settingsApplied and persists.
   */
  setSpriteSpineEdits(id, companion) {
    const sprite = this.sprites.get(id);
    if (!sprite || classifyCharacter(this.charactersById.get(sprite.characterId)) !== "spine") return false;
    const next = companion === null ? null : normaliseSpineEdits(companion);
    if (companion !== null && !next) return false;
    const current = this.getSpriteSpineEdits(id);
    if (JSON.stringify(current) === JSON.stringify(next)) return true;
    let byCharacter = spineEditsBySprite.get(sprite);
    if (!byCharacter) spineEditsBySprite.set(sprite, byCharacter = new Map());
    if (next) byCharacter.set(sprite.characterId, next);
    else byCharacter.delete(sprite.characterId);
    this._applySpineEdits(sprite);
    this.emit("settingsApplied", sprite);
    this.persistStage();
    return true;
  }

  /** In: sprite record. Out: none; installs its current character's edit (or none) on the model.
   * Why: the model keeps the override across reloads and variant swaps; Character swaps change it. */
  _applySpineEdits(sprite) {
    sprite.model.setCompanionOverride(this.getSpriteSpineEdits(sprite.id));
  }

  /**
   * In:   character id, variant id, companion v2 object now in that variant's file, or null (no file).
   * Out:  number of loaded sprites updated; 0 for an invalid companion.
   * Why:  B-063: after an in-place save every sprite of that asset variant must act on
   *       the new file at once, not on the companion fetched before the save.
   * Side effects: emits settingsApplied per updated sprite; nothing is persisted (files own it).
   */
  replaceFileCompanion(characterId, variantId, companion) {
    const next = companion === null ? null : normaliseSpineEdits(companion);
    if ((companion !== null && !next) || classifyCharacter(this.charactersById.get(characterId)) !== "spine") return 0;
    let count = 0;
    for (const sprite of this.sprites.values()) {
      if (sprite.characterId !== characterId || sprite.variant !== variantId) continue;
      sprite.model.replaceFileCompanion(next);
      this.emit("settingsApplied", sprite);
      count++;
    }
    return count;
  }


  /** In: sprite id, v1 edit list, optional { allowFallback } only for restoring imported edits.
   * Out: Promise<boolean>; true commits pixels and history; false changes neither.
   * Why: authoring must replay from the original rather than accumulate pixel changes.
   * Side effects: relayouts and emits loaded on success; the caller handles persistence. */
  async setSpriteImageEdits(id, raw, { allowFallback = false } = {}) {
    const sprite = this.sprites.get(id);
    const loaded = this._loadedPng(sprite);
    if (!loaded) return false;
    const { characterId, model } = sprite;
    const edits = validateImageEditUpdate(raw);
    if (!edits) return false;
    return model.applyPngEdits(loaded.url, edits, {
      allowFallback: allowFallback === true,
      isCurrent: loaded.isCurrent,
      commit: () => {
        let editsByCharacter = imageEditsBySprite.get(sprite);
        if (!editsByCharacter) imageEditsBySprite.set(sprite, editsByCharacter = new Map());
        if (edits.ops.length) editsByCharacter.set(characterId, edits);
        else editsByCharacter.delete(characterId);
        this._pngInstalled(sprite);
      },
    });
  }

  /**
   * In:   library character id of a still PNG.
   * Out:  Promise of the number of loaded sprites now drawn from the file's current bytes.
   * Why:  B-063: after an in-place save (or its undo) the decoded original is stale; each sprite
   *       of that file replays its own remaining edit list on the saved file (siblings keep theirs).
   * Side effects: relayouts and emits loaded per updated sprite; no persist (edit lists are unchanged).
   */
  async reloadFileImage(characterId) {
    const jobs = [];
    for (const sprite of this.sprites.values()) {
      if (sprite.characterId !== characterId) continue;
      const loaded = this._loadedPng(sprite);
      if (!loaded) continue;
      const edits = normaliseEdits(imageEditsBySprite.get(sprite)?.get(characterId));
      jobs.push(sprite.model.reloadPngSource(loaded.url, edits, {
        isCurrent: loaded.isCurrent,
        commit: () => this._pngInstalled(sprite),
      }));
    }
    return (await Promise.all(jobs)).filter(Boolean).length;
  }

  /** In: sprite record, possibly absent.
   * Out: { url, isCurrent() } when it shows its current PNG character, loaded; else null.
   * Why: an async PNG install may only land on the same sprite, model, character, URL and load. */
  _loadedPng(sprite) {
    const character = this._pngCharacter(sprite);
    if (!character) return null;
    const { id, characterId, model, status } = sprite;
    const { url } = character;
    if (status?.code !== "loaded" || status.kind !== "image" || status.url !== url) return null;
    return {
      url,
      isCurrent: () => this.sprites.get(id) === sprite && sprite.model === model
        && sprite.characterId === characterId && this._pngCharacter(sprite) === character
        && character.url === url && sprite.status === status,
    };
  }

  /** In: sprite record whose model just installed new PNG pixels.
   * Out: none. Why: a new body resets colour and flags and may change size, so reapply and relayout. */
  _pngInstalled(sprite) {
    this.applySpriteColor(sprite);
    this._applySpriteFlags(sprite);
    this.relayout();
  }

  /* ------------------------------------------------------------------ *
   * Audio (matched voice lines per sprite)
   * ------------------------------------------------------------------ */

  async loadSpriteAudio(sprite) {
    sprite.audioEntry = await this.audioCatalog.load(sprite.characterId);
    sprite.voiceIndex = -1;
    if (!sprite.audioEntry) {
      sprite.audioCategories = new Set();
    } else if (sprite.savedAudioCategories) {
      const valid = new Set(sprite.audioEntry.categories.keys());
      sprite.audioCategories = new Set(sprite.savedAudioCategories.filter((c) => valid.has(c)));
      sprite.savedAudioCategories = null;
    } else {
      // All categories selected by default.
      sprite.audioCategories = new Set(sprite.audioEntry.categories.keys());
    }
    this.emit("audioReady", sprite);
  }

  playSpriteAudio(sprite) {
    if (sprite.muted || this.audioVolume <= 0) return;
    if (!sprite.audioEntry) return;

    // Custom audio (files next to the asset / uploaded): play the sprite's
    // snippet segment when one is set, else a random one of the files.
    const custom = sprite.audioEntry.custom;
    if (custom && custom.length) {
      const snip = sprite.audioSnippet;
      if (snip) {
        const line =
          custom.find((l) => l.name === snip.name) ??
          (snip.file ? { name: snip.name, url: snip.file } : null);
        if (line) {
          this._playSnippet(sprite, line.url, snip.start, snip.end);
          return;
        }
        // The snippet's file no longer exists — fall through to random.
      }
      const line = custom[Math.floor(Math.random() * custom.length)];
      this.playAudioUrl(sprite, line.url);
      return;
    }

    // Back-compat: the voice-line catalogue, one random line from the
    // selected categories.
    const cats = [...sprite.audioCategories].filter((c) => sprite.audioEntry.categories.has(c));
    if (!cats.length) return;
    const category = cats[Math.floor(Math.random() * cats.length)];
    const lines = sprite.audioEntry.categories.get(category);
    const line = lines[Math.floor(Math.random() * lines.length)];
    this.playAudioUrl(sprite, line.url);
  }

  /** Set (or clear with null) the audio snippet for a sprite and persist. */
  setAudioSnippet(spriteId, snippet) {
    const sprite = this.sprites.get(spriteId);
    if (!sprite) return null;
    if (!snippet) {
      sprite.audioSnippet = null;
    } else {
      sprite.audioSnippet = {
        file: snippet.file ?? null,
        name: snippet.name ?? null,
        start: Number(snippet.start) || 0,
        end: snippet.end != null ? Number(snippet.end) : null,
      };
    }
    this.persistStage();
    return sprite.audioSnippet;
  }

  /** In: sprite. Out: none; stops its audio and ends a waiting action voice.
   * Why: also used before a new play; a stopped voice must not hold its action step. */
  _stopSpriteAudio(sprite) {
    sprite.audioDone?.();
    if (sprite.audio) {
      try {
        sprite.audio.pause();
      } catch {}
      sprite.audio = null;
    }
  }

  /**
   * In:   sprite record, url (audio asset path or object URL).
   * Out:  none; stops the sprite's current audio and plays `url` whole at
   *       audioVolume (even 0); ignores the sprite's `muted` flag.
   * Why:  shared by voice lines (playSpriteAudio checks mute/volume first) and
   *       the editor's audition button, which must work on muted sprites.
   */
  playAudioUrl(sprite, url) {
    this._stopSpriteAudio(sprite);
    try {
      const audio = new Audio(assetUrl(url));
      audio.volume = this.audioVolume;
      audio.play().catch(() => { if (sprite.audio === audio) sprite.audioDone?.(); });
      sprite.audio = audio;
    } catch {
      // Audio blocked or unavailable — ignore.
    }
  }

  /**
   * In:   sprite record, a decoded step voice ({ line: int | "next" } or { clip: name }).
   * Out:  Promise settled when the clip ends (or stops, fails, is blocked), or null when
   *       nothing plays (muted sprite, volume 0, missing line or clip).
   * Why:  B-069: an action voice plays the sprite's own line or a clip of the scene's audio
   *       library (owner 2026-12-15, Option C); a step without an animation waits for it.
   * Side effects: stops the sprite's current audio; `next` advances `voiceIndex`.
   */
  _playActionVoice(sprite, voice) {
    if (sprite.muted || this.audioVolume <= 0) return null;
    const url = Object.hasOwn(voice, "clip") ? this._libraryClip(sprite, voice.clip) : this._voiceLine(sprite, voice.line);
    return url ? this._playVoiceClip(sprite, url) : null;
  }

  /** In: sprite, line (0-based index or "next"). Out: that voice line's URL, or null.
   * Why: "next" walks the sprite's lines in order, independent of the random default voice. */
  _voiceLine(sprite, line) {
    const entry = sprite.audioEntry;
    const lines = entry?.custom?.length
      ? entry.custom.map((clip) => clip.url)
      : [...sprite.audioCategories].flatMap((c) => entry?.categories.get(c) ?? []).map((l) => l.url);
    if (line !== "next") return lines[line] ?? null;
    if (!lines.length) return null;
    sprite.voiceIndex = (sprite.voiceIndex + 1) % lines.length;
    return lines[sprite.voiceIndex];
  }

  /** In: sprite, clip file name. Out: URL of that clip among the scene's uploaded voice
   *   clips (the sprite's own first, then the other sprites' in scene order), or null.
   * Why: own action voices reference the scene audio library by name (B-069 Option C). */
  _libraryClip(sprite, name) {
    for (const owner of [sprite, ...this.sprites.values()]) {
      const clip = owner.audioEntry?.custom?.find((c) => c.name === name);
      if (clip) return clip.url;
    }
    return null;
  }

  /** In: none. Out: unique file names of the scene's voice clips (each sprite's
   *   `audioEntry.custom`), in scene sprite order, then each sprite's clip order.
   * Why: B-069 (e): the names `{ clip: name }` steps resolve against (`_libraryClip`),
   *   for the editor's clip picker. Empty until sprite audio has loaded (`audioReady`). */
  voiceClipNames() {
    const names = new Set();
    for (const sprite of this.sprites.values()) {
      for (const clip of sprite.audioEntry?.custom ?? []) if (clip?.name) names.add(clip.name);
    }
    return [...names];
  }

  /** In: sprite, clip URL. Out: Promise settled when the clip ends, errors, is stopped or
   *   its play is refused (fallback: duration + 1 s after metadata), or null if it cannot start.
   * Why: an action step without an animation waits for its voice; it must never hang. */
  _playVoiceClip(sprite, url) {
    this.playAudioUrl(sprite, url);
    const audio = sprite.audio;
    if (!audio) return null;
    return new Promise((resolve) => {
      let timer = 0;
      const done = () => {
        clearTimeout(timer);
        if (sprite.audioDone === done) sprite.audioDone = null;
        resolve();
      };
      sprite.audioDone = done;
      audio.addEventListener("ended", done, { once: true });
      audio.addEventListener("error", done, { once: true });
      audio.addEventListener("loadedmetadata", () => {
        if (Number.isFinite(audio.duration)) timer = setTimeout(done, (audio.duration + 1) * 1000);
      }, { once: true });
    });
  }

  /**
   * Play the audio segment [start, end] (seconds) of an audio URL. Starts at
   * `start` once the element is ready and pauses when the playhead passes
   * `end` — the same snippet logic runs in the editor and in the exported
   * wallpaper (this class is shared by both entry points).
   */
  _playSnippet(sprite, url, start, end) {
    this._stopSpriteAudio(sprite);
    const s = Math.max(0, Number(start) || 0);
    let e = Number(end);
    try {
      const audio = new Audio(assetUrl(url));
      audio.volume = this.audioVolume;
      audio.preload = "auto";
      const begin = () => {
        const dur =
          typeof audio.duration === "number" && Number.isFinite(audio.duration)
            ? audio.duration
            : null;
        if (dur != null && e == null) e = dur;
        if (e != null && dur != null) e = Math.min(e, dur);
        const maxStart = dur != null ? Math.max(0, dur - 0.05) : s;
        try {
          audio.currentTime = Math.min(s, maxStart);
        } catch {}
        audio.play().catch(() => {});
      };
      audio.addEventListener("loadedmetadata", begin, { once: true });
      audio.addEventListener("canplay", begin, { once: true });
      audio.addEventListener("timeupdate", () => {
        if (e != null && audio.currentTime >= e) {
          try {
            audio.pause();
          } catch {}
        }
      });
      audio.play().catch(() => {});
      sprite.audio = audio;
    } catch {
      // Audio blocked or unavailable — ignore.
    }
  }

  /** In: sprite; the pressed canvas CSS-px point (x, y). Out: none.
   * Why: every click plays the sprite's voice line and speech bubble; the companion action at
   *   that point (B-009) replaces the hold-to-play click animation (owner, 2026-12-15), and
   *   replaces the matching default: any step with a voice skips the sprite's voice, any step
   *   with a bubble skips its bubble (B-069). A click while a finite companion action runs is
   *   ignored entirely (owner 2026-12-16); a running looping set gives way to the clicked action.
   * Side effects: audio, bubble, animation tracks; may stop a looping set. */
  pressSprite(sprite, x, y) {
    if (!sprite) return;
    if (sprite.model.spineActionActive) return;
    const action = this._clickAction(sprite, x, y);
    const steps = action?.steps.map(stepContent) ?? [];
    if (!steps.some((step) => step.voice)) this.playSpriteAudio(sprite);
    if (!steps.some((step) => step.bubble)) this.showSpriteBubble(sprite);
    if (action) {
      this.playSpineAction(sprite.id, action);
      return;
    }
    const name = sprite.clickAnimation;
    if (name && name !== "none") {
      this.holdingSprite = sprite;
      sprite.model.startClickAnimation(name);
    }
  }

  /** In: sprite and the pressed canvas CSS-px point (non-finite = unknown).
   * Out: the companion action (finite or looping set) a click there plays, or null for the click animation.
   * Why: a resolved action replaces the hold-to-play click animation; no companion or no point keeps it. */
  _clickAction(sprite, x, y) {
    const model = sprite.model;
    if (!model.effectiveCompanion || !Number.isFinite(x) || !Number.isFinite(y)) return null;
    return model.spineActionAtPoint(x, y, this.canvas.clientWidth || 1, this.canvas.clientHeight || 1);
  }

  /** In: sprite id and draft hidden slot names. Out: true if installed on loaded Spine.
   * Why: authoring previews asset visibility without touching scene flags or storage. */
  setSpineDraftParts(id, names) {
    const sprite = this.sprites.get(id);
    return sprite?.status?.code === "loaded" && sprite.status.kind === "spine"
      ? sprite.model.setSpineDraftParts(names) : false;
  }

  /** In: sprite id and a companion-format action draft.
   * Out: Promise<boolean>; true on completion; false for rejection or cancellation
   *   (a looping set never completes; it settles false when stopped or replaced).
   * Why: authoring Play shares the runtime's animation, visibility, voice and bubble handling. */
  playSpineAction(id, action) {
    const sprite = this.sprites.get(id);
    if (sprite?.status?.code !== "loaded" || sprite.status.kind !== "spine") return Promise.resolve(false);
    return sprite.model.playSpineAction(action, {
      voice: (voice) => this._playActionVoice(sprite, voice),
      bubble: (bubble) => this._showActionBubble(sprite, bubble),
    });
  }

  /** In: sprite, a decoded step bubble ({ line } or { text }).
   * Out: Promise settled when that bubble goes, or null when none shows.
   * Why: a step without an animation waits for its bubble (B-069). */
  _showActionBubble(sprite, bubble) {
    let hidden;
    const gone = new Promise((resolve) => { hidden = resolve; });
    return this.showSpriteBubble(sprite, { ...bubble, onHidden: hidden }) ? gone : null;
  }

  /** In: sprite id. Out: true if a running action was cancelled.
   * Why: animation selection can release the action before applying manual playback. */
  stopSpineAction(id) {
    return this.sprites.get(id)?.model.stopSpineAction() ?? false;
  }

  /**
   * In:   sprite; optional { line, text, onHidden }: line = 0-based index or "next"
   *       (default), text = own text instead of a line, onHidden() once the bubble goes.
   * Out:  promise resolved once the bubble is on screen, or null when none shows (no bubble
   *       settings, being positioned, hidden (B-056, with applyHidden), no lines or a missing line).
   * Why:  clicks show the next line; action steps (B-069) pick a line or bring own text,
   *       always with the sprite's bubble settings.
   * Side effects: "next" advances `bubbleIndex` (cycle or random order); a numbered line
   *       or own text leaves it. While bubbles are pinned, the pinned bubble comes back
   *       after this one goes.
   */
  showSpriteBubble(sprite, { line = "next", text, onHidden } = {}) {
    const bubble = sprite?.bubble;
    if (!bubble || this.bubbleEditId === sprite.id) return null; // none, or being positioned
    if (!this._bubbleShowable(sprite)) return null;
    let shown = text;
    if (shown === undefined && line === "next") {
      if (!bubble.lines.length) return null;
      shown = bubble.lines[(sprite.bubbleIndex = this._nextBubbleIndex(sprite))];
    } else if (shown === undefined) shown = bubble.lines[line];
    if (shown === undefined) return null;
    const pinned = this.bubblesPinned;
    return this._bubbleLayer().show(sprite.id, this._bubbleSource(sprite), bubble, shown, {
      name: this.charactersById.get(sprite.characterId)?.name ?? "",
      onHidden: pinned ? () => { onHidden?.(); setTimeout(() => this._refreshPinnedBubbles(), 0); } : onHidden,
    });
  }

  /** In: sprite with bubble lines. Out: index of its next line (cycle order, or random
   *   without repeating the last line). Why: shared rule of clicks and "next" steps. */
  _nextBubbleIndex(sprite) {
    const { lines, order } = sprite.bubble;
    const n = lines.length;
    if (order !== "random" || n < 2) return (sprite.bubbleIndex + 1) % n;
    const index = Math.floor(Math.random() * (n - 1));
    return index >= sprite.bubbleIndex ? index + 1 : index;
  }

  /** In: sprite, sampleText (shown when the bubble has no lines), { animate } (false re-draws in place).
   * Out: promise of the shown bubble, or null without a bubble.
   * Why: keep the sprite's bubble up with drag handles so it can be positioned ("Position on stage").
   *   Drags of a locked bubble (locked before or during positioning) change nothing (`_bubbleMovable`).
   * Side effects: sets bubbleEditId; drags write `bubble.place`, persist and emit bubbleMoved. */
  editSpriteBubble(sprite, sampleText = "…", { animate = true } = {}) {
    const bubble = sprite?.bubble;
    if (!bubble) return null;
    this.bubbleEditId = sprite.id;
    const text = bubble.lines[Math.max(0, sprite.bubbleIndex)] ?? bubble.lines[0] ?? sampleText;
    let moved = false;
    return this._bubbleLayer().show(sprite.id, this._bubbleSource(sprite), bubble, text, {
      name: this.charactersById.get(sprite.characterId)?.name ?? "",
      animate,
      editing: {
        onMove: ({ body, tip }) => {
          if (!this._bubbleMovable(sprite)) return;
          const place = this._bubblePlaceFrom(sprite, body, tip);
          if (place) sprite.bubble.place = place;
          moved ||= !!place;
        },
        onEnd: () => {
          if (!moved) return;
          moved = false;
          this.persistStage();
          this.emit("bubbleMoved", sprite);
        },
      },
    });
  }

  /** In: none. Out: none.
   * Why: leave bubble positioning (removes the handles and the bubble); a pinned bubble returns.
   * Side effects: bubble DOM. */
  stopBubbleEdit() {
    const id = this.bubbleEditId;
    this.bubbleEditId = null;
    if (id) this.bubbles?.hide(id, { immediate: true });
    if (id && this.bubblesPinned) this._refreshPinnedBubbles();
  }

  /**
   * In:   none.
   * Out:  sprite ids currently showing a bubble; [] before any bubble layer exists.
   * Why:  tests and diagnostics read bubble state without reaching into BubbleLayer.
   */
  bubbleKeys() {
    return this.bubbles?.keys ?? [];
  }

  /**
   * In:   spriteId.
   * Out:  { x, y, hx, hy, tip: { x, y } } of that sprite's bubble on screen (centre, half size
   *       and tail target in stage CSS px, followed bone offset included), or null when none shows.
   * Why:  public since B-056: the editor draws the bubble element's selection and corner
   *       handles from it; tests check placement without reaching into BubbleLayer.
   */
  bubbleBox(spriteId) {
    return this.bubbles?.boxOf(spriteId) ?? null;
  }

  _bubbleLayer() {
    this.bubbles ??= new BubbleLayer(this.stage, { fontBase: this.bubbleFontBase });
    return this.bubbles;
  }

  _spriteRect(sprite) {
    return sprite.model.modelRect?.(this.canvas.clientWidth || 1, this.canvas.clientHeight || 1) ?? null;
  }

  /** Live geometry of a sprite's bubble: placed points follow the sprite box
   *  (and mirror with it); a followed Spine bone adds its motion. */
  _bubbleSource(sprite) {
    return {
      geo: () => {
        const rect = this._spriteRect(sprite);
        if (!rect || !this.sprites.has(sprite.id)) return null;
        const place = sprite.bubble?.place;
        const at = (p) => p && {
          x: rect.left + (sprite.model.mirror ? 1 - p.u : p.u) * (rect.right - rect.left),
          y: rect.top + p.v * (rect.bottom - rect.top),
        };
        return { rect, body: at(place?.body), tip: at(place?.tip) };
      },
      offset: () => sprite.bubble?.bone
        ? sprite.model.boneScreenOffset?.(sprite.bubble.bone, this.canvas.clientWidth || 1, this.canvas.clientHeight || 1) ?? null
        : null,
    };
  }

  /** Stage points -> a bubble place in fractions of the sprite box. */
  _bubblePlaceFrom(sprite, body, tip) {
    const rect = this._spriteRect(sprite);
    if (!rect) return null;
    const w = rect.right - rect.left || 1;
    const h = rect.bottom - rect.top || 1;
    const frac = (p) => {
      if (!p) return null;
      const u = (p.x - rect.left) / w;
      return { u: sprite.model.mirror ? 1 - u : u, v: (p.y - rect.top) / h };
    };
    return normaliseBubble({ shape: "speech", place: { body: frac(body), tip: frac(tip) } }).place;
  }

  /**
   * In:   spriteId, bubble settings (see bubble-config.js) or null to remove.
   * Out:  none; no-op for an unknown id.
   * Why:  one entry point for bubble content; look and eye/lock fields the new settings leave
   *       out are kept from the current bubble (B-056), so content editors cannot drop them.
   * Side effects: resets the line cycle; emits bubbleElementsChanged(sprite); persists.
   */
  setSpriteBubble(spriteId, bubble) {
    const sprite = this.sprites.get(spriteId);
    if (!sprite) return;
    sprite.bubble = normaliseBubble(withKeptBubbleFields(bubble, sprite.bubble));
    sprite.bubbleIndex = -1;
    if (!sprite.bubble) {
      if (this.bubbleEditId === spriteId) this.bubbleEditId = null;
      this.bubbles?.hide(spriteId, { immediate: true });
    } else {
      this._redrawBubble(sprite);
    }
    this.persistStage();
    this.emit("bubbleElementsChanged", sprite);
  }

  /**
   * In:   spriteId, look { colour?, opacity?, scale? }: colour "#rrggbb" or null (theme fill),
   *       opacity 0..1, scale (clamped to BUBBLE_SCALE_RANGE); keys left out stay.
   * Out:  true when the look changed; false for an unknown sprite, no bubble, an invalid value
   *       (nothing changes) or no change.
   * Why:  B-056 per-bubble look, applied wherever the bubble renders (editor, wallpapers,
   *       exports). No lock check, like tint (the editor gates stage edits through bubbleAtPoint).
   * Side effects: re-draws a shown bubble in place; emits bubbleElementsChanged(sprite); persists.
   */
  setSpriteBubbleLook(spriteId, look) {
    const sprite = this.sprites.get(spriteId);
    if (!sprite?.bubble || !look || typeof look !== "object") return false;
    const next = { ...sprite.bubble };
    const checks = { colour: bubbleColour, opacity: bubbleOpacity, scale: bubbleScale };
    for (const [key, check] of Object.entries(checks)) {
      if (!(key in look)) continue;
      if (key === "colour" && look.colour === null) delete next.colour;
      else if (check(look[key]) === null) return false;
      else next[key] = check(look[key]);
    }
    const clean = normaliseBubble(next);
    if (Object.keys(checks).every((key) => clean[key] === sprite.bubble[key])) return false;
    sprite.bubble = clean;
    this._redrawBubble(sprite);
    this.persistStage();
    this.emit("bubbleElementsChanged", sprite);
    return true;
  }

  /** In: spriteId, hidden (bool). Out: true if the bubble's own eye flag changed.
   * Why: B-056 eye per bubble; with applyHidden (editor) a hidden bubble never shows.
   *   Wallpapers and exports keep the flag but ignore it.
   * Side effects: hides a shown bubble; emits bubbleElementsChanged(sprite); persists. */
  setBubbleHidden(spriteId, hidden) {
    return this._setBubbleFlag(spriteId, "hidden", hidden);
  }

  /** In: spriteId, locked (bool). Out: true if the bubble's own lock flag changed.
   * Why: B-056 lock per bubble: bubbleAtPoint skips it; setBubblePlace and "Position on
   *   stage" drags (editSpriteBubble) leave its place unchanged.
   * Side effects: emits bubbleElementsChanged(sprite); persists. */
  setBubbleLocked(spriteId, locked) {
    return this._setBubbleFlag(spriteId, "locked", locked);
  }

  /** In: spriteId, flag ("hidden" | "locked"), value. Out: true if it changed.
   * Why: both bubble flags are saved as `true` or left out, and notify the same way. */
  _setBubbleFlag(spriteId, flag, value) {
    const sprite = this.sprites.get(spriteId);
    if (!sprite?.bubble || !!sprite.bubble[flag] === !!value) return false;
    if (value) sprite.bubble[flag] = true;
    else delete sprite.bubble[flag];
    this._syncBubbleVisibility(sprite);
    this.persistStage();
    this.emit("bubbleElementsChanged", sprite);
    return true;
  }

  /**
   * In:   none.
   * Out:  [{ spriteId, layer, hidden, locked, visible, colour, opacity, scale, place }], one per
   *       sprite with a bubble that has lines, bottom→top in draw order. `hidden`/`locked` are
   *       the bubble's own flags; `visible` = it may show (own eye and the sprite's effective
   *       hidden state, with applyHidden); colour null = theme fill; place is a copy or null.
   * Why:  B-056 bubble elements (layer rows, selection); subscribe to `bubbleElementsChanged`,
   *       and to `elementFlagsChanged` for `visible` changes caused by sprite/group flags.
   */
  bubbleElements() {
    const out = [];
    for (const id of this.spriteDrawOrder()) {
      const sprite = this.sprites.get(id);
      const bubble = sprite?.bubble;
      if (!bubble?.lines.length) continue;
      out.push({
        spriteId: id,
        layer: sprite.layer,
        hidden: !!bubble.hidden,
        locked: !!bubble.locked,
        visible: this._bubbleShowable(sprite),
        colour: bubble.colour ?? null,
        opacity: bubble.opacity ?? 1,
        scale: bubble.scale ?? 1,
        place: bubble.place ? structuredClone(bubble.place) : null,
      });
    }
    return out;
  }

  /**
   * In:   stage point (canvas-relative CSS px, like spriteAtPoint).
   * Out:  id of the topmost shown bubble whose body box holds the point, or null; hidden and
   *       locked bubbles are skipped. Only bubbles on screen count (pin them in Edit mode).
   * Why:  B-056 editor selection of bubble elements. "Topmost" follows the sprites' draw order.
   */
  bubbleAtPoint(x, y) {
    if (!this.bubbles) return null;
    const order = this.spriteDrawOrder();
    for (let i = order.length - 1; i >= 0; i--) {
      const sprite = this.sprites.get(order[i]);
      if (!sprite?.bubble || sprite.bubble.locked || !this._bubbleShowable(sprite)) continue;
      const box = this.bubbles.boxOf(sprite.id);
      if (box && Math.abs(x - box.x) <= box.hx && Math.abs(y - box.y) <= box.hy) return sprite.id;
    }
    return null;
  }

  /**
   * In:   spriteId, place in stage px like bubbleBox: { body: { x, y }, tip?: { x, y } | null }
   *       (tip left out keeps the saved tail target, null = automatic tail), or null to go
   *       back to automatic placement.
   * Out:  true when the saved place changed; false for an unknown sprite, no bubble, a locked
   *       bubble, an invalid point or no change.
   * Why:  B-056 stage drag of a bubble element; saved as fractions of the sprite box (so it
   *       follows the sprite); a followed bone's current offset is removed first.
   * Side effects: a shown bubble follows on the next frame; emits bubbleMoved(sprite); persists.
   */
  setBubblePlace(spriteId, place) {
    const sprite = this.sprites.get(spriteId);
    if (!this._bubbleMovable(sprite)) return false;
    let next = null;
    if (place) {
      const off = this._bubbleSource(sprite).offset() ?? { x: 0, y: 0 };
      const local = (p) => (p && Number.isFinite(p.x) && Number.isFinite(p.y) ? { x: p.x - off.x, y: p.y - off.y } : null);
      const body = local(place.body);
      if (!body) return false;
      next = this._bubblePlaceFrom(sprite, body, place.tip === undefined ? null : local(place.tip));
      if (!next) return false;
      if (place.tip === undefined) next.tip = sprite.bubble.place?.tip ? { ...sprite.bubble.place.tip } : null;
    }
    if (JSON.stringify(next) === JSON.stringify(sprite.bubble.place)) return false;
    sprite.bubble.place = next;
    this.persistStage();
    this.emit("bubbleMoved", sprite);
    return true;
  }

  /**
   * In:   on (bool).
   * Out:  none.
   * Why:  B-056 Edit mode: bubble elements stay on stage (no timeout, no handles) so they can
   *       be seen, picked (bubbleAtPoint) and resized; off removes only those pinned bubbles.
   *       Pinned bubbles show the line shown last (else the first).
   * Side effects: bubble DOM.
   */
  pinBubbleElements(on) {
    this.bubblesPinned = !!on;
    if (this.bubblesPinned) this._refreshPinnedBubbles();
    else for (const id of this.bubbles?.persistentKeys ?? []) this.bubbles.hide(id, { immediate: true });
  }

  /** In: sprite (or undefined). Out: true if it has a bubble whose own lock is off.
   * Why: the one rule for every write of `bubble.place` (setBubblePlace and the
   *   "Position on stage" drag): a locked bubble never moves (B-056). */
  _bubbleMovable(sprite) {
    return !!sprite?.bubble && !sprite.bubble.locked;
  }

  /** In: sprite. Out: true if its bubble may show: it has one and, with applyHidden, neither
   *   the bubble's eye nor the sprite's effective hidden state hides it.
   * Why: one visibility rule for clicks, pinning, the element list and hit tests (B-056). */
  _bubbleShowable(sprite) {
    if (!sprite?.bubble) return false;
    return !this.applyHidden || (!sprite.bubble.hidden && !this.isSpriteHidden(sprite));
  }

  /** In: sprite. Out: none.
   * Why: after a flag change a bubble that may no longer show goes at once (positioning
   *   excepted); one that may show again comes back while pinned. */
  _syncBubbleVisibility(sprite) {
    if (!this._bubbleShowable(sprite)) {
      if (this.bubbleEditId !== sprite.id) this.bubbles?.hide(sprite.id, { immediate: true });
    } else if (this.bubblesPinned) this._refreshPinnedBubbles();
  }

  /** In: sprite. Out: none.
   * Why: a look or content change shows at once on a pinned or positioning bubble, re-drawn
   *   in place (no pop-in); a click bubble keeps its look until it goes.
   * Side effects: bubble DOM. */
  _redrawBubble(sprite) {
    if (this.bubbleEditId === sprite.id) {
      this.editSpriteBubble(sprite, undefined, { animate: false });
      return;
    }
    if (!this.bubbles?.persistentKeys.includes(sprite.id)) {
      this._refreshPinnedBubbles(); // e.g. a bubble that just got lines
      return;
    }
    if (!this._bubbleShowable(sprite) || !sprite.bubble.lines.length) {
      this.bubbles.hide(sprite.id, { immediate: true });
      return;
    }
    this._showPinned(sprite, false);
  }

  /** In: none. Out: none.
   * Why: while pinned, every showable bubble with lines is up (unless shown otherwise) and
   *   pinned bubbles that may no longer show are gone. Side effects: bubble DOM. */
  _refreshPinnedBubbles() {
    if (!this.bubblesPinned) return;
    const pinned = new Set(this.bubbles?.persistentKeys ?? []);
    for (const sprite of this.sprites.values()) {
      const wanted = this._bubbleShowable(sprite) && sprite.bubble.lines.length > 0 && this.bubbleEditId !== sprite.id;
      if (!wanted && pinned.has(sprite.id)) this.bubbles.hide(sprite.id, { immediate: true });
      else if (wanted && !this.bubbles?.keys.includes(sprite.id)) this._showPinned(sprite, true);
    }
  }

  /** In: sprite with bubble lines, animate (bool). Out: promise of the shown bubble.
   * Why: pinned bubbles show the line shown last, else the first. */
  _showPinned(sprite, animate) {
    const bubble = sprite.bubble;
    return this._bubbleLayer().show(sprite.id, this._bubbleSource(sprite), bubble, bubble.lines[Math.max(0, sprite.bubbleIndex)] ?? bubble.lines[0], {
      name: this.charactersById.get(sprite.characterId)?.name ?? "",
      persist: true,
      animate,
    });
  }

  /** Bone names a bubble can follow (Spine sprites only). */
  spriteBones(sprite) {
    return sprite?.kind === "spine" ? sprite.model.boneNames ?? [] : [];
  }

  /** Release the held sprite: finish the click animation gracefully. */
  releaseSprite() {
    if (!this.holdingSprite) return;
    const sprite = this.holdingSprite;
    this.holdingSprite = null;
    sprite.model.stopClickAnimation();
  }

  /** In: sprite ID and finite clockwise degrees. Out: true if the angle changed.
   * Why: one edit entry point enforces the effective lock (sprite, layer, category) and persists the transform.
   * Side effects: emits settingsApplied and persists on change. */
  setSpriteRotation(spriteId, degrees) {
    const sprite = this.sprites.get(spriteId);
    if (!sprite || this.isSpriteLocked(sprite) || !sprite.model.setRotation(degrees)) return false;
    this.emit("settingsApplied", sprite);
    this.persistStage();
    return true;
  }

  /** In: sprite ID and mode string. Out: true if an appearance setting changed.
   * Why: manage the stage's blend requests without inspecting every sprite each frame.
   * Side effects: emits settingsApplied and persists the changed mode. */
  setSpriteBlendMode(spriteId, value) {
    const sprite = this.sprites.get(spriteId);
    const mode = blendMode(value);
    if (!sprite || !mode || sprite.model.blendMode === mode) return false;
    this.stageRenderer.setModelBlendMode(sprite.model, mode);
    this.emit("settingsApplied", sprite);
    this.persistStage();
    return true;
  }

  /** In: none. Out: none.
   * Why: restore each sprite's appearance and placement to the defaults.
   * Side effects: relayouts, emits editsReset and persists. */
  resetEdits() {
    for (const sprite of this.sprites.values()) {
      sprite.model.layoutConfig = { x: null, y: null, scale: 1, fw: null, fh: null };
      sprite.charScale = 1;
      sprite.groundAnchor = null;
      sprite.model.setMirror(false);
      sprite.model.setRotation(0);
      this.stageRenderer.setModelBlendMode(sprite.model, "normal");
      sprite.opacity = 1;
      sprite.tint = "#ffffff";
      sprite.brightness = 1;
      sprite.rgb = { r: 1, g: 1, b: 1 };
      sprite.grade = null;
      this.applySpriteColor(sprite);
    }
    this.stageRenderer.resize();
    this.emit("editsReset");
    this.persistStage();
  }

  /** In: sprite record. Out: none.
   * Why: re-apply tint × brightness × RGB balance × colour grade, plus opacity, after
   *   any colour change or a model reload (a fresh skeleton resets its colour to white). */
  applySpriteColor(sprite) {
    const rgb = sprite.rgb || {};
    const [gr, gg, gb] = gradeFactors(sprite.grade);
    sprite.model.setColor(
      sprite.tint,
      sprite.opacity,
      sprite.brightness ?? 1,
      (rgb.r ?? 1) * gr,
      (rgb.g ?? 1) * gg,
      (rgb.b ?? 1) * gb
    );
  }

  /** In: sprite ID and { color, strength } (or null to turn it off).
   * Out: true if the normalised haze changed.
   * Why: B-036 entry point; the stage composites hazed sprites offscreen.
   * Side effects: emits settingsApplied and persists on change. */
  setSpriteHaze(spriteId, raw) {
    const sprite = this.sprites.get(spriteId);
    if (!sprite) return false;
    const haze = normaliseHaze(raw);
    if (JSON.stringify(haze) === JSON.stringify(sprite.haze)) return false;
    sprite.haze = haze;
    this.stageRenderer.setModelHaze(sprite.model, hazeUniform(haze, sprite.hazeDepth));
    this.emit("settingsApplied", sprite);
    this.persistStage();
    return true;
  }

  /** In: sprite ID and shadow settings (see scene-look.js) or null to turn it off.
   * Out: true if the normalised shadow changed.
   * Why: B-035 entry point; the stage draws it under the feet before the sprite.
   * Side effects: emits settingsApplied and persists on change. */
  setSpriteShadow(spriteId, raw) {
    const sprite = this.sprites.get(spriteId);
    if (!sprite) return false;
    const shadow = normaliseShadow(raw);
    if (JSON.stringify(shadow) === JSON.stringify(sprite.shadow)) return false;
    sprite.shadow = shadow;
    sprite.model.shadow = shadow;
    this.emit("settingsApplied", sprite);
    this.persistStage();
    return true;
  }

  /** In: sprite ID and perspective depth 0..1 (null = no solved perspective).
   * Out: true if it changed. Why: the editor's perspective tool feeds depth; wallpapers
   *   only read the saved value. No persist here (the caller batches it). */
  setSpriteHazeDepth(spriteId, raw) {
    const sprite = this.sprites.get(spriteId);
    const depth = normaliseDepth(raw);
    if (!sprite || depth === sprite.hazeDepth) return false;
    sprite.hazeDepth = depth;
    this.stageRenderer.setModelHaze(sprite.model, hazeUniform(sprite.haze, depth));
    return true;
  }

  /** In: sprite ID and { color, strength } (or null to turn it off).
   * Out: true if the normalised grade changed.
   * Why: B-034 entry point; folds into the model colour (no per-frame cost).
   * Side effects: emits settingsApplied and persists on change. */
  setSpriteGrade(spriteId, raw) {
    const sprite = this.sprites.get(spriteId);
    if (!sprite) return false;
    const grade = normaliseGrade(raw);
    if (JSON.stringify(grade) === JSON.stringify(sprite.grade)) return false;
    sprite.grade = grade;
    this.applySpriteColor(sprite);
    this.emit("settingsApplied", sprite);
    this.persistStage();
    return true;
  }

  /* ------------------------------------------------------------------ *
   * Lock and visibility flags (sprites and their parts)
   * ------------------------------------------------------------------ */

  /**
   * In:   sprite (record or null).
   * Out:  part names: Spine slot names in setup order, Live2D part ids, or []
   *       for media sprites and models that are not loaded yet.
   * Why:  the names that setPartLocked / setPartHidden accept.
   */
  spriteParts(sprite) {
    return sprite?.model?.partNames ?? [];
  }

  /**
   * In:   spriteId, locked (bool).
   * Out:  none; no-op for an unknown id.
   * Why:  the editor stops editing a locked sprite; runtime only stores it.
   * Side effects: emits elementFlagsChanged(sprite); persists.
   */
  setSpriteLocked(spriteId, locked) {
    this._updateFlags(spriteId, (s) => (s.locked = !!locked));
  }

  /**
   * In:   spriteId, hidden (bool).
   * Out:  none; no-op for an unknown id.
   * Why:  hidden sprites keep animating but are not drawn or clickable
   *       (only with applyHidden; wallpapers just keep the flag).
   * Side effects: emits elementFlagsChanged(sprite); persists.
   */
  setSpriteHidden(spriteId, hidden) {
    this._updateFlags(spriteId, (s) => (s.hidden = !!hidden));
  }

  /**
   * In:   spriteId, partName (see spriteParts), locked (bool).
   * Out:  none; no-op for an unknown id or an empty name.
   * Why:  the editor protects single parts; runtime only stores the list.
   * Side effects: emits elementFlagsChanged(sprite); persists.
   */
  setPartLocked(spriteId, partName, locked) {
    if (typeof partName !== "string" || !partName) return;
    this._updateFlags(spriteId, (s) => (s.lockedParts = withPartName(s.lockedParts, partName, locked)));
  }

  /**
   * In:   spriteId, partName (see spriteParts), hidden (bool).
   * Out:  none; no-op for an unknown id or an empty name.
   * Why:  hides one part of a model (only drawn effect with applyHidden).
   * Side effects: emits elementFlagsChanged(sprite); persists.
   */
  setPartHidden(spriteId, partName, hidden) {
    if (typeof partName !== "string" || !partName) return;
    this._updateFlags(spriteId, (s) => (s.hiddenParts = withPartName(s.hiddenParts, partName, hidden)));
  }

  /**
   * In:   spriteId, change (function that mutates the sprite record's flags).
   * Out:  none; no-op for an unknown id.
   * Why:  every flag setter applies, notifies and saves the same way.
   * Side effects: emits elementFlagsChanged(sprite); persists.
   */
  _updateFlags(spriteId, change) {
    const sprite = this.sprites.get(spriteId);
    if (!sprite) return;
    change(sprite);
    this._applySpriteFlags(sprite);
    this.emit("elementFlagsChanged", sprite);
    this.persistStage();
  }

  /**
   * In:   sprite (record).
   * Out:  none; sets model.hidden and the model's hidden parts.
   * Why:  flags only change what is drawn when applyHidden is on; the model
   *       keeps the part names and re-applies them after every (re)load.
   *       model.hidden caches the effective hidden state, so the frame loop
   *       still checks one boolean (re-run whenever a group flag changes).
   */
  _applySpriteFlags(sprite) {
    sprite.model.hidden = this.applyHidden && this.isSpriteHidden(sprite);
    sprite.model.setHiddenParts(this.applyHidden ? sprite.hiddenParts : []);
    this._syncBubbleVisibility(sprite);
  }

  /** In: sprite record. Out: true if it, its layer or its category is hidden, or it is outside viewOnly.
   * Why: B-059/B-060 effective visibility; applies to drawing only with applyHidden (wallpapers draw all). */
  isSpriteHidden(sprite) {
    return effectiveHidden(sprite, this.layers.find((l) => l.id === sprite.layer), this.categoryFlags, this._viewOnly);
  }

  /** In: sprite record. Out: true if it, its layer or its category is locked.
   * Why: B-059/B-060 effective lock for the editor and runtime edit refusals. */
  isSpriteLocked(sprite) {
    return effectiveLocked(sprite, this.layers.find((l) => l.id === sprite.layer), this.categoryFlags);
  }

  /** In: layer id, hidden (bool). Out: true if the flag changed.
   * Why: group visibility is separate from element flags, which come back when it turns off.
   * Side effects: emits elementFlagsChanged(null); persists. */
  setLayerHidden(layerId, hidden) {
    const layer = this.layers.find((l) => l.id === layerId);
    if (!layer || layer.hidden === !!hidden) return false;
    layer.hidden = !!hidden;
    this._groupFlagsChanged(true);
    return true;
  }

  /** In: layer id, locked (bool). Out: true if the flag changed.
   * Why: locks every element of the layer without touching their own flags.
   * Side effects: emits elementFlagsChanged(null); persists. */
  setLayerLocked(layerId, locked) {
    const layer = this.layers.find((l) => l.id === layerId);
    if (!layer || layer.locked === !!locked) return false;
    layer.locked = !!locked;
    this._groupFlagsChanged(true);
    return true;
  }

  /** In: category ("media" | "models" | "overlays"), hidden (bool). Out: true if changed.
   * Why: B-060 category visibility, separate from element flags.
   * Side effects: emits elementFlagsChanged(null); persists. */
  setCategoryHidden(category, hidden) {
    const flags = SPRITE_CATEGORIES.includes(category) ? this.categoryFlags[category] : null;
    if (!flags || flags.hidden === !!hidden) return false;
    flags.hidden = !!hidden;
    this._groupFlagsChanged(true);
    return true;
  }

  /** In: category, locked (bool). Out: true if changed.
   * Why: B-060 category lock, separate from element flags.
   * Side effects: emits elementFlagsChanged(null); persists. */
  setCategoryLocked(category, locked) {
    const flags = SPRITE_CATEGORIES.includes(category) ? this.categoryFlags[category] : null;
    if (!flags || flags.locked === !!locked) return false;
    flags.locked = !!locked;
    this._groupFlagsChanged(true);
    return true;
  }

  /** In: none. Out: a copy of the view-only target ({ layerId } | { category }) or null.
   * Why: the editor shows which group is soloed; the value is never saved. */
  get viewOnly() {
    return this._viewOnly ? { ...this._viewOnly } : null;
  }

  /** In: { layerId } (existing layer), { category }, or null to clear. Out: true if it changed.
   * Why: B-057 editor-only "only" view: other sprites count as hidden (with applyHidden). Not saved.
   *   Invalid targets are refused (false, nothing changes).
   * Side effects: emits elementFlagsChanged(null); never persists. */
  setViewOnly(target) {
    const next = target === null ? null : normaliseViewOnly(target, this.layers);
    if (target !== null && !next) return false;
    if (JSON.stringify(next) === JSON.stringify(this._viewOnly)) return false;
    this._viewOnly = next;
    this._groupFlagsChanged(false);
    return true;
  }

  /** In: persist (bool). Out: none.
   * Why: a group flag or the view-only target affects many sprites; refresh every cached model.hidden.
   * Side effects: emits elementFlagsChanged(null); persists when asked. */
  _groupFlagsChanged(persist) {
    for (const sprite of this.sprites.values()) this._applySpriteFlags(sprite);
    this.emit("elementFlagsChanged", null);
    if (persist) this.persistStage();
  }

  /* ------------------------------------------------------------------ *
   * Layers (bottom→top stack; within a layer, last-moved-on-top)
   * ------------------------------------------------------------------ */

  /** Add a new layer on top of the stack; returns its id. */
  addLayer(name) {
    name = String(name || "").trim() || `Layer ${this.layers.length + 1}`;
    let n = 1;
    while (this.layers.some((l) => l.id === `layer-${n}`)) n++;
    const id = `layer-${n}`;
    this.layers.push({ id, name, hidden: false, locked: false });
    this._syncLayers();
    return id;
  }

  renameLayer(id, name) {
    const layer = this.layers.find((l) => l.id === id);
    if (!layer) return;
    name = String(name || "").trim();
    if (!name) return;
    layer.name = name;
    this.emit("layersChanged");
    this.persistStage();
  }

  /** Remove a layer; its sprites move to the bottom (first) layer. */
  removeLayer(id) {
    if (this.layers.length <= 1) return; // keep at least one layer
    const idx = this.layers.findIndex((l) => l.id === id);
    if (idx < 0) return;
    this.layers.splice(idx, 1);
    const fallback = this.layers[0].id;
    for (const s of this.sprites.values()) {
      if (s.layer === id) {
        s.layer = fallback;
        s.model.layer = fallback;
      }
    }
    if (this._viewOnly?.layerId === id) this._viewOnly = null;
    for (const s of this.sprites.values()) this._applySpriteFlags(s); // moved sprites take the fallback's flags
    this.emit("elementFlagsChanged", null);
    this._syncLayers();
  }

  /** Move a layer to a new position in the bottom→top stack. */
  reorderLayer(id, targetIndex) {
    const idx = this.layers.findIndex((l) => l.id === id);
    if (idx < 0) return;
    targetIndex = Math.max(0, Math.min(this.layers.length - 1, targetIndex));
    if (idx === targetIndex) return;
    const [layer] = this.layers.splice(idx, 1);
    this.layers.splice(targetIndex, 0, layer);
    this._syncLayers();
  }

  /** Assign a sprite to a layer. */
  setSpriteLayer(spriteId, layerId) {
    const sprite = this.sprites.get(spriteId);
    if (!sprite || !this.layers.some((l) => l.id === layerId)) return;
    sprite.layer = layerId;
    sprite.model.layer = layerId;
    this._applySpriteFlags(sprite); // the new layer's group flags apply
    this._syncLayers();
  }

  /** Rebuild the draw order + UI after any layer change. */
  _syncLayers() {
    this.stageRenderer.applyLayerOrder(this.layers.map((l) => l.id));
    this.stageRenderer.resize();
    this.emit("layersChanged");
    this.persistStage();
  }

  /* ------------------------------------------------------------------ *
   * Stage persistence (saved across reloads)
   * ------------------------------------------------------------------ */

  /**
   * In:   s (sprite record).
   * Out:  plain JSON-safe settings object that addSprite can restore.
   * Why:  one format for localStorage, scenes and exports. Save PNG edit lists
   *       independently of the load result, and omit them when unset. A mirrored
   *       sprite's x is written in the saved form (see savedMirrorX).
   */
  serializeSprite(s) {
    const imageEdits = this._pngCharacter(s)
      ? normaliseSpriteImageEdits(imageEditsBySprite.get(s)?.get(s.characterId))
      : undefined;
    const spineEdits = this.getSpriteSpineEdits(s.id);
    return {
      characterId: s.characterId,
      kind: s.kind,
      ...(imageEdits ? { imageEdits } : {}),
      ...(spineEdits ? { spineEdits: serialiseSpineEdits(spineEdits) } : {}),
      variant: s.variant,
      animation: s.model.currentAnimation,
      clickAnimation: s.clickAnimation,
      speed: s.model.speed,
      loop: s.model.loop,
      paused: s.model.paused,
      x: s.model.layoutConfig ? savedMirrorX(s.model.layoutConfig.x ?? null, !!s.model.mirror) : null,
      y: s.model.layoutConfig ? s.model.layoutConfig.y ?? null : null,
      scale: s.model.layoutConfig ? s.model.layoutConfig.scale ?? 1 : 1,
      fw: s.model.layoutConfig ? s.model.layoutConfig.fw ?? null : null,
      fh: s.model.layoutConfig ? s.model.layoutConfig.fh ?? null : null,
      opacity: s.opacity,
      tint: s.tint,
      brightness: s.brightness ?? 1,
      rgb: { r: s.rgb?.r ?? 1, g: s.rgb?.g ?? 1, b: s.rgb?.b ?? 1 },
      ...(s.grade ? { grade: { ...s.grade } } : {}),
      ...(s.shadow ? { shadow: { ...s.shadow } } : {}),
      ...(s.haze ? { haze: { ...s.haze }, ...(s.hazeDepth != null ? { hazeDepth: s.hazeDepth } : {}) } : {}),
      mirror: s.model.mirror ?? false,
      ...(s.model.rotation ? { rotation: s.model.rotation } : {}),
      ...(s.model.blendMode !== "normal" ? { blendMode: s.model.blendMode } : {}),
      layer: s.layer,
      audioCategories: [...s.audioCategories],
      audioSnippet: s.audioSnippet ? { ...s.audioSnippet } : undefined,
      muted: s.muted,
      bubble: s.bubble ? { ...s.bubble, lines: [...s.bubble.lines] } : undefined,
      charScale: s.charScale ?? 1,
      heightCm: s.heightCm ?? null,
      groundAnchor: s.groundAnchor ? { ...s.groundAnchor } : undefined,
      locked: s.locked ? true : undefined,
      hidden: s.hidden ? true : undefined,
      hiddenParts: s.hiddenParts?.length ? [...s.hiddenParts] : undefined,
      lockedParts: s.lockedParts?.length ? [...s.lockedParts] : undefined,
    };
  }

  /** Snapshot the whole stage setup (characters, variants, animations, ...). */
  captureStage() {
    const active = this.getActiveSprite();
    const categoryFlags = serialiseCategoryFlags(this.categoryFlags);
    return {
      active: active ? active.characterId : null,
      layers: serialiseLayers(this.layers),
      ...(categoryFlags ? { categoryFlags } : {}),
      sprites: [...this.sprites.values()].map((s) => this.serializeSprite(s)),
      // Z-order as character ids, bottom to top (topmost last).
      zOrder: this.stageRenderer
        .drawOrder()
        .map((model) => this.findSpriteByModel(model)?.characterId ?? null)
        .filter(Boolean),
      audioVolume: this.audioVolume,
      // Perspective guides + auto-size settings (editor only; exports bake
      // the resulting sizes into fw/fh).
      perspective: this.perspective ? JSON.parse(JSON.stringify(this.perspective)) : undefined,
    };
  }

  /** Re-apply a saved z-order (array of character ids) to the current stage. */
  applyZOrder(savedOrder) {
    if (!Array.isArray(savedOrder)) return;
    const byCharacter = new Map([...this.sprites.values()].map((s) => [s.characterId, s.model]));
    const ordered = [];
    const seen = new Set();
    for (const characterId of savedOrder) {
      const model = byCharacter.get(characterId);
      if (model && !seen.has(characterId)) {
        seen.add(characterId);
        ordered.push(model);
      }
    }
    // Append any sprites not mentioned (e.g. older saves without a z-order).
    for (const s of this.sprites.values()) {
      if (!seen.has(s.characterId)) ordered.push(s.model);
    }
    this.stageRenderer.setDrawOrder(ordered);
  }

  /**
   * In:   none.
   * Out:  sprite ids in draw order, bottom to top (topmost last).
   * Why:  lets callers read the stacking without touching SpineModels.
   */
  spriteDrawOrder() {
    return this.stageRenderer.drawOrder().map((model) => this.findSpriteByModel(model)?.id ?? null);
  }

  /**
   * In:   spriteId.
   * Out:  none; the sprite draws on top of its own layer. Unknown ids: no-op.
   * Why:  a dragged sprite comes to the front, but never above higher layers.
   */
  bringSpriteToFront(spriteId) {
    const sprite = this.sprites.get(spriteId);
    if (sprite) this.stageRenderer.bringToFront(sprite.model);
  }

  /**
   * In:   spriteIds, bottom to top (as `spriteDrawOrder()` returns them); unknown ids are dropped.
   * Out:  true when applied. If the known ids do not name every sprite exactly once (partial list,
   *       duplicates), nothing changes and it returns false (StageRenderer.setDrawOrder's rule).
   * Why:  inverse of `spriteDrawOrder()`, so callers re-stack without touching SpineModels.
   *       Does not regroup layers or persist the stage; the caller does either if needed.
   */
  setSpriteDrawOrder(spriteIds) {
    if (!Array.isArray(spriteIds)) return false;
    const models = spriteIds.map((id) => this.sprites.get(id)?.model).filter(Boolean);
    this.stageRenderer.setDrawOrder(models);
    // setDrawOrder silently rejects anything but a full permutation; compare to learn which.
    const after = this.stageRenderer.drawOrder();
    return after.length === models.length && after.every((m, i) => m === models[i]);
  }

  persistStage() {
    if (!this.persist) return;
    const state = this.captureStage();
    try {
      localStorage.setItem(STAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn("cannot persist stage:", err);
    }
    // Let the owner (the editor's scene manager) keep its record in sync.
    if (this.onPersist) {
      try {
        this.onPersist(state);
      } catch (err) {
        console.warn("onPersist failed:", err);
      }
    }
  }

  /** Recreate the saved stage on boot. Returns true if anything was restored. */
  restoreStage() {
    let saved = null;
    try {
      const raw = localStorage.getItem(STAGE_KEY);
      if (raw) saved = JSON.parse(raw);
    } catch (err) {
      console.warn("cannot restore stage:", err);
    }
    if (!saved || !Array.isArray(saved.sprites) || !saved.sprites.length) return false;

    if (typeof saved.audioVolume === "number") this.audioVolume = saved.audioVolume;

    this._restoreGroups(saved);

    let added = false;
    for (const entry of saved.sprites) {
      if (this.sprites.size >= MAX_SPRITES) break;
      if (!entry || !entry.characterId) continue;
      const sprite = this.addSprite(entry.characterId, { activate: false, settings: entry });
      if (sprite) added = true;
    }
    if (added) {
      const wanted = saved.active
        ? [...this.sprites.values()].find((s) => s.characterId === saved.active)
        : null;
      const target = wanted ?? this.sprites.values().next().value;
      if (target) this.activateSprite(target.id);
      // Restore the within-layer (last-moved) order, then group by layer.
      this.applyZOrder(saved.zOrder);
      this.stageRenderer.applyLayerOrder(this.layers.map((l) => l.id));
      this.persistStage();
    }
    return added;
  }

  /** Clear the stage without changing the background or layers. */
  resetStage() {
    for (const id of [...this.sprites.keys()]) this.removeSprite(id);
  }

  /* ------------------------------------------------------------------ *
   * Background (colour / device image, persisted across reloads)
   * ------------------------------------------------------------------ */

  /** In: none; reads the current background state. Out: none.
   * Why: update CSS and the optional GL pass from the same image/video source.
   * Side effects: may replace the DOM video; emits bgChanged and persists the setting. */
  applyBackground() {
    const url = this.bgMode === "image" ? this.bgImageUrl : null;
    if (url && this.bgIsVideo) this._ensureBgVideo(url);
    else this._clearBgVideo();
    if (url && !this.bgIsVideo && this.bgAdjust) (this._painter ??= new BackdropPainter(this.stage)).set(url, this.bgAdjust, this.bgColor);
    else this._painter?.clear();
    const source = this._backdropSource();
    this.stageRenderer.setBackdrop(source.color, source.url, source.video, source.painter);
    this._showCssBackdrop(false);
    this.emit("bgChanged");
    this.persistBg();
  }

  /** In: none; reads the current background state (after applyBackground's DOM setup).
   * Out: { color (hex or null), url (plain still image or null), video, painter } with at
   *   most one source set. Why: the GL pass and the auto-match sampler must read the same. */
  _backdropSource() {
    const url = this.bgMode === "image" ? this.bgImageUrl : null;
    const adjusted = !!(url && !this.bgIsVideo && this.bgAdjust);
    return {
      color: url || this.bgMode === "transparent" ? null : this.bgColor,
      url: this.bgVideoEl || adjusted ? null : url,
      video: this.bgVideoEl,
      painter: adjusted ? this._painter : null,
    };
  }

  /** In: sprite ID. Out: Promise of { r, g, b } (0..255) the backdrop shows around the
   *   sprite's box (grown by SAMPLE_MARGIN, clamped to the stage), or null (unknown or
   *   unplaced sprite, transparent backdrop, media not ready). Why: B-037 auto-match reads
   *   the backdrop once, off the render loop. */
  async backdropColourAround(spriteId) {
    const sprite = this.sprites.get(spriteId);
    const rect = sprite ? this._spriteRect(sprite) : null;
    if (!rect) return null;
    const w = this.canvas.clientWidth || 1, h = this.canvas.clientHeight || 1;
    return backdropColourIn(this._backdropSource(), w, h, sampleArea(rect, w, h));
  }

  /** In: sprite ID. Out: Promise of true if the tint or grade changed.
   * Why: the editor's one-shot auto-match button (B-037) needs one call; nothing stays live.
   *   Like the tint control and setSpriteGrade, it does not check the sprite lock.
   * Side effects: on change re-applies the colour, emits settingsApplied and persists. */
  async autoMatchSprite(spriteId) {
    const colour = await this.backdropColourAround(spriteId);
    const sprite = this.sprites.get(spriteId);
    if (!colour || !sprite) return false;
    const { tint, grade } = matchLook(colour);
    const tintChanged = sprite.tint !== tint;
    sprite.tint = tint;
    if (this.setSpriteGrade(spriteId, grade)) return true; // applied the colour, emitted, persisted
    if (!tintChanged) return false;
    this.applySpriteColor(sprite);
    this.emit("settingsApplied", sprite);
    this.persistStage();
    return true;
  }

  /** In: true when the backdrop has been drawn in WebGL. Out: none.
   * Why: only one path may paint a translucent backdrop; keep the same video playing. */
  _showCssBackdrop(composited) {
    const style = this.stage.style;
    const url = this.bgMode === "image" ? this.bgImageUrl : null;
    const painted = this._painter?.canvas ?? null;
    const cssImage = url && !this.bgVideoEl && !painted;
    style.backgroundColor = composited || url || this.bgMode === "transparent" ? "transparent" : this.bgColor;
    style.backgroundImage = !composited && cssImage ? `url("${url}")` : "none";
    if (cssImage) {
      style.backgroundSize = "cover";
      style.backgroundPosition = "center";
      style.backgroundRepeat = "no-repeat";
    }
    if (this.bgVideoEl) this.bgVideoEl.style.visibility = composited ? "hidden" : "";
    if (painted) painted.style.visibility = composited ? "hidden" : "";
  }

  /** In: raw image adjustments (see backdrop-adjust.js) or null to reset.
   * Out: true if the normalised value changed.
   * Why: one entry point for the B-033 controls; the same values reach CSS, WebGL,
   *   scene saves and exports. Side effects: applyBackground (emits bgChanged, persists). */
  setBackdropAdjust(raw) {
    const next = normaliseBackdropAdjust(raw);
    if (JSON.stringify(next) === JSON.stringify(this.bgAdjust)) return false;
    this.bgAdjust = next;
    this.applyBackground();
    return true;
  }

  /** In: none. Out: { mode, color[, adjust] } as saved in scene state `bg`.
   * Why: scene records and persistence store the backdrop in one shape. */
  backgroundState() {
    const bg = { mode: this.bgMode, color: this.bgColor };
    if (this.bgAdjust) bg.adjust = JSON.parse(JSON.stringify(this.bgAdjust));
    return bg;
  }

  /** Create (or update) the muted looping <video> behind the canvas. */
  _ensureBgVideo(url) {
    let video = this.stage.querySelector("video.bg-video");
    if (!video) {
      video = document.createElement("video");
      video.className = "bg-video";
      video.muted = true;
      video.loop = true;
      video.playsInline = true;
      video.autoplay = true;
      this.stage.prepend(video); // before the canvas => painted underneath
    }
    if (video.getAttribute("src") !== url) {
      video.src = url;
      video.load();
      video.play().catch(() => {});
    }
    this.bgVideoEl = video;
  }

  /** Remove the background video element, if any. */
  _clearBgVideo() {
    const video = this.stage.querySelector("video.bg-video");
    if (video) {
      try {
        video.pause();
        video.removeAttribute("src");
        video.load();
      } catch (err) {
        console.warn("bg video teardown failed:", err);
      }
      video.remove();
    }
    this.bgVideoEl = null;
  }

  persistBg() {
    if (!this.persist) return;
    try {
      localStorage.setItem(BG_KEY, JSON.stringify(this.backgroundState()));
    } catch (err) {
      console.warn("cannot persist background:", err);
    }
  }

  restoreBg() {
    try {
      const raw = localStorage.getItem(BG_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        this.bgMode = saved.mode || "transparent";
        this.bgColor = saved.color || "#000000";
        this.bgAdjust = normaliseBackdropAdjust(saved.adjust);
      }
    } catch (err) {
      console.warn("cannot restore background:", err);
    }
    this.applyBackground();
    // Image/video blobs live in IndexedDB (localStorage is too small) — restore async.
    this.loadBgImageBlob(this.bgDbKey)
      .then((blob) => {
        if (!blob) {
          if (this.bgMode === "image") {
            this.bgMode = "transparent";
            this.applyBackground();
          }
          return;
        }
        if (this.bgImageUrl) URL.revokeObjectURL(this.bgImageUrl);
        this.bgImageBlob = blob;
        this.bgImageUrl = URL.createObjectURL(blob);
        this.bgIsVideo = blob.type.startsWith("video/");
        if (this.bgMode === "image") this.applyBackground();
      })
      .catch((err) => console.warn("cannot restore background image:", err));
  }

  openBgDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(BG_DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(BG_DB_STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async saveBgImage(blob, key = this.bgDbKey) {
    const db = await this.openBgDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(BG_DB_STORE, "readwrite");
      tx.objectStore(BG_DB_STORE).put(blob, key);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  }

  async loadBgImageBlob(key = this.bgDbKey) {
    const db = await this.openBgDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(BG_DB_STORE, "readonly");
      const req = tx.objectStore(BG_DB_STORE).get(key);
      req.onsuccess = () => resolve(req.result ?? null);
      req.onerror = () => reject(req.error);
    });
  }

  async deleteBgImage(key = this.bgDbKey) {
    const db = await this.openBgDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(BG_DB_STORE, "readwrite");
      tx.objectStore(BG_DB_STORE).delete(key);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  }

  applyBgImage(file) {
    if (this.bgImageUrl) URL.revokeObjectURL(this.bgImageUrl);
    this.bgImageBlob = file;
    this.bgImageUrl = URL.createObjectURL(file);
    this.bgIsVideo = !!(file && file.type && file.type.startsWith("video/"));
    this.bgMode = "image";
    this.applyBackground();
    this.saveBgImage(file, this.bgDbKey).catch((err) => console.warn("cannot save background image:", err));
    // Keep the legacy "current" key in sync so first-run migration (and the
    // wallpaper fallback) can always recover the last applied background.
    if (this.persist && this.bgDbKey !== BG_DB_KEY) {
      this.saveBgImage(file, BG_DB_KEY).catch((err) => console.warn("cannot save background image:", err));
    }
  }

  /**
   * Replace the whole controller state from a saved scene snapshot: sprites,
   * layers, audio volume and background. Used by the editor when switching
   * scenes and by the wallpaper entry point. The background image/video blob
   * is loaded from IndexedDB under `bgBlobKey` (defaults to this.bgDbKey).
   * @returns {Promise<number>} number of sprites restored
   */
  async applyState(state, opts = {}) {
    state = state || {};
    for (const s of [...this.sprites.values()]) this.removeSprite(s.id);

    // Perspective settings first (null for scenes saved before the feature),
    // so any save triggered while the rest loads carries this scene's guides.
    this.perspective = state.perspective ? JSON.parse(JSON.stringify(state.perspective)) : null;

    // Background mode/colour first; the blob is applied async below.
    this.bgMode = state.bg?.mode || "transparent";
    this.bgColor = state.bg?.color || "#000000";
    this.bgAdjust = normaliseBackdropAdjust(state.bg?.adjust);
    if (this.bgImageUrl) {
      URL.revokeObjectURL(this.bgImageUrl);
      this.bgImageUrl = null;
    }
    this.bgImageBlob = null;
    this.bgIsVideo = false;
    if (state.bg?.file) {
      // Baked/static export: the background is a packaged file referenced by
      // URL (no IndexedDB, no blob) — used by exported wallpapers.
      this.bgImageUrl = state.bg.file;
      this.bgIsVideo = !!state.bg.video;
    } else if (opts.loadBgBlob !== false) {
      try {
        const blob = await this.loadBgImageBlob(opts.bgBlobKey || this.bgDbKey);
        if (blob) {
          this.bgImageBlob = blob;
          this.bgImageUrl = URL.createObjectURL(blob);
          this.bgIsVideo = blob.type.startsWith("video/");
          // Mirror into the legacy "current" key for first-run migration.
          if (this.persist && (opts.bgBlobKey || this.bgDbKey) !== BG_DB_KEY) {
            this.saveBgImage(blob, BG_DB_KEY).catch((err) => console.warn("cannot save background image:", err));
          }
        }
      } catch (err) {
        console.warn("cannot load scene background:", err);
      }
    }
    if (this.bgMode === "image" && !this.bgImageUrl) this.bgMode = "transparent";
    this.applyBackground();

    // Global audio volume.
    this.audioVolume = typeof state.audioVolume === "number" ? state.audioVolume : 1;

    this._restoreGroups(state);

    return this.restoreSprites(state);
  }

  /** In: saved scene state. Out: none; sets layers (one default layer for old saves), category flags,
   *   and clears the view-only target.
   * Why: one restore path for boot and scene switches; viewOnly is editor-only and never carried over.
   * Side effects: emits elementFlagsChanged(null) when a view-only target was cleared. */
  _restoreGroups(state) {
    this.layers = normaliseLayers(state.layers);
    this.categoryFlags = normaliseCategoryFlags(state.categoryFlags);
    if (this._viewOnly) {
      this._viewOnly = null;
      this.emit("elementFlagsChanged", null);
    }
  }

  /** Populate an empty stage from a snapshot without changing its backdrop or layers. */
  restoreSprites(state) {
    let added = 0;
    for (const entry of state.sprites || []) {
      if (this.sprites.size >= MAX_SPRITES) break;
      if (!entry || !entry.characterId) continue;
      const sprite = this.addSprite(entry.characterId, { activate: false, settings: entry });
      if (sprite) added++;
    }
    if (added) {
      const wanted = state.active
        ? [...this.sprites.values()].find((s) => s.characterId === state.active)
        : null;
      const target = wanted ?? this.sprites.values().next().value;
      if (target) this.activateSprite(target.id);
      this.applyZOrder(state.zOrder);
      this.stageRenderer.applyLayerOrder(this.layers.map((l) => l.id));
    }
    this.persistStage();
    return added;
  }

  /**
   * In:   none.
   * Out:  none; resizes the renderers to the canvas and re-lays out every sprite.
   * Why:  call after the canvas size or a sprite's layoutConfig changed.
   */
  relayout() {
    this._painter?.resize();
    this.stageRenderer.resize();
  }

  /**
   * In:   none.
   * Out:  none; draws one frame synchronously.
   * Why:  tests and screenshots read the canvas right after this.
   */
  renderOnce() {
    this.stageRenderer.renderOnce();
  }

  /**
   * In:   none.
   * Out:  { w, h, drawn, total } (drawn = non-transparent pixels), or null before GL exists.
   * Why:  tests and screenshots check that something is on the stage.
   */
  canvasPixels() {
    return this.stageRenderer.canvasPixels();
  }

  /**
   * In:   none.
   * Out:  number that changes when any pixel changes, or null before GL exists.
   * Why:  tests and screenshots detect animation between two frames.
   */
  pixelSignature() {
    return this.stageRenderer.pixelSignature();
  }
}
