/**
 * backdrop-sample.js: average colour a stage backdrop shows inside a stage area (B-037).
 *
 * INDEX
 *   SAMPLE_MARGIN      fraction a sprite box grows on each side before sampling
 *   sampleArea         sprite box grown by the margin and clamped to the stage
 *   backdropColourIn   draw the backdrop area at low resolution and average it
 *   drawBackdrop       internal: paint the colour, the adjusted painter canvas or cover media
 *   loadImage          internal: decoded still image for a backdrop URL, or null
 *
 * NOTES
 *   Input is the same source the stage gets (StageBackdrop.update): { color, url, video,
 *   painter }. Cover placement matches src/guides/backdrop-frame.js imageFrame (runtime
 *   keeps no dependency on src/guides, like backdrop-painter.js); the
 *   adjusted painter canvas is already placed and colour-baked. Runs once per call into a
 *   throwaway canvas: never touches the render loop, the CSS backdrop or the GL pass.
 */
import { averageColour } from "./colour-match.js";

/** PROVISIONAL: owner may tune. Sample box = sprite box grown by this × its size per side. */
export const SAMPLE_MARGIN = 0.25;
const SAMPLE_MAX_PX = 64; // longest side of the readback; the average needs no detail

/** In: sprite box { left, top, right, bottom } and stage size, all in stage CSS px.
 * Out: the grown box clamped to the stage, or null when nothing of it is on stage.
 * Why: auto-match wants the backdrop around the sprite, not only behind it. */
export function sampleArea(rect, stageW, stageH, margin = SAMPLE_MARGIN) {
  const mx = (rect.right - rect.left) * margin, my = (rect.bottom - rect.top) * margin;
  const left = Math.max(0, rect.left - mx), right = Math.min(stageW, rect.right + mx);
  const top = Math.max(0, rect.top - my), bottom = Math.min(stageH, rect.bottom + my);
  return right > left && bottom > top ? { left, top, right, bottom } : null;
}

/** In: backdrop source { color, url, video, painter }, stage CSS size, area (see sampleArea).
 * Out: Promise of { r, g, b } (0..255), or null for no area, a transparent backdrop or
 *   media that is not ready (unloaded painter/video, undecodable image).
 * Why: one-shot read of what the backdrop shows there, whichever path paints it. */
export async function backdropColourIn(source, stageW, stageH, area) {
  if (!area) return null;
  const image = !source.color && !source.painter && !source.video && source.url ? await loadImage(source.url) : null;
  const aw = area.right - area.left, ah = area.bottom - area.top;
  const k = Math.min(1, SAMPLE_MAX_PX / Math.max(aw, ah));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(aw * k));
  c.height = Math.max(1, Math.round(ah * k));
  const ctx = c.getContext("2d", { willReadFrequently: true });
  const sx = c.width / aw, sy = c.height / ah;
  ctx.setTransform(sx, 0, 0, sy, -area.left * sx, -area.top * sy); // stage px -> sample px
  if (!drawBackdrop(ctx, source, image, stageW, stageH)) return null;
  return averageColour(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height);
}

/** In: 2D context in stage px, backdrop source, decoded still image (or null), stage size.
 * Out: true if something was drawn. Why: mirror the stage's own precedence: colour, then
 *   adjusted painter canvas, then video frame, then plain still image (cover, centred). */
function drawBackdrop(ctx, source, image, stageW, stageH) {
  if (source.color) {
    ctx.fillStyle = source.color;
    ctx.fillRect(0, 0, stageW, stageH);
    return true;
  }
  if (source.painter) {
    if (!(source.painter.version > 0 && source.painter.canvas)) return false;
    ctx.drawImage(source.painter.canvas, 0, 0, stageW, stageH);
    return true;
  }
  const video = source.video;
  const media = video ? (video.readyState >= 2 ? video : null) : image;
  const mw = video ? video.videoWidth : image?.naturalWidth, mh = video ? video.videoHeight : image?.naturalHeight;
  if (!media || !mw || !mh) return false;
  // CSS background-size / object-fit: cover, centred (= imageFrame without placement).
  const s = Math.max(stageW / mw, stageH / mh);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(media, (stageW - mw * s) / 2, (stageH - mh * s) / 2, mw * s, mh * s);
  return true;
}

/** In: image URL (same-origin or blob). Out: Promise of a decoded HTMLImageElement, or null.
 * Why: the plain CSS backdrop keeps no decoded image the runtime could read. */
async function loadImage(url) {
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    return image;
  } catch {
    return null;
  }
}
