/**
 * shortcuts.js: the list of every editor keyboard shortcut (B-055), as data.
 *
 * INDEX
 *   SHORTCUT_GROUPS   groups of { keys, action } shown by the shortcut help popover
 *   SHORTCUT_CONTEXTS the views a group can be listed in ("editor", "configurer"; B-076)
 *
 * NOTES
 *   PLACEHOLDER: not designed: grouping and all wording.
 *   Keep in step with the handlers: ../main.js onKeyDown, ../stage/sprite-keys.js,
 *   ../stage/rotate-handle.js (Shift snap), ../view-zoom/view-zoom.js,
 *   ../guide-tools/perspective/calibration-interaction.js, ../inspector/bubble-controls.js,
 *   ../chrome/site-chrome.js, ../asset-configurer-view.js (Shift+E, Esc, the configurer's "?") and the
 *   workspace (../asset-workspace.js), asset configurer (src/viewer/: part-selection.js, animation-combobox.js, animation-list.js,
 *   action-steps-editor.js, action-step-row.js, hitbox-overlay.js, preview-navigation.js).
 */

/** The views whose shortcut help can list a group: the scene editor and the open configurer. */
export const SHORTCUT_CONTEXTS = ["editor", "configurer"];

/** Shortcut groups: { title, contexts, items: [{ keys, action }] }; plain data, rendered by
 * shortcut-help.js. `contexts` names the views whose help lists the group (B-076):
 * "editor" (the scene editor) and "configurer" (while the Asset view, the asset configurer, is showing).
 * A group of editor keys that also work in the configurer lists both. */
export const SHORTCUT_GROUPS = [
  {
    title: "Editor",
    contexts: ["editor"],
    items: [
      { keys: "?", action: "Show or hide this list" },
      { keys: "Esc", action: "Leave preview, close the picker or this list, close menu" },
      { keys: "F", action: "Preview on or off" },
      { keys: "E", action: "Edit mode on or off" },
      { keys: "Shift + E", action: "Asset view: configure the selected sprite's asset" },
      { keys: "A", action: "Add characters (open the picker)" },
      { keys: "G", action: "Cycle the aspect-ratio guides" },
      { keys: "H", action: "Hide or show all panels" },
      { keys: "P", action: "Open or close the perspective panel" },
    ],
  },
  {
    title: "View",
    contexts: ["editor"],
    items: [
      { keys: "Ctrl + + / Ctrl + -", action: "Zoom the stage in / out" },
      { keys: "Ctrl + 0", action: "Fit (100 %)" },
      { keys: "Ctrl + wheel", action: "Zoom around the pointer" },
    ],
  },
  {
    title: "Selected sprite",
    contexts: ["editor"],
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
    contexts: ["editor"],
    items: [
      { keys: "Esc", action: "Cancel placing a guide, the eye test or calibration" },
      { keys: "Esc", action: "Finish placing a speech bubble" },
    ],
  },
  {
    title: "Dialogs",
    contexts: ["editor"],
    items: [{ keys: "Esc", action: "Close the credits or disclaimer" }],
  },
  {
    title: "Asset configurer",
    contexts: ["configurer"],
    items: [
      { keys: "?", action: "Show or hide this list" },
      { keys: "Esc", action: "Close this list, a step's animation picker or menu, or clear the part box" },
      { keys: "Esc (nothing else open)", action: "Back to the scene" },
      { keys: "Shift + E", action: "Back to the scene" },
      { keys: "`", action: "Maximize the panel under the pointer or restore it" },
      { keys: "/", action: "Search animations" },
      { keys: "Up / Down, Home / End (Animations list)", action: "Play the previous / next, first / last animation" },
      { keys: "Up / Down (a step's drag handle)", action: "Move the action step up / down" },
      { keys: "Alt (while drawing a hitbox)", action: "Smooth the outline" },
      { keys: "Ctrl + C / Ctrl + V", action: "Copy / paste the action's steps" },
      { keys: "Mouse wheel (over the preview)", action: "Zoom toward the pointer" },
    ],
  },
];
