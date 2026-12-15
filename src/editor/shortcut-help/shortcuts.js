/**
 * shortcuts.js: the list of every editor keyboard shortcut (B-055), as data.
 *
 * INDEX
 *   SHORTCUT_GROUPS   groups of { keys, action } shown by the shortcut help popover
 *
 * NOTES
 *   PLACEHOLDER: not designed: grouping and all wording.
 *   Keep in step with the handlers: ../main.js onKeyDown, ../stage/sprite-keys.js,
 *   ../stage/rotate-handle.js (Shift snap), ../view-zoom/view-zoom.js,
 *   ../guide-tools/perspective/calibration-interaction.js, ../inspector/bubble-controls.js,
 *   ../chrome/site-chrome.js and the asset configurer (src/viewer/).
 */

/** Shortcut groups: { title, items: [{ keys, action }] }; plain data, rendered by shortcut-help.js. */
export const SHORTCUT_GROUPS = [
  {
    title: "Editor",
    items: [
      { keys: "?", action: "Show or hide this list" },
      { keys: "Esc", action: "Leave preview, close the picker or this list, close menu" },
      { keys: "F", action: "Preview on or off" },
      { keys: "E", action: "Edit mode on or off" },
      { keys: "A", action: "Add characters (open the picker)" },
      { keys: "G", action: "Cycle the aspect-ratio guides" },
      { keys: "H", action: "Hide or show all panels" },
      { keys: "P", action: "Open or close the perspective panel" },
    ],
  },
  {
    title: "View",
    items: [
      { keys: "Ctrl + + / Ctrl + -", action: "Zoom the stage in / out" },
      { keys: "Ctrl + 0", action: "Fit (100 %)" },
      { keys: "Ctrl + wheel", action: "Zoom around the pointer" },
    ],
  },
  {
    title: "Selected sprite",
    items: [
      { keys: "Delete / Backspace", action: "Remove it" },
      { keys: "Arrow keys", action: "Move 1 px" },
      { keys: "Shift + arrow keys", action: "Move 10 px" },
      { keys: "+ / -", action: "Grow / shrink" },
      { keys: "Shift (while rotating)", action: "Turn in 15° steps" },
    ],
  },
  {
    title: "Perspective and bubbles",
    items: [
      { keys: "Esc", action: "Cancel placing a guide, the eye test or calibration" },
      { keys: "Esc", action: "Finish placing a speech bubble" },
    ],
  },
  {
    title: "Dialogs",
    items: [{ keys: "Esc", action: "Close the credits or disclaimer" }],
  },
  {
    title: "Asset configurer",
    items: [
      { keys: "Esc", action: "Clear the part box" },
      { keys: "Alt (while drawing a hitbox)", action: "Smooth the outline" },
      { keys: "Ctrl + C / Ctrl + V", action: "Copy / paste action steps" },
      { keys: "Mouse wheel (over the preview)", action: "Zoom toward the pointer" },
    ],
  },
];
