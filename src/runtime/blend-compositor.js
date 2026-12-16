/**
 * blend-compositor.js: composite whole sprites into an existing WebGL stage.
 * INDEX
 *   BLEND_MODE_INDEX / blendMode   persisted mode names and shader selectors
 *   makeProgram / makeTexture     initialise the stage pass resources
 *   BlendCompositor               reusable layer and accumulated stage textures
 *     prepare                     allocate texture (and crop-mask depth, B-078) storage only at a new size
 *     beginSprite / endSprite     isolate a sprite's slot draws, then blend it
 *     drawBackdrop / clearBackdrop draw the selected stage backdrop
 *     resetBackdrop               forget pixels of a replaced backdrop source
 *     _draw                       shared fullscreen shader pass
 *     dispose                     release context-owned resources
 */

// Shader mode 0 copies the backdrop; 4 is plain source-over (Normal with an effect such as haze).
const BLEND_MODE_INDEX = new Map([["normal", 4], ["multiply", 1], ["screen", 2], ["additive", 3]]);

/** In: saved or edited mode name. Out: canonical string, or null for an unknown value.
 * Why: old scenes and invalid data are safe to render through the Normal path. */
export function blendMode(value) {
  return BLEND_MODE_INDEX.has(value) ? value : null;
}

const VERTEX = `
attribute vec2 a_position;
varying vec2 v_uv;
void main() {
  gl_Position = vec4(a_position, 0.0, 1.0);
  v_uv = (a_position + 1.0) * 0.5;
}`;

