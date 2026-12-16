/**
 * scene-bubbles.js: the speech-bubble concern of SceneController (scene.js).
 *
 * Holds every SceneController method about speech bubbles: showing them on click or
 * action steps, "Position on stage", content and look settings, the bubble's own
 * eye/lock, the B-056 element list, hit test, stage placement and Edit-mode pinning.
 * `installSceneBubbles(SceneController)` copies these methods onto the controller's
 * prototype, so they are called exactly as before (`scene.setBubblePlace(...)`) and run
 * with `this` = the controller. `SceneBubbleMethods` is only the method holder; it is
 * never constructed. Drawing itself is `BubbleLayer` (speech-bubble.js); settings
 * normalisation is bubble-config.js.
 *
 * Controller state used here (initialised in the SceneController constructor):
 * `bubbles` (BubbleLayer, created on first use), `bubbleEditId`, `bubblesPinned`,
 * `bubbleFontBase`; per sprite `bubble`, `bubbleIndex`. Controller methods used:
 * `_spriteRect`, `spriteDrawOrder`, `persistStage`, `emit`; fields `applyHidden`, `layers`,
 * `categoryFlags`, `_viewOnly` (bubble group flags, B-089, resolved by group-flags.js).
 *
 * INDEX
 *   installSceneBubbles     copy the methods below onto SceneController.prototype
 *   SceneBubbleMethods      method holder (sections below)
 *     showSpriteBubble, _nextBubbleIndex, editSpriteBubble, stopBubbleEdit,
 *       bubbleKeys, bubbleBox, _bubbleLayer, _bubbleSource, _bubblePlaceFrom,
 *       setSpriteBubble, spriteBones          speech bubbles (click/step bubbles, positioning)
 *     setSpriteBubbleLook, setBubbleHidden, setBubbleLocked, _setBubbleFlag, bubbleElements,
 *       bubbleAtPoint, setBubblePlace, pinBubbleElements, _bubbleMovable, _bubbleShowable,
 *       _syncBubbleVisibility, _redrawBubble, _refreshPinnedBubbles, _showPinned
 *                                             bubble elements (B-056: look, eye/lock, hit test, pinning)
 */
import { normaliseBubble, withKeptBubbleFields, bubbleColour, bubbleOpacity, bubbleScale } from "./bubble-config.js";
import { BubbleLayer } from "./speech-bubble.js";
import { effectiveBubbleHidden, effectiveBubbleLocked } from "./group-flags.js";

/**
 * In:   target class (SceneController).
 * Out:  none.
 * Why:  splits the bubble concern out of scene.js while keeping the same methods on the
 *       same object; descriptors are copied as-is, so they stay non-enumerable like
 *       class methods and cost nothing extra per call.
 * Side effects: defines the SceneBubbleMethods methods on `target.prototype`.
 */
export function installSceneBubbles(target) {
  for (const name of Object.getOwnPropertyNames(SceneBubbleMethods.prototype)) {
    if (name === "constructor") continue;
    Object.defineProperty(target.prototype, name, Object.getOwnPropertyDescriptor(SceneBubbleMethods.prototype, name));
  }
}

/** Method holder for installSceneBubbles; `this` is always a SceneController. */
class SceneBubbleMethods {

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

  /** In: none. Out: the scene's BubbleLayer, created on first use.
   * Why: wallpapers without bubbles never build the layer or load bubble fonts. */
  _bubbleLayer() {
    this.bubbles ??= new BubbleLayer(this.stage, { fontBase: this.bubbleFontBase });
    return this.bubbles;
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
   *       the bubble's own flags; `visible` = it may show (`_bubbleShowable`: own eye, Overlays
   *       eye/only, the sprite's own groups, with applyHidden); colour null = theme fill; place is a copy or null.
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
   *       locked bubbles (own or Overlays lock, B-089) are skipped. Only bubbles on screen count.
   * Why:  B-056 editor selection of bubble elements. "Topmost" follows the sprites' draw order.
   */
  bubbleAtPoint(x, y) {
    if (!this.bubbles) return null;
    const order = this.spriteDrawOrder();
    for (let i = order.length - 1; i >= 0; i--) {
      const sprite = this.sprites.get(order[i]);
      if (!this._bubbleMovable(sprite) || !this._bubbleShowable(sprite)) continue;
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

  /** In: sprite (or undefined). Out: true if it has a bubble and neither its own lock nor the
   *   Overlays category lock is on (B-089).
   * Why: the one rule for picking (bubbleAtPoint) and every write of `bubble.place`
   *   (setBubblePlace and the "Position on stage" drag): a locked bubble never moves (B-056). */
  _bubbleMovable(sprite) {
    return !!sprite?.bubble && !effectiveBubbleLocked(sprite, this.categoryFlags);
  }

  /** In: sprite. Out: true if its bubble may show: it has one and, with applyHidden,
   *   `effectiveBubbleHidden` does not hide it (own eye, Overlays eye and view-only, the
   *   sprite's own eye / layer / category; B-089).
   * Why: one visibility rule for clicks, pinning, the element list and hit tests (B-056). */
  _bubbleShowable(sprite) {
    if (!sprite?.bubble) return false;
    if (!this.applyHidden) return true;
    return !effectiveBubbleHidden(sprite, this.layers.find((l) => l.id === sprite.layer), this.categoryFlags, this._viewOnly);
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
}
