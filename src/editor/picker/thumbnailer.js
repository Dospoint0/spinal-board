/**
 * Thumbnailer — renders character preview images for the picker window.
 *
 * Each preview is a real render of the character's normal variant, produced
 * on a single shared hidden WebGL canvas using the same SpinePlayer pipeline
 * (load → fit → render → capture), then cached as a PNG data URL so opening
 * the picker again is instant.
 *
 * Jobs run sequentially (a single GL context is shared) and progressively —
 * the picker grid fills in as thumbnails complete. Failed characters are
 * cached as null so they are not retried.
 */
import { SpinePlayer } from "../../runtime/spine-player.js";
import { defaultVariant } from "../../runtime/scene.js";
import { PreviewQueue } from "./preview-queue.js";

const THUMB_W = 256;
const THUMB_H = 320;

export class Thumbnailer extends PreviewQueue {
  /** In: charactersById (live id -> character Map), onThumbnail(id, url|null).
   * Out: a queue that renders Spine previews.
   * Why: the Map is live, so a library switch needs no new instance. */
  constructor(charactersById, onThumbnail) {
    super(onThumbnail);
    this.charactersById = charactersById;
    this.canvas = null;
    this.player = null;
  }

  /** In: character id. Out: Promise<PNG data URL | null>.
   * Why: a real render of the default variant shows what will appear on stage;
   * uses only SpinePlayer's public `load`, `renderFrame`, `unload` (B-016). */
  async _renderOne(id) {
    // Loose Spine skeletons may not have a named "normal" variant.
    const char = this.charactersById.get(id);
    const entry = char?.variants?.[defaultVariant(char)];
    if (!entry) return null;
    this._ensureCanvas();
    try {
      await this.player.load(entry);
      this.player.renderFrame();
      return this.canvas.toDataURL("image/png");
    } finally {
      this.player.unload(); // stop loop + free textures for the next job
    }
  }

  /** In: none. Out: no return value; creates the shared canvas and player once.
   * Why: one WebGL context serves every preview. */
  _ensureCanvas() {
    if (this.canvas) return;
    this.canvas = document.createElement("canvas");
    this.canvas.width = THUMB_W;
    this.canvas.height = THUMB_H;
    this.canvas.style.width = `${THUMB_W}px`;
    this.canvas.style.height = `${THUMB_H}px`;
    // Hidden but laid out (fixed, off-screen) so clientWidth/Height are real.
    this.canvas.style.position = "fixed";
    this.canvas.style.left = "-10000px";
    this.canvas.style.top = "0";
    this.canvas.style.zIndex = "-1";
    document.body.appendChild(this.canvas);
    this.player = new SpinePlayer(this.canvas);
  }
}
