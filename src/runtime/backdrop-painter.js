/**
 * backdrop-painter.js: draw an adjusted backdrop image into one stage-sized canvas.
 *
 * INDEX
 *   BackdropPainter   owns the <canvas class="bg-image"> behind the stage canvas
 *     set             choose image URL, adjustments and surround colour; repaint
 *     resize          repaint at the stage's current size
 *     clear           remove the canvas and forget the image
 *     _bake           colour-adjusted copy of the source image (cached by colour key)
 *     _paint          fill the surround colour, then draw the placed image
 *
 * NOTES
 *   The same canvas is shown on the CSS path and uploaded on the WebGL blend path
 *   (stage-backdrop.js), so both paths show identical pixels. Placement maths match
 *   src/guides/backdrop-frame.js imageFrame (cover × scale, centre offset, rotation).
 *   Colour is baked once per colour change; moves, scale and turns only redraw.
 */
import { adjustColourKey } from "./backdrop-adjust.js";

export class BackdropPainter {
  /** In: stage element that holds the WebGL canvas. Out: an idle painter.
   * Why: created lazily; scenes without adjustments keep the CSS background image. */
  constructor(stageEl) {
    this.stage = stageEl;
    this.canvas = null;
    this.version = 0; // bumps on every paint; 0 = nothing drawn yet
    this.url = null;
    this.image = null;
    this.adjust = null;
    this.color = "#000000";
    this._baked = null;
    this._bakedKey = null;
  }

  /** In: image URL, normalised adjustments, surround colour, onPainted callback.
   * Out: none; loads the image when the URL changed and repaints once ready.
   * Why: the scene calls this whenever the background or its adjustments change. */
  set(url, adjust, color, onPainted) {
    this.adjust = adjust;
    this.color = color;
    this.onPainted = onPainted;
    if (!this.canvas) {
      this.canvas = document.createElement("canvas");
      this.canvas.className = "bg-image";
      // Functional positioning only (behind the stage canvas, never interactive).
      this.canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;z-index:0;pointer-events:none";
      this.stage.prepend(this.canvas);
    }
    if (url !== this.url) {
      this.url = url;
      this.image = null;
      this._baked = null;
      this._bakedKey = null;
      const image = new Image();
      image.onload = () => {
        if (this.url !== url) return;
        this.image = image;
        this.resize(true);
      };
      image.src = url;
      return;
    }
    this.resize(true);
  }

  /** In: force (repaint even at an unchanged size). Out: none.
   * Why: the scene calls this on every relayout (drags too); only a new stage size,
   *   pixel ratio or new settings need a repaint. */
  resize(force = false) {
    if (!this.canvas || !this.image) return;
    const w = this.stage.clientWidth || 1, h = this.stage.clientHeight || 1;
    const dpr = window.devicePixelRatio || 1;
    const size = `${w}x${h}@${dpr}`;
    if (!force && size === this._size) return;
    this._size = size;
    this._paint(w, h, dpr);
    this.version++;
    this.onPainted?.();
  }

  /** In: none. Out: none. Why: back to the plain CSS background (or none). */
  clear() {
    this.canvas?.remove();
    this.canvas = null;
    this.url = this.image = this._baked = this._bakedKey = null;
    this.version = 0;
  }

  /** In: none. Out: the source image, or a colour-adjusted canvas copy of it.
   * Why: per-pixel colour once per change keeps resizes and moves cheap.
   * Side effects / errors: reads image pixels (same-origin/blob URLs only). */
  _bake() {
    const key = adjustColourKey(this.adjust);
    if (!key) return this.image;
    if (this._bakedKey === key) return this._baked;
    const { naturalWidth: w, naturalHeight: h } = this.image;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    ctx.drawImage(this.image, 0, 0);
    const data = ctx.getImageData(0, 0, w, h);
    const { tint, brightness, rgb } = this.adjust;
    const t = Number.parseInt(tint.slice(1), 16);
    const k = [((t >> 16) / 255) * rgb.r * brightness, (((t >> 8) & 255) / 255) * rgb.g * brightness, ((t & 255) / 255) * rgb.b * brightness];
    const p = data.data;
    for (let i = 0; i < p.length; i += 4) {
      p[i] *= k[0]; // Uint8ClampedArray clamps and rounds
      p[i + 1] *= k[1];
      p[i + 2] *= k[2];
    }
    ctx.putImageData(data, 0, 0);
    this._baked = c;
    this._bakedKey = key;
    return c;
  }

  /** In: stage CSS size and device pixel ratio. Out: none; redraws the canvas.
   * Why: same placement as imageFrame so guides stay on image features. */
  _paint(w, h, dpr) {
    const c = this.canvas;
    c.width = Math.max(1, Math.round(w * dpr));
    c.height = Math.max(1, Math.round(h * dpr));
    const ctx = c.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = this.color;
    ctx.fillRect(0, 0, w, h);
    const src = this._bake();
    const iw = this.image.naturalWidth, ih = this.image.naturalHeight;
    const a = this.adjust;
    const s = Math.max(w / iw, h / ih) * a.scale;
    ctx.translate(w / 2 + a.x * w, h / 2 + a.y * h);
    ctx.rotate((a.rotation * Math.PI) / 180);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(src, (-iw * s) / 2, (-ih * s) / 2, iw * s, ih * s);
  }
}
