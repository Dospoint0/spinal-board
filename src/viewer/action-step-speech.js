/**
 * action-step-speech.js: a step's voice and bubble controls (B-069). PLACEHOLDER: not designed.
 *
 * INDEX
 *   voiceFields    none / sprite line number / next line / scene clip by name
 *   bubbleFields   none / sprite line number / next line / own text
 *   speechFields   internal: kind select plus the kind's detail control
 *   refKind        internal: which kind a stored voice or bubble reference is
 *
 * NOTES
 *   Stored shapes (src/runtime/companion-format.js NOTES): voice { line: int | "next" } or
 *   { clip: name }; bubble { line: int | "next" } or { text }. Lines are 0-based in the file and
 *   shown 1-based here. Picking Clip with no clip names, or Text before any text is typed,
 *   publishes nothing until a value is chosen. Clip is offered only when the host lists the
 *   scene's voice clips (or the step already names one, so it is never lost).
 */

import { COMPANION_LIMITS as LIMITS } from "../runtime/companion-format.js";
import { actionSelect, labelField, numberField } from "./action-field-controls.js";

/** In: the step's voice (or null), the scene's voice clip names, commit(voice|null) -> accepted.
 *  Out: native controls for the step's voice.
 *  Why: owner 2026-12-15: a step's voice is a sprite voice line (by number or next) or a clip
 *    of the scene's audio library, chosen per step. */
export function voiceFields(voice, clips, commit) {
  const kinds = [["", "None"], ["line", "Line"], ["next", "Next"]];
  if (clips.length || refKind(voice) === "clip") kinds.push(["clip", "Clip"]);
  return speechFields({
    key: "viewerActionVoice", label: "Voice", value: voice, kinds, commit,
    initial: (kind) => (kind === "clip" ? (clips.length ? { clip: clips[0] } : null) : null),
    detail: (kind, ref, set) => {
      if (kind !== "clip") return null;
      const select = actionSelect("viewerActionVoiceClip", clips, ref?.clip ? [ref.clip] : []);
      select.addEventListener("change", () => { if (!set({ clip: select.value })) select.value = ref?.clip ?? ""; });
      return labelField("Clip", select);
    },
  });
}

/** In: the step's bubble (or null), commit(bubble|null) -> accepted.
 *  Out: native controls for the step's bubble.
 *  Why: owner 2026-12-15: a step's bubble is a sprite bubble line (by number or next) or own
 *    text stored in the companion, chosen per step. */
export function bubbleFields(bubble, commit) {
  return speechFields({
    key: "viewerActionBubble", label: "Bubble", value: bubble, commit,
    kinds: [["", "None"], ["line", "Line"], ["next", "Next"], ["text", "Text"]],
    initial: () => null,
    detail: (kind, ref, set) => {
      if (kind !== "text") return null;
      const input = document.createElement("input");
      input.dataset.viewerActionBubbleText = "";
      input.maxLength = LIMITS.maxBubbleText;
      input.value = ref?.text ?? "";
      input.addEventListener("change", () => {
        if (!input.value.trim() || !set({ text: input.value })) input.value = ref?.text ?? "";
      });
      return labelField("Text", input);
    },
  });
}

/**
 * In:   { key (dataset key of the kind select; the line input adds "Line"), label, value,
 *       kinds [[value, label]], commit(ref|null) -> accepted, initial(kind) -> ref or null
 *       (null: wait for the detail control), detail(kind, ref, set) -> element | null }.
 * Out:  [labelled kind select, detail slot].
 * Why:  voice and bubble share none / line / next; a refused change (the step would be
 *       empty) shows the kept reference again.
 */
function speechFields({ key, label, value, kinds, commit, initial, detail }) {
  let ref = value;
  const kind = document.createElement("select");
  kind.dataset[key] = "";
  for (const [option, text] of kinds) kind.add(new Option(text, option));
  kind.value = refKind(ref);
  const slot = document.createElement("span");
  const set = (next) => {
    if (!commit(next)) return false;
    ref = next;
    return true;
  };
  const render = () => {
    const lineDetail = kind.value === "line" ? labelField("Line", numberField(`${key}Line`,
      Number.isInteger(ref?.line) ? ref.line + 1 : 1, "1", LIMITS.maxLineIndex + 1, true, (n) => set({ line: n - 1 }))) : null;
    slot.replaceChildren(...[lineDetail ?? detail(kind.value, ref, set)].filter(Boolean));
  };
  kind.addEventListener("change", () => {
    const next = { "": null, line: { line: 0 }, next: { line: "next" } }[kind.value] ?? initial(kind.value);
    const pending = next === null && kind.value !== "";
    if (!pending && !set(next)) kind.value = refKind(ref);
    render();
  });
  render();
  return [labelField(label, kind), slot];
}

/** In: a stored voice or bubble reference, or null. Out: "", "line", "next", "clip" or "text".
 *  Why: the kind select shows which form the step holds. */
function refKind(ref) {
  if (!ref) return "";
  if (Object.hasOwn(ref, "line")) return ref.line === "next" ? "next" : "line";
  return Object.hasOwn(ref, "clip") ? "clip" : "text";
}
