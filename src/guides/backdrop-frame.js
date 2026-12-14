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
 *   drawn at scale s with its top-left at canvas (ox, oy). Guide points are
 *   stored as (u, v) so they stay glued to the picture however the stage is
 *   resized.
 */

/** In: canvas size (px) and the backdrop image's natural size (px, > 0).
 * Out: frame { kind: "image", W, H, s, ox, oy } of the image covering the canvas.
 * Why: the backdrop is drawn with background-size: cover, so guides marked on
 *   the picture must follow the same scale and centring. */
export function imageFrame(canvasW, canvasH, imageW, imageH) {
  const s = Math.max(canvasW / imageW, canvasH / imageH);
  return { kind: "image", W: imageW, H: imageH, s, ox: (canvasW - imageW * s) / 2, oy: (canvasH - imageH * s) / 2 };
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
export const uvToCanvas = (p, f) => ({ x: p.u * f.W * f.s + f.ox, y: p.v * f.H * f.s + f.oy });

/** In: canvas px (x, y), frame f.
 * Out: { u, v } normalised to the frame.
 * Why: storing a point the user clicked so it survives stage resizes. */
export const canvasToUv = (x, y, f) => ({ u: (x - f.ox) / (f.s * f.W), v: (y - f.oy) / (f.s * f.H) });

/** In: point p { u, v }, frame f.
 * Out: { x, y } in frame px.
 * Why: the solver works in frame px (see perspective.js). */
export const uvToFrame = (p, f) => ({ x: p.u * f.W, y: p.v * f.H });

/** In: canvas px (x, y), frame f.
 * Out: { x, y } in frame px.
 * Why: asking the solved scale about a point on the canvas (feet, mouse). */
export const canvasToFrame = (x, y, f) => ({ x: (x - f.ox) / f.s, y: (y - f.oy) / f.s });

/** In: frame px (x, y), frame f.
 * Out: { x, y } in canvas px.
 * Why: drawing solver results (the horizon) that come back in frame px. */
export const frameToCanvas = (x, y, f) => ({ x: x * f.s + f.ox, y: y * f.s + f.oy });