const FRAGMENT = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v_uv;
uniform sampler2D u_source;
uniform sampler2D u_destination;
uniform int u_mode;
uniform vec2 u_cover;
uniform vec4 u_haze;
void main() {
  if (u_mode == 0) {
    vec2 uv = (vec2(v_uv.x, 1.0 - v_uv.y) - 0.5) * u_cover + 0.5;
    gl_FragColor = texture2D(u_source, uv);
    return;
  }
  vec4 s = texture2D(u_source, v_uv);
  vec4 d = texture2D(u_destination, v_uv);
  // Depth haze (premultiplied): fade the sprite's colour toward the haze colour.
  s.rgb = mix(s.rgb, u_haze.rgb * s.a, u_haze.a);
  // Inputs are premultiplied. Compute the overlap term without dividing by alpha.
  vec3 overlap = s.rgb * d.rgb;
  if (u_mode == 4) overlap = s.rgb * d.a;
  if (u_mode == 2) overlap = s.rgb * d.a + d.rgb * s.a - overlap;
  if (u_mode == 3) overlap = min(vec3(s.a * d.a), s.rgb * d.a + d.rgb * s.a);
  gl_FragColor = vec4(s.rgb * (1.0 - d.a) + d.rgb * (1.0 - s.a) + overlap,
                     s.a + d.a * (1.0 - s.a));
}`;

/** In: stage WebGL context. Out: linked compositor program.
 * Why: stage compositing must not depend on the current model's Spine version.
 * Side effects / errors: compiles shaders; throws on failure. */
function makeProgram(gl) {
  const program = gl.createProgram();
  if (!program) throw new Error("Cannot allocate the blend program");
  const shaders = [];
  try {
    for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(kind);
      if (!shader) throw new Error("Cannot allocate a blend shader");
      shaders.push(shader);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    return program;
  } catch (error) {
    gl.deleteProgram(program);
    throw error;
  } finally {
    for (const shader of shaders) gl.deleteShader(shader);
  }
}

/** In: stage WebGL context and sampling filter. Out: bound, storage-free 2D texture.
 * Why: clamp edge sampling and avoid mipmaps for non-power-of-two stage sizes. */
function makeTexture(gl, filter) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return texture;
}

export class BlendCompositor {
  /** In: stage WebGL context. Out: an initially unsized compositor.
   * Why: allocate compositor objects only when the first blended model can draw. */
  constructor(gl) {
    this.gl = gl;
    this.program = makeProgram(gl);
    this.position = gl.getAttribLocation(this.program, "a_position");
    this.mode = gl.getUniformLocation(this.program, "u_mode");
    this.cover = gl.getUniformLocation(this.program, "u_cover");
    this.haze = gl.getUniformLocation(this.program, "u_haze");
    this.vertices = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vertices);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.activeTexture(gl.TEXTURE0);
    this.layer = makeTexture(gl, gl.NEAREST);
    this.destination = makeTexture(gl, gl.NEAREST);
    this.backdrop = makeTexture(gl, gl.LINEAR);
    this.framebuffer = gl.createFramebuffer();
    // Depth for the crop mask (B-078) of a cropped sprite drawn through the compositor.
    this.depth = gl.createRenderbuffer();
    gl.useProgram(this.program);
    gl.uniform1i(gl.getUniformLocation(this.program, "u_source"), 0);
    gl.uniform1i(gl.getUniformLocation(this.program, "u_destination"), 1);
    this.width = this.height = 0;
    this.ready = false;
    this.media = null;
    this.mediaTime = null;
  }

  /** In: none; reads the stage drawing buffer size. Out: true if layer can draw.
   * Why: reuse texture storage for all sprites and frames at a given size. */
  prepare() {
    const gl = this.gl, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    if (w === this.width && h === this.height) return this.ready;
    this.width = w;
    this.height = h;
    if (!w || !h || !this.framebuffer || !this.layer || !this.destination) return this.ready = false;
    gl.activeTexture(gl.TEXTURE0);
    for (const texture of [this.layer, this.destination]) {
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.layer, 0);
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depth);
    this.ready = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return this.ready;
  }

  /** In: none. Out: a cleared sprite target bound for subsequent draws.
   * Why: preserve the model's own slot blending without compositing each slot on the scene. */
  beginSprite() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.framebuffer);
    gl.viewport(0, 0, this.width, this.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /** In: blend mode and optional haze [r, g, b, amount] (0..1 each).
   * Out: stage default framebuffer bound with the layer blended into it.
   * Why: sampling a copy avoids a WebGL feedback loop with the accumulated pixels. */
  endSprite(mode, haze = null) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.destination);
    gl.copyTexSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 0, 0, this.width, this.height);
    gl.useProgram(this.program);
    if (haze) gl.uniform4f(this.haze, haze[0], haze[1], haze[2], haze[3]);
    else gl.uniform4f(this.haze, 0, 0, 0, 0);
    this._draw(this.layer, BLEND_MODE_INDEX.get(mode));
  }

  /** In: ready image/video, cover UV scales and video time (null for an image).
   * Out: true if the backdrop was drawn, false if upload is unavailable.
   * Why: still images upload once and video only uploads when it advances. */
  drawBackdrop(media, u, v, time) {
    const gl = this.gl;
    if (this.media !== media || this.mediaTime !== time) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.backdrop);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      try {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, media);
      } catch {
        return false;
      } finally {
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      }
      if (gl.getError() !== gl.NO_ERROR) return false;
      this.media = media;
      this.mediaTime = time;
    }
    this._draw(this.backdrop, 0, u, v);
    return true;
  }

  /** In: none. Out: none; the next backdrop draw re-uploads its source.
   * Why: a video element keeps its identity when its src changes, so time alone can collide. */
  resetBackdrop() {
    this.media = null;
    this.mediaTime = null;
  }

  /** In: opaque backdrop RGB components (0..1). Out: the canvas cleared to that color.
   * Why: a solid backdrop needs no fullscreen texture draw. */
  clearBackdrop(r, g, b) {
    const gl = this.gl;
    gl.clearColor(r, g, b, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /** In: source texture, shader mode and cover UV scales. Out: fullscreen stage draw.
   * Why: one pass serves both backdrop and blend; restores the blend-enable state for Spine. */
  _draw(texture, mode, u = 1, v = 1) {
    const gl = this.gl;
    const wasBlending = gl.isEnabled(gl.BLEND);
    gl.disable(gl.BLEND);
    gl.viewport(0, 0, this.width, this.height);
    gl.useProgram(this.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(this.mode, mode);
    gl.uniform2f(this.cover, u, v);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vertices);
    gl.enableVertexAttribArray(this.position);
    gl.vertexAttribPointer(this.position, 2, gl.FLOAT, false, 0, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.disableVertexAttribArray(this.position);
    if (wasBlending) gl.enable(gl.BLEND);
  }

  /** In: none. Out: none; releases GL resources and DOM media references.
   * Why: a stage can stop blending or be removed without keeping its full-size targets alive. */
  dispose() {
    const gl = this.gl;
    for (const texture of [this.layer, this.destination, this.backdrop]) gl.deleteTexture(texture);
    gl.deleteFramebuffer(this.framebuffer);
    gl.deleteRenderbuffer(this.depth);
    gl.deleteBuffer(this.vertices);
    gl.deleteProgram(this.program);
    this.media = null;
  }
}
