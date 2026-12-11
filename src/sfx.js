/**
 * Pixel-style UI sound effects.
 *
 * Every file lives under assets/audio/sfx/ and is credited in assets/CREDITS.md.
 * Browsers only allow audio after a user gesture, so nothing plays before the
 * first click or key press. Effects can be muted from the header; the choice
 * is remembered in localStorage.
 */

const SFX_KEY = "spinalBoard.sfx"; // "on" | "off"
const AUDIO_BASE = "assets/audio/sfx/";
const SOUNDS = {
  click: "click.ogg",
  add: "add.ogg",
  remove: "remove.ogg",
  error: "error.ogg",
};
const POOL_SIZE = 3; // overlapping plays of the same sound
const MIN_GAP_MS = 60; // collapse bursts (e.g. a reset removing many sprites)

let sfxOn = readFlag(SFX_KEY, true);
let interacted = false;
const pools = new Map();
const lastPlayed = new Map();

function readFlag(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw == null ? fallback : raw === "on";
  } catch {
    return fallback;
  }
}

function poolFor(name) {
  let pool = pools.get(name);
  if (!pool) {
    pool = { items: [], next: 0 };
    for (let i = 0; i < POOL_SIZE; i++) {
      const audio = new Audio(AUDIO_BASE + SOUNDS[name]);
      audio.preload = "auto";
      pool.items.push(audio);
    }
    pools.set(name, pool);
  }
  return pool;
}

/** Play a named effect (no-op while muted or before the first user gesture). */
export function play(name, volume = 0.6) {
  if (!sfxOn || !interacted || !SOUNDS[name]) return;
  const now = performance.now();
  if (now - (lastPlayed.get(name) ?? -Infinity) < MIN_GAP_MS) return;
  lastPlayed.set(name, now);
  const pool = poolFor(name);
  const audio = pool.items[pool.next];
  pool.next = (pool.next + 1) % pool.items.length;
  try {
    audio.currentTime = 0;
  } catch {
    // Not seekable yet; playing from the start still works.
  }
  audio.volume = volume;
  audio.play().catch(() => {});
}

export function isSfxOn() {
  return sfxOn;
}

export function setSfxOn(on) {
  sfxOn = !!on;
  try {
    localStorage.setItem(SFX_KEY, sfxOn ? "on" : "off");
  } catch {
    // Storage can be unavailable (private mode); the setting then lasts this session.
  }
  return sfxOn;
}

/** Wire gesture detection and a click sound for every button. Call once. */
export function initSound() {
  const onFirstGesture = () => {
    interacted = true;
    document.removeEventListener("pointerdown", onFirstGesture, true);
    document.removeEventListener("keydown", onFirstGesture, true);
  };
  document.addEventListener("pointerdown", onFirstGesture, true);
  document.addEventListener("keydown", onFirstGesture, true);
  document.addEventListener(
    "click",
    (event) => {
      const target = event.target instanceof Element ? event.target.closest("button, .scene-load") : null;
      if (target && !target.disabled) play("click", 0.4);
    },
    true,
  );
}
