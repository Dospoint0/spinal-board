/**
 * playback-menu.js: the embedded configurer's "Playback" menu (B-085, B-086, B-087 a): the
 * opening sprite's base (idle) animation, click (hold-to-play) animation, loop and speed, the
 * simple per-sprite playback settings the editor inspector also edits. Only shown when the host
 * passes the `playback` hooks (absent standalone).
 *
 * INDEX
 *   createPlaybackMenu   build the native controls; returns { element, show, clear }
 *     show               bind the host hooks and show the sprite's settings
 *     clear              unbind the host (and its change listener)
 *     sync               internal: show the host's current settings in the controls
 *     apply              internal: hand one change to the host; re-sync to its real values
 *   hostSettings         read and normalise the host's settings (null when unreadable)
 *   fillOptions          replace a select's options, keeping a value the model lacks
 *
 * NOTES
 *   The host owns the values (the sprite in the scene); nothing is kept as a draft and the
 *   configurer's own preview is not changed (its Animations list stays the preview's control).
 *   Animation names come from the preview model, which is the same asset variant as the sprite.
 *   PLACEHOLDER: not designed (native controls; labels from the inspector's Animation section,
 *   the menu name "Playback" is new).
 */
import { SPEEDS } from "../runtime/spine-player.js";
import { labelField } from "./action-field-controls.js";

/** In: { scene } the isolated preview SceneController (for the model's animation names).
 * Out: { element, show(sprite, playback), clear() }.
 * Why: the owner wants the inspector's simple playback settings where the asset is configured,
 *   stored per sprite (B-086); the host keeps the inspector and this menu on the same values. */
export function createPlaybackMenu({ scene }) {
  let sprite = null;
  let host = null;
  let unsubscribe = null;
  let seq = 0;

  // PLACEHOLDER: not designed (native label, selects and checkbox; wording from the inspector).
  const element = document.createElement("div");
  const animation = document.createElement("select");
  animation.dataset.viewerPlaybackAnimation = "";
  const click = document.createElement("select");
  click.dataset.viewerPlaybackClick = "";
  click.title = "Animation that loops while holding the character";
  const loop = document.createElement("input");
  loop.type = "checkbox";
  loop.dataset.viewerPlaybackLoop = "";
  const speed = document.createElement("select");
  speed.dataset.viewerPlaybackSpeed = "";
  element.append(labelField("Animation", animation), labelField("Click", click),
    labelField("Loop", loop), labelField("Speed", speed));

  animation.addEventListener("change", () => void apply({ animation: animation.value }));
  click.addEventListener("change", () => void apply({ clickAnimation: click.value }));
  loop.addEventListener("change", () => void apply({ loop: loop.checked }));
  speed.addEventListener("change", () => void apply({ speed: Number(speed.value) }));
  // Animation names are known only once the preview model loaded.
  scene.on("animationsChanged", (loaded) => { if (loaded === sprite) sync(); });

  /** In: preview sprite, host playback hooks { get() -> settings, set(patch) -> boolean|Promise<boolean>,
   *   onChange?(listener) -> unsubscribe }.
   * Out: none; the controls show the host's settings and follow its changes.
   * Why: the inspector can change the same sprite while the configurer is open (sync both ways). */
  function show(previewSprite, playback) {
    clear();
    sprite = previewSprite;
    host = playback;
    const off = typeof playback.onChange === "function" ? playback.onChange(() => sync()) : null;
    unsubscribe = typeof off === "function" ? off : null;
    sync();
  }

  /** In: none. Out: none. Why: closing or switching the preview cannot leave a host bound. */
  function clear() {
    unsubscribe?.();
    unsubscribe = null;
    sprite = null;
    host = null;
    seq++;
  }

  /** In: none (reads the host and the preview model). Out: none; refills and sets the controls;
   *   unreadable settings disable them.
   * Why: always shows what the sprite really has, also after a refused or adjusted change. */
  function sync() {
    if (!host) return;
    const settings = hostSettings(host);
    const names = [...(sprite?.model?.animationNames ?? [])];
    for (const control of [animation, click, loop, speed]) control.disabled = !settings;
    if (!settings) return;
    fillOptions(animation, names.map((name) => [name, name]), settings.animation ?? "");
    fillOptions(click, [["none", "none"], ...names.map((name) => [name, name])], settings.clickAnimation);
    fillOptions(speed, SPEEDS.map((s) => [String(s), `${s}x`]), String(settings.speed));
    loop.checked = settings.loop;
    animation.disabled = !names.length;
    click.disabled = !names.length;
  }

  /** In: patch (one of { animation, clickAnimation, loop, speed }).
   * Out: promise; the host gets the change, then the controls show the host's values (so a refusal,
   *   false or throw, puts the previous value back).
   * Why: same accept/revert contract as the other host hooks; the sprite decides. */
  async function apply(patch) {
    if (!host) return;
    const target = host;
    const mine = ++seq;
    try {
      await target.set(patch);
    } catch {
      // A failing host counts as a refusal; sync shows the unchanged values.
    }
    if (mine === seq && host === target) sync();
  }

  return { element, show, clear };
}

/** In: host playback hooks. Out: { animation (string|null), clickAnimation (string, "none" = no
 *   hold animation), loop (boolean), speed (number) }, or null when get() throws or returns nothing.
 * Why: the host may hand over partial or unset values (a sprite before its first load). */
function hostSettings(host) {
  let raw = null;
  try {
    raw = host.get();
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  return {
    animation: typeof raw.animation === "string" ? raw.animation : null,
    clickAnimation: typeof raw.clickAnimation === "string" && raw.clickAnimation ? raw.clickAnimation : "none",
    loop: raw.loop !== false,
    speed: Number.isFinite(raw.speed) && raw.speed > 0 ? raw.speed : 1,
  };
}

/** In: select, entries ([value, label] pairs), the value to select.
 * Out: none; the select lists the entries and selects the value; a value not among them is
 *   listed as "<value> (missing)" so it is shown, not silently replaced.
 * Why: a sprite can name an animation (or speed) this model does not offer. */
function fillOptions(select, entries, value) {
  const options = entries.map(([v, label]) => new Option(label, v));
  if (value !== "" && !entries.some(([v]) => v === value)) options.push(new Option(`${value} (missing)`, value));
  select.replaceChildren(...options);
  select.value = value;
}
