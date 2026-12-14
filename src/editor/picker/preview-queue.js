/**
 * preview-queue.js: serial thumbnail jobs shared by the picker's previewers.
 * The latest viewport replaces waiting jobs; the in-flight render finishes and
 * is cached, even if the picker has moved on. Subclasses supply `_renderOne`.
 */
export class PreviewQueue {
  /** In: onThumbnail(id, url|null), called once per finished job.
   * Out: an idle queue with an empty cache.
   * Why: one queue per renderer keeps renders strictly one at a time. */
  constructor(onThumbnail) {
    this.onThumbnail = onThumbnail;
    this.cache = new Map(); // id -> URL (or null for a failed render)
    this.queue = [];
    this.active = null;
    this.running = false;
  }

  /** In: none. Out: waiting jobs plus the one in flight.
   * Why: tests check that off-screen cards are not queued. */
  get pendingCount() {
    return this.queue.length + Number(this.active !== null);
  }

  /** In: asset id. Out: cached URL, null (failed) or undefined (not rendered).
   * Why: the picker only observes cards that have no preview yet. */
  get(id) {
    return this.cache.get(id);
  }

  /** In: ids in priority order (nearest the viewport first).
   * Out: no return value; replaces the waiting jobs and starts draining.
   * Why: scrolling must re-rank work instead of piling up stale jobs. */
  setTargets(ids) {
    this.queue = [...new Set(ids)].filter((id) => id !== this.active && !this.cache.has(id));
    if (!this.running) void this.drain();
  }

  /** In: none. Out: no return value; empties queue and cache.
   * Why: drop old library previews, including the result of any in-flight job. */
  clear() {
    this.queue = [];
    this.cache.clear();
    this.active = null;
  }

  /** In: none. Out: Promise that settles when the queue is empty.
   * Why: renders run one by one; a render cleared mid-flight is discarded.
   * Side effects / errors: calls onThumbnail; render errors are logged, not thrown. */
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
