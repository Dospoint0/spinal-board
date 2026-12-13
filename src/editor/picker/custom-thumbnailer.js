/**
 * custom-thumbnailer.js: previews for image, GIF and video assets (best-effort).
 *
 * INDEX
 *   CustomAssetThumbnailer   PreviewQueue that draws one still per asset
 *     _ensureCanvas          create the shared off-screen canvas once
 *     _renderOne             draw one asset, letterboxed, and return a PNG URL
 *     _image                 load an image (null on error)
 *     _videoFrame            load a video and seek to an early frame (null on error)
 */
import { assetUrl } from "../../runtime/asset-source.js";
import { PreviewQueue } from "./preview-queue.js";

const THUMB_W = 256;
const THUMB_H = 320;

export class CustomAssetThumbnailer extends PreviewQueue {
  /** In: charactersById (live id -> asset Map), onThumbnail(id, url|null).
   * Out: a queue that renders media previews.
   * Why: media assets need no Spine player, only a 2D canvas. */
  constructor(charactersById, onThumbnail) {
    super(onThumbnail);
    this.charactersById = charactersById;
    this.canvas = null;
  }

  /** In: none. Out: the shared canvas, created on first use.
   * Why: one hidden canvas is reused for every preview. */
  _ensureCanvas() {
    if (this.canvas) return this.canvas;
    this.canvas = document.createElement("canvas");
    this.canvas.width = THUMB_W;
    this.canvas.height = THUMB_H;
    this.canvas.style.position = "fixed";
    this.canvas.style.left = "-10000px";
    this.canvas.style.top = "0";
    document.body.appendChild(this.canvas);
    return this.canvas;
  }

  /** In: asset id. Out: Promise<PNG data URL | null>.
   * Why: cards need a small still; failures leave the placeholder instead of throwing. */
  async _renderOne(id) {
    const c = this.charactersById.get(id);
    if (!c) return null;
    const canvas = this._ensureCanvas();
    const ctx = canvas.getContext("2d");
    try {
      const source = c.kind === "video" ? await this._videoFrame(c.url) : await this._image(c.url);
      if (!source) return null;
      const w = source.videoWidth || source.naturalWidth || 0;
      const h = source.videoHeight || source.naturalHeight || 0;
      if (!w || !h) return null;
      ctx.clearRect(0, 0, THUMB_W, THUMB_H);
      const scale = Math.min(THUMB_W / w, THUMB_H / h);
      const dw = w * scale;
      const dh = h * scale;
      ctx.drawImage(source, (THUMB_W - dw) / 2, (THUMB_H - dh) / 2, dw, dh);
      return canvas.toDataURL("image/png");
    } catch (err) {
      console.warn(`[CustomThumbnailer] ${id}: ${err.message}`);
      return null;
    }
  }

  /** In: asset path. Out: Promise<HTMLImageElement | null>.
   * Why: resolves through assetUrl so local (browser) libraries work too. */
  _image(url) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = assetUrl(url);
    });
  }

  /** In: asset path. Out: Promise<HTMLVideoElement showing an early frame | null>.
   * Why: frame 0 is often black, so seek a little in; time out after 4 s. */
  _videoFrame(url) {
    return new Promise((resolve) => {
      const v = document.createElement("video");
      v.muted = true;
      v.playsInline = true;
      v.preload = "auto";
      v.style.position = "fixed";
      v.style.left = "-9999px";
      v.style.width = "2px";
      v.style.height = "2px";
      let done = false;
      const finish = (val) => {
        if (done) return;
        done = true;
        try {
          v.pause();
          v.remove();
        } catch {}
        resolve(val);
      };
      v.addEventListener("error", () => finish(null));
      v.addEventListener("loadeddata", () => {
        try {
          v.currentTime = 0.1;
        } catch {}
      });
      v.addEventListener("seeked", () => finish(v), { once: true });
      v.addEventListener("loadedmetadata", () => {
        if (v.videoWidth) setTimeout(() => finish(v), 400);
      });
      document.body.appendChild(v);
      v.src = assetUrl(url);
      v.load();
      v.play().catch(() => {});
      setTimeout(() => finish(null), 4000);
    });
  }
}
