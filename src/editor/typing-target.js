/**
 * typing-target.js: whether a key event's target is a text-entry field.
 *
 * INDEX
 *   isTypingTarget   true for input, textarea, select and contenteditable targets
 */

/** In: an event target (element or null).
 * Out: true when keys typed there are text input (input, textarea, select, contenteditable).
 * Why: editor shortcuts (onKeyDown in main.js, Shift+E in the configurer host) must not
 *   fire while the user types in a field; one definition keeps the guards the same. */
export function isTypingTarget(target) {
  const tag = (target?.tagName || "").toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || !!target?.isContentEditable;
}
