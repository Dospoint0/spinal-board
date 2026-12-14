/**
 * stage-backdrop.js: bridge the stage's CSS backdrop to the opt-in WebGL pass.
 * INDEX
 *   rgbFromHex        decode the scene's opaque backdrop colour
 *   StageBackdrop     track scene media and whether WebGL replaced the CSS path
 *     update          accept a new scene backdrop without eagerly loading media
 *     draw            match the CSS cover crop (or the adjusted painter canvas) and
 *                     switch paths only on success
 *     setComposited   tell the scene when to hide or restore the CSS backdrop
 */

/** In: scene colour. Out: normalised opaque RGB, or null for unsupported input.
 * Why: scene colours are hex strings; on invalid input leave the CSS path alone. */
function rgbFromHex(color) {
  if (typeof color !== "string" || !/^#[\da-f]{6}$/i.test(color)) return null;
  const value = Number.parseInt(color.slice(1), 16);
  return [(value >> 16) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

export class StageBackdrop {
  /** In: callback called when a successful GL draw replaces CSS (or switches back).
   * Out: transparent backdrop to start. Why: only the scene owns DOM styling. */
  constructor(onCompositionChanged) {
    this.onCompositionChanged = onCompositionChanged;
    this.composited = false;
    this.image = this.url = this.video = this.color = this.painter = null;
  }

  /** In: colour (hex or null), still-image URL, existing video element, or an adjusted-image
   *   painter ({ canvas, version }, B-033); at most one media source.
   * Out: none. Why: keep normal-only scenes on CSS and never open a second video stream. */
  update(color, url, video, painter = null) {
    this.color = rgbFromHex(color);
    if (this.url !== url) this.image = null;
    this.url = url;
    this.video = video;
    this.painter = painter;
    this.setComposited(false);
  }

  /** In: compositor and stage CSS dimensions. Out: none; may draw a colour or ready media.
   * Why: source UVs must match CSS background-size/object-fit cover, including centred crop. */
  draw(compositor, width, height) {
    if (this.color) {
      compositor.clearBackdrop(...this.color);
      this.setComposited(true);
      return;
    }
    const painter = this.painter;
    if (painter) {
      // Already stage-sized and placed (same pixels as the CSS path).
      const ok = painter.version > 0 && painter.canvas
        && compositor.drawBackdrop(painter.canvas, 1, 1, painter.version);
      this.setComposited(!!ok);
      return;
    }
    if (!this.video && this.url && !this.image) {
      this.image = new Image();
      this.image.src = this.url;
    }
    const video = this.video;
    const media = video || this.image;
    const w = video ? video.videoWidth : media?.naturalWidth;
    const h = video ? video.videoHeight : media?.naturalHeight;
    if (!w || !h || (video && video.readyState < 2)) {
      this.setComposited(false);
      return;
    }
    const u = Math.min(1, (width * h) / (height * w));
    const v = Math.min(1, (height * w) / (width * h));
    this.setComposited(compositor.drawBackdrop(media, u, v, video?.currentTime ?? null));
  }

  /** In: whether GL replaced the CSS/DOM backdrop. Out: none.
   * Why: suppress CSS only once a real replacement has drawn, and avoid per-frame DOM writes. */
  setComposited(active) {
    if (active === this.composited) return;
    this.composited = active;
    this.onCompositionChanged?.(active);
  }
}
