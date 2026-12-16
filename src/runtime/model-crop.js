/**
 * model-crop.js: a Spine model's crop rectangle (B-078): geometry and the GL clip pass.
 *
 * INDEX
 *   croppedBounds   setup-pose bounds limited to the crop rectangle
 *   cropContains    is a world point inside the crop
 *   clipToCrop      clip a convex world polygon to the crop (Sutherland-Hodgman)
 *   CropMask        lazily created GL pass that limits the next draws to a stage quad
 *     begin         write the quad into the depth buffer and test the model against it
 *     end           restore the default depth state
 *     dispose       release the program and buffer
 *
 * NOTES
 *   The crop is { x, y, width, height } in skeleton world units (y up), see
 *   companion-format.js NOTES. Drawing is clipped with the depth buffer, not the
 *   scissor test, because a rotated sprite turns the crop into a rotated quad:
 *   depth is cleared to 0, the quad writes depth 1 (colour writes off), then the
 *   model draws with depthRange(0.5, 0.5) and depthFunc LESS, so only fragments
 *   inside the quad pass. Antialiased (multisampled) stages get smooth edges.
 *   The stage context's default `depth: true` is used; the blend compositor's
 *   offscreen target carries its own depth attachment for blended sprites.
 */

const VERTEX = `
attribute vec2 a_position;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
}`;

const FRAGMENT = `
precision mediump float;
void main() {
  gl_FragColor = vec4(0.0);
}`;

/**
 * In:   setup-pose bounds { x, y, w, h }, crop { x, y, width, height } or null.
 * Out:  bounds for fitting and selection: their overlap with the crop; the crop itself when
 *       they do not overlap; the bounds unchanged without a crop.
 * Why:  the model is sized and selected by what it can draw (B-078); a crop larger than the
 *       artwork must not make the sprite's box larger than its artwork.
 */
export function croppedBounds(bounds, crop) {
  if (!crop) return bounds;
  const left = Math.max(bounds.x, crop.x), right = Math.min(bounds.x + bounds.w, crop.x + crop.width);
  const bottom = Math.max(bounds.y, crop.y), top = Math.min(bounds.y + bounds.h, crop.y + crop.height);
  if (right > left && top > bottom) return { x: left, y: bottom, w: right - left, h: top - bottom };
  return { x: crop.x, y: crop.y, w: crop.width, h: crop.height };
}

/** In: crop (or null) and a world point. Out: true when there is no crop or the point is inside it.
 * Why: every hit test of a cropped model ignores points outside the crop. */
export function cropContains(crop, wx, wy) {
  return !crop || (wx >= crop.x && wx <= crop.x + crop.width && wy >= crop.y && wy <= crop.y + crop.height);
}

/**
 * In:   flat world polygon [x, y, ...] (convex, any winding), vertex count, crop.
 * Out:  { points: Float32Array, count } of the part inside the crop (count 0 when none).
 * Why:  box selection of parts on a cropped model only counts the box area inside the crop;
 *       the box is a convex quad in world space (rotation/mirror), so clipping stays convex.
 */
export function clipToCrop(points, count, crop) {
  let poly = Array.from(points.slice(0, count * 2));
  // Distance inside each crop edge (>= 0 is inside): left, right, bottom, top.
  const sides = [
    (x) => x - crop.x,
    (x) => crop.x + crop.width - x,
    (_x, y) => y - crop.y,
    (_x, y) => crop.y + crop.height - y,
  ];
  for (const side of sides) {
    const out = [];
    const n = poly.length / 2;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const ax = poly[i * 2], ay = poly[i * 2 + 1], bx = poly[j * 2], by = poly[j * 2 + 1];
      const da = side(ax, ay), db = side(bx, by);
      if (da >= 0) out.push(ax, ay);
      if ((da >= 0) !== (db >= 0)) {
        const t = da / (da - db);
        out.push(ax + (bx - ax) * t, ay + (by - ay) * t);
      }
    }
    poly = out;
    if (!poly.length) break;
  }
  return { points: Float32Array.from(poly), count: poly.length / 2 };
}

export class CropMask {
  /** In: stage WebGL context. Out: compiled pass. Why: created only when a cropped model first draws.
   * Side effects / errors: compiles shaders; throws on failure (the stage then draws uncropped). */
  constructor(gl) {
    this.gl = gl;
    const program = gl.createProgram();
    for (const [kind, src] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    this.program = program;
    this.position = gl.getAttribLocation(program, "a_position");
    this.buffer = gl.createBuffer();
  }

  /**
   * In:   quad: Float32Array(8) of the crop corners in clip space (x, y in -1..1), in
   *       outline order (a triangle fan).
   * Out:  none; the bound framebuffer's depth holds the mask and the depth test is on, so
   *       the following draws only land inside the quad.
   * Why:  works for any rotation and mirror (unlike scissor); one depth clear and one quad.
   */
  begin(quad) {
    const gl = this.gl;
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.clearDepth(0);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.colorMask(false, false, false, false);
    gl.depthFunc(gl.ALWAYS);
    gl.depthRange(1, 1);
    gl.useProgram(this.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(this.position);
    gl.vertexAttribPointer(this.position, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLE_FAN, 0, 4);
    gl.disableVertexAttribArray(this.position);
    gl.colorMask(true, true, true, true);
    gl.depthMask(false);
    gl.depthFunc(gl.LESS);
    gl.depthRange(0.5, 0.5);
  }

  /** In: none. Out: none. Why: later draws (other sprites, passes) run without a depth test,
   *   as before; the depth defaults are restored. */
  end() {
    const gl = this.gl;
    gl.depthRange(0, 1);
    gl.depthMask(true);
    gl.clearDepth(1);
    gl.disable(gl.DEPTH_TEST);
  }

  /** In: none. Out: none. Why: free GL objects when the stage is disposed. */
  dispose() {
    this.gl.deleteBuffer(this.buffer);
    this.gl.deleteProgram(this.program);
  }
}
