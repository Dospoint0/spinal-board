/**
 * wallpaper-core.js — shared boot helpers for the two wallpaper entries:
 *
 *   src/wallpaper/wallpaper.js        dev/live template (URL override / saved scenes)
 *   src/wallpaper/export-wallpaper.js  static runtime for exported packages (baked
 *                             #lwpg-scene JSON only; no storage or network)
 *
 * Both run read-only ({ persist: false }) on the same SceneController core.
 */
import { SceneController, defaultClickAnimation } from "../runtime/scene.js";

/** The #stage / #stage-canvas elements every wallpaper page provides. */
export function canvasAndStage() {
  return {
    canvas: document.getElementById("stage-canvas"),
    stage: document.getElementById("stage"),
  };
}

/** Baked scene for exported packages (inline JSON in wallpaper.html). */
export function readBakedScene() {
  try {
    const el = document.getElementById("lwpg-scene");
    if (!el) return null;
    const baked = JSON.parse(el.textContent);
    if (baked && Array.isArray(baked.characters) && baked.state) return baked;
  } catch (err) {
    console.warn("cannot read baked scene:", err);
  }
  return null;
}

/** Build the headless scene controller + the shared click fallback wiring. */
export function createWallpaperScene(characters, options = {}) {
  const { canvas, stage } = canvasAndStage();
  const scene = new SceneController(canvas, stage, characters, {
    persist: false,
    audioNoDb: options.audioNoDb === true,
    bubbleFontBase: options.bubbleFontBase,
  });
  // A sprite without an explicit click animation falls back to its default:
  // Spine uses the variant default (normal -> action, aim -> aim_fire, cover ->
  // cover_reload); Live2D uses the model's inferred reaction motion (e.g. a
  // touch-named motion or a TapBody group).
  scene.on("animationsChanged", (sprite, names) => {
    if (sprite.clickAnimation == null) {
      if (sprite.kind === "live2d") {
        const d = sprite.model.live2d?.defaultClickName;
        sprite.clickAnimation = d && names.includes(d) ? d : "none";
      } else {
        sprite.clickAnimation = defaultClickAnimation(sprite.variant, names);
      }
    }
  });
  return { canvas, stage, scene };
}

/** Apply a baked/exported state (background is a packaged file when present). */
export async function applyBakedScene(scene, baked) {
  await scene.applyState(baked.state, { loadBgBlob: false, bgBlobKey: null });
}

/** Click/hold interaction + fullscreen refit (shared by both entries). */
export function attachWallpaperInput({ canvas, scene }) {
  canvas.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0) return;
    const rect = canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left, y = ev.clientY - rect.top;
    const sprite = scene.spriteForPress(x, y);
    if (sprite) scene.pressSprite(sprite, x, y);
  });
  const release = () => scene.releaseSprite();
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);
  window.addEventListener("blur", release);

  const fit = () => scene.relayout();
  window.addEventListener("resize", fit);
  new ResizeObserver(fit).observe(scene.stage);
  requestAnimationFrame(fit);
}

/**
 * In:   scene (SceneController of this wallpaper).
 * Out:  none; sets window.__lwpg = { ready, stage }.
 * Why:  tests of both entries (live page and exported packages) wait for "ready"
 *   (first post-boot frame) and probe the stage through public SceneController
 *   methods only (harmless in production). `stage.drawOrder()` returns models bottom->top;
 *   `stage.spriteIds()` their sprite ids; `stage.bubbleBox(id)` a shown bubble's box (B-056).
 */
export function exposeReadyProbe(scene) {
  const stage = {
    renderOnce: () => scene.renderOnce(),
    canvasPixels: () => scene.canvasPixels(),
    drawOrder: () => scene.spriteDrawOrder().map((id) => scene.sprites.get(id).model),
    spriteIds: () => scene.spriteDrawOrder(),
    bubbleBox: (id) => scene.bubbleBox(id),
  };
  window.__lwpg = { ready: false, stage };
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      window.__lwpg.ready = true;
    });
  });
}
