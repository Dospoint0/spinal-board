/**
 * previews.js: render picker card previews only for cards in or near the viewport.
 *
 * INDEX
 *   createPickerPreviews    build both previewers and the viewport scheduler
 *     observePreview        start watching one card that has no preview yet
 *     resetPickerPreviews   stop watching and drop all pending preview jobs
 *     schedulePickerPreviews  rank visible cards by distance and queue them (next frame)
 *     setCellThumbnail      put a finished preview (or the failed state) on its card
 *
 * NOTES
 *   The scroller (not the window) is observed. Initially only the first
 *   viewport and its overscan are queued; crossing new rows later replaces
 *   stale pending jobs.
 */
import { assetUrl } from "../../runtime/asset-source.js";
import { Thumbnailer } from "./thumbnailer.js";
import { CustomAssetThumbnailer } from "./custom-thumbnailer.js";

const PREVIEW_MARGIN = 160; // px, prefetch the next row or two while scrolling

/** In: { charactersById (live Map), gridCells (id -> card record Map, filled by
 *   the view), elements: { picker, pickerGrids } }.
 * Out: { thumbnailer, customThumbnailer, observePreview, resetPickerPreviews,
 *   schedulePickerPreviews, setCellThumbnail }.
 * Why: previews are expensive; this keeps the work to what the user can see. */
export function createPickerPreviews({ charactersById, gridCells, elements }) {
  const { picker, pickerGrids } = elements;
  const thumbnailer = new Thumbnailer(charactersById, setCellThumbnail);
  const customThumbnailer = new CustomAssetThumbnailer(charactersById, setCellThumbnail);

  let pickerPreviewFrame = 0;
  const pickerPreviewCandidates = new Set();
  const pickerPreviewObserver = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting) pickerPreviewCandidates.add(target);
      else pickerPreviewCandidates.delete(target);
    }
    schedulePickerPreviews();
  }, { root: pickerGrids, rootMargin: `${PREVIEW_MARGIN}px 0px` });

  /** In: card root element. Out: no return value.
   * Why: only cards still missing a preview are watched. */
  function observePreview(root) {
    pickerPreviewObserver.observe(root);
  }

  /** In: none. Out: no return value; empties both previewers' queues.
   * Why: a new view (folder, search, close) must not keep rendering old cards. */
  function resetPickerPreviews() {
    pickerPreviewObserver.disconnect();
    pickerPreviewObserver.takeRecords();
    pickerPreviewCandidates.clear();
    cancelAnimationFrame(pickerPreviewFrame);
    pickerPreviewFrame = 0;
    thumbnailer.setTargets([]);
    customThumbnailer.setTargets([]);
  }

  /** In: none. Out: no return value; queues work on the next animation frame.
   * Why: re-rank even if the observed overscan set didn't change: newly visible
   *   rows should jump ahead of rows that are only near the viewport. */
  function schedulePickerPreviews() {
    if (pickerPreviewFrame || picker.classList.contains("hidden")) return;
    pickerPreviewFrame = requestAnimationFrame(() => {
      pickerPreviewFrame = 0;
      const viewport = pickerGrids.getBoundingClientRect();
      const targets = [];
      for (const root of pickerPreviewCandidates) {
        const rect = root.getBoundingClientRect();
        const distance = Math.max(0, viewport.top - rect.bottom, rect.top - viewport.bottom);
        if (rect.height && distance <= PREVIEW_MARGIN) targets.push({ id: root.dataset.id, distance, top: rect.top, left: rect.left });
      }
      targets.sort((a, b) => a.distance - b.distance || a.top - b.top || a.left - b.left);
      thumbnailer.setTargets(targets.filter(({ id }) => gridCells.get(id).previews === thumbnailer).map(({ id }) => id));
      customThumbnailer.setTargets(targets.filter(({ id }) => gridCells.get(id).previews === customThumbnailer).map(({ id }) => id));
    });
  }

  /** In: asset id, preview URL (null when rendering failed).
   * Out: no return value; updates the card and stops watching it.
   * Why: both previewers report here; a card gets its preview only once. */
  function setCellThumbnail(id, url) {
    const cell = gridCells.get(id);
    if (!cell) return;
    pickerPreviewObserver.unobserve(cell.root);
    pickerPreviewCandidates.delete(cell.root);
    if (url == null) {
      cell.placeholder.classList.add("failed");
      cell.placeholder.textContent = "";
      return;
    }
    const img = document.createElement("img");
    img.alt = ""; // the asset name is already part of the card
    img.decoding = "async";
    img.addEventListener("load", () => cell.placeholder.remove(), { once: true });
    img.src = assetUrl(url);
    cell.root.querySelector(".picker-thumb").appendChild(img);
  }

  return { thumbnailer, customThumbnailer, observePreview, resetPickerPreviews, schedulePickerPreviews, setCellThumbnail };
}
