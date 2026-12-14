/**
 * backdrop-frame.js: the "frame" guides are marked on, and conversions
 * between its three coordinate systems.
 *
 * INDEX
 *   imageFrame      frame of a backdrop image drawn with background-size: cover
 *   stageFrame      frame of the bare canvas (colour backgrounds, image not ready)
 *   uvToCanvas      normalised frame point (u, v in 0..1) -> canvas px
 *   canvasToUv      canvas px -> normalised frame point
 *   uvToFrame       normalised frame point -> frame px (what the solver takes)
 *   canvasToFrame   canvas px -> frame px
 *   frameToCanvas   frame px -> canvas px
 *
 * NOTES
 *   A frame is { kind: "image"|"stage", W, H, s, ox, oy }: W x H frame px,
 *   drawn at scale s with its top-left at canvas (ox, oy) before rotation.
 *   A rotated image frame adds { cos, sin } (clockwise, about the image centre).
 *   Guide points are stored as (u, v) so they stay glued to the picture however
 *   the stage is resized or the backdrop is moved, scaled or turned.
 */

/** In: canvas size (px), the backdrop image's natural size (px, > 0) and optional
 *   placement { scale (× cover), x, y (centre offset, fractions of the canvas), rotation (deg) }.
 * Out: frame { kind: "image", W, H, s, ox, oy[, cos, sin] } of the placed image.
 * Why: guides marked on the picture must follow the same cover scale, centring and
 *   placement the runtime draws (B-033); defaults give the plain cover frame. */
export function imageFrame(canvasW, canvasH, imageW, imageH, place = null) {
  const s = Math.max(canvasW / imageW, canvasH / imageH) * (place?.scale ?? 1);
  const cx = canvasW / 2 + (place?.x ?? 0) * canvasW;
  const cy = canvasH / 2 + (place?.y ?? 0) * canvasH;
  const f = { kind: "image", W: imageW, H: imageH, s, ox: cx - (imageW * s) / 2, oy: cy - (imageH * s) / 2 };
  const turn = ((place?.rotation ?? 0) * Math.PI) / 180;
  if (turn) Object.assign(f, { cos: Math.cos(turn), sin: Math.sin(turn) });
  return f;
}

/** In: canvas size (px).
 * Out: frame { kind: "stage", W, H, s: 1, ox: 0, oy: 0 } equal to the canvas.
 * Why: without a (loaded) image, guides are fractions of the canvas itself. */
export function stageFrame(canvasW, canvasH) {
  return { kind: "stage", W: canvasW, H: canvasH, s: 1, ox: 0, oy: 0 };
}

/** In: point p { u, v }, frame f.
 * Out: { x, y } in canvas px.
 * Why: drawing stored guide points on the stage. */
export const uvToCanvas = (p, f) => (f.sin
  ? frameToCanvas(p.u * f.W, p.v * f.H, f)
  : { x: p.u * f.W * f.s + f.ox, y: p.v * f.H * f.s + f.oy });

/** In: canvas px (x, y), frame f.
 * Out: { u, v } normalised to the frame.
 * Why: storing a point the user clicked so it survives stage resizes. */
export function canvasToUv(x, y, f) {
  if (!f.sin) return { u: (x - f.ox) / (f.s * f.W), v: (y - f.oy) / (f.s * f.H) };
  const p = canvasToFrame(x, y, f);
  return { u: p.x / f.W, v: p.y / f.H };
}

/** In: point p { u, v }, frame f.
 * Out: { x, y } in frame px.
 * Why: the solver works in frame px (see perspective.js). */
export const uvToFrame = (p, f) => ({ x: p.u * f.W, y: p.v * f.H });

/** In: canvas px (x, y), frame f.
 * Out: { x, y } in frame px.
 * Why: asking the solved scale about a point on the canvas (feet, mouse). */
export function canvasToFrame(x, y, f) {
  if (!f.sin) return { x: (x - f.ox) / f.s, y: (y - f.oy) / f.s };
  const dx = x - (f.ox + (f.W * f.s) / 2), dy = y - (f.oy + (f.H * f.s) / 2);
  return { x: f.W / 2 + (dx * f.cos + dy * f.sin) / f.s, y: f.H / 2 + (dy * f.cos - dx * f.sin) / f.s };
}

/** In: frame px (x, y), frame f.
 * Out: { x, y } in canvas px.
 * Why: drawing solver results (the horizon) that come back in frame px. */
export function frameToCanvas(x, y, f) {
  if (!f.sin) return { x: x * f.s + f.ox, y: y * f.s + f.oy };
  const dx = (x - f.W / 2) * f.s, dy = (y - f.H / 2) * f.s;
  return { x: f.ox + (f.W * f.s) / 2 + dx * f.cos - dy * f.sin, y: f.oy + (f.H * f.s) / 2 + dx * f.sin + dy * f.cos };
}
