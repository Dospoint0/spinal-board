/** Serial thumbnail jobs. The latest viewport replaces waiting jobs; the
 * in-flight render finishes and is cached, even if the picker has moved on. */
export class PreviewQueue {
  constructor(onThumbnail) {
    this.onThumbnail = onThumbnail;
    this.cache = new Map(); // id -> URL (or null for a failed render)
    this.queue = [];
    this.active = null;
    this.running = false;
  }

  get pendingCount() {
    return this.queue.length + Number(this.active !== null);
  }

  get(id) {
    return this.cache.get(id);
  }

  setTargets(ids) {
    this.queue = [...new Set(ids)].filter((id) => id !== this.active && !this.cache.has(id));
    if (!this.running) void this.drain();
  }

  /** Drop old library previews, including the result of any in-flight job. */
  clear() {
    this.queue = [];
    this.cache.clear();
    this.active = null;
  }

  async drain() {
    this.running = true;
    try {
      while (this.queue.length) {
        const id = this.active = this.queue.shift();
        let url = null;
        try {
          url = await this._renderOne(id);
        } catch (err) {
          console.warn(`[Thumbnail] ${id}: ${err.message}`);
        }
        if (this.active !== id) continue; // cleared during the render
        this.cache.set(id, url);
        this.active = null;
        this.onThumbnail?.(id, url);
      }
    } finally {
      this.running = false;
    }
  }
}
