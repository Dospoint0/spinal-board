/**
 * contact-shadow.js: draw soft elliptical contact shadows on the stage (B-035).
 *
 * INDEX
 *   shadowEllipse   stage-px ellipse for a model's fitted placement and shadow settings
 *   ContactShadow   lazily created GL pass: one small quad per shadow
 *     draw          premultiplied black ellipse, source-over, under the sprite
 *     dispose       release the program and buffer
 *
 * NOTES
 *   The ellipse lies on the ground: it follows the feet (bottom centre of the fitted,
 *   rotated body), width × size, flattened 4:1, never rotated itself. Offset is a
 *   fraction of the body width toward `direction` degrees (0 = right, clockwise in
 *   stage px), reflected horizontally when the sprite is mirrored.
 */

const VERTEX = `
attribute vec2 a_position;
attribute vec2 a_local;
varying vec2 v_local;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
  v_local = a_local;
}`;

const FRAGMENT = `
precision mediump float;
varying vec2 v_local;
uniform float u_darkness;
uniform float u_softness;
void main() {
  float r = length(v_local);
  float a = u_darkness * (1.0 - smoothstep(1.0 - max(u_softness, 0.001), 1.0, r));
  gl_FragColor = vec4(0.0, 0.0, 0.0, a);
}`;

/** In: placement { x, y } (body centre, stage px), half extents hx, hy, rotation turn
 *   ({ cos, sin } or null), mirror flag, normalised shadow settings.
 * Out: { cx, cy, rx, ry } in stage px.
 * Why: pure geometry, shared by drawing and tests. */
export function shadowEllipse(placement, hx, hy, turn, mirror, shadow) {
  const cos = turn?.cos ?? 1, sin = turn?.sin ?? 0;
  // Feet = (0, hy) from the centre, turned clockwise with the body.
  let cx = placement.x - hy * sin, cy = placement.y + hy * cos;
  const angle = (shadow.direction * Math.PI) / 180;
  const dist = shadow.offset * 2 * hx;
  cx += (mirror ? -1 : 1) * Math.cos(angle) * dist;
  cy += Math.sin(angle) * dist;
  const rx = hx * shadow.size;
  return { cx, cy, rx, ry: rx / 4 };
}

export class ContactShadow {
  /** In: stage WebGL context. Out: compiled pass. Why: created only when a shadow first draws.
   * Side effects / errors: compiles shaders; throws on failure (the stage then skips shadows). */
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
    this.local = gl.getAttribLocation(program, "a_local");
    this.darkness = gl.getUniformLocation(program, "u_darkness");
    this.softness = gl.getUniformLocation(program, "u_softness");
    this.buffer = gl.createBuffer();
    this.data = new Float32Array(16); // 4 vertices × (clip x, y, local x, y)
  }

  /** In: ellipse { cx, cy, rx, ry } in stage px, stage CSS size, settings { darkness, softness }.
   * Out: none; blends the shadow into the bound framebuffer.
   * Why: one quad per shadow keeps the cost proportional to the shadow size. */
  draw(e, cssW, cssH, shadow) {
    const gl = this.gl, d = this.data;
    const corners = [[-1, -1], [1, -1], [-1, 1], [1, 1]];
    corners.forEach(([lx, ly], i) => {
      d[i * 4] = ((e.cx + lx * e.rx) / cssW) * 2 - 1;
      d[i * 4 + 1] = 1 - ((e.cy + ly * e.ry) / cssH) * 2;
      d[i * 4 + 2] = lx;
      d[i * 4 + 3] = ly;
    });
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.useProgram(this.program);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(this.position);
    gl.vertexAttribPointer(this.position, 2, gl.FLOAT, false, 16, 0);
    gl.enableVertexAttribArray(this.local);
    gl.vertexAttribPointer(this.local, 2, gl.FLOAT, false, 16, 8);
    gl.uniform1f(this.darkness, shadow.darkness);
    gl.uniform1f(this.softness, shadow.softness);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); // premultiplied source-over
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(this.position);
    gl.disableVertexAttribArray(this.local);
  }

  /** In: none. Out: none. Why: free GL objects when the stage is disposed. */
  dispose() {
    this.gl.deleteBuffer(this.buffer);
    this.gl.deleteProgram(this.program);
  }
}
