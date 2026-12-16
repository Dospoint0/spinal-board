/**
 * action-steps-editor.js: edit one companion v2 action at a time. PLACEHOLDER: not designed.
 *
 * INDEX
 *   createActionStepsEditor  mount the action editor and its private action clipboard
 *     show                   replace the active target without clearing the clipboard
 *     renderRows             rebuild rows after structural changes
 *     publish                commit a detached action snapshot to the coordinator
 *     addStep                append a valid step within the companion limit
 *     moveStep               reorder a step without mutating the old array
 *     startDrag / endDrag    restrict reorders to handles in this mount
 *     dragOver / drop        accept a local handle drag over a step row
 *     dropIndex              find the intended row or reject the drop
 *     openMenu / closeMenu   show step commands and dismiss without a right-up race
 *     handleShortcut         handle local copy/paste only outside native editing
 *     runCommand             copy, paste or apply a detached action (steps, Loop, End idle)
 *   modelNames               select only names valid in a companion
 *   nativeEditing            detect text selection or a native form editor
 *
 * NOTES
 *   The coordinator owns targets, persistence and playback. Copy/paste and Apply to
 *   all carry the whole action: steps, loop and endIdle (owner 2026-12-15); the
 *   coordinator clones it per destination. The Loop checkbox sits beside End idle (B-065).
 *   Steps are combined { animation, voice, bubble, parts } (B-069); LEGACY one-type steps are
 *   converted on show, so every published action holds combined steps only.
 */

import { COMPANION_LIMITS as LIMITS, stepContent } from "../runtime/companion-format.js";
import { actionButton, actionSelect, labelField } from "./action-field-controls.js";
import { createActionStepRow, newActionStep } from "./action-step-row.js";

/**
 * In:   { onChange(nextAction), onPlay(), onApplyToAll(action), onAudition(name|null) (B-084: preview
 *       a step's hovered animation; null returns the preview) } (action: { loop, steps, endIdle }).
 * Out:  { element, show({ action, animations, parts, clips, enabled }), closeMenu }; starts disabled.
 * Why:  one mounted draft editor can switch triggers while keeping its action clipboard.
 * Side effects: native DOM events call the host with snapshots, never the editor's data.
 */
export function createActionStepsEditor({ onChange, onPlay, onApplyToAll, onAudition = () => {} }) {
  let current = { loop: false, steps: [], endIdle: null };
  let names = { animations: [], parts: [] };
  let copied = null;
  let enabled = false;
  let dragged = -1;
  let dismissMenu = null;
  let menuTrigger = null;

  // PLACEHOLDER: not designed (unstyled native list, controls and context popover).
  const element = document.createElement("div");
  element.dataset.viewerActionSteps = "";
  element.tabIndex = 0;
  const controls = document.createElement("fieldset");
  controls.disabled = true;
  const list = document.createElement("ol");
  list.dataset.viewerActionStepList = "";
  const add = actionButton("Add step", "viewerActionAdd");
  const idle = document.createElement("div");
  const play = actionButton("Play", "viewerActionPlay");
  controls.append(list, add, idle, play);

  const menu = document.createElement("div");
  menu.dataset.viewerActionMenu = "";
  // Chromium light-dismisses an auto popover on the same right-button release that opened it.
  menu.setAttribute("popover", "manual");
  const copy = actionButton("Copy steps", "viewerActionCopy");
  const paste = actionButton("Paste steps", "viewerActionPaste");
  const apply = actionButton("Apply steps to all", "viewerActionApplyAll");
  menu.append(copy, paste, apply);
  element.append(controls, menu);

  add.addEventListener("click", addStep);
  play.addEventListener("click", () => { if (enabled) onPlay(); });
  list.addEventListener("dragover", dragOver);
  list.addEventListener("drop", drop);
  element.addEventListener("contextmenu", openMenu);
  element.addEventListener("keydown", handleShortcut);
  copy.addEventListener("click", () => runCommand("copy"));
  paste.addEventListener("click", () => runCommand("paste"));
  apply.addEventListener("click", () => runCommand("apply"));

  /** In: normalized Action or null, model animation and slot name arrays, the scene's voice clip
   *    names (empty when the host has none), and enabled flag.
   *  Out: replaces the current target and its controls (steps, Loop, End idle); does not publish
   *    or clear copied steps. LEGACY one-type steps are shown as the combined steps they mean.
   *  Why: target switches must not write drafts or share arrays from the source action; B-069:
   *    the editor only ever writes combined steps. */
  function show({ action, animations = [], parts = [], clips = [], enabled: active = true }) {
    closeMenu();
    enabled = Boolean(active);
    controls.disabled = !enabled;
    const source = action ?? { loop: false, steps: [], endIdle: null };
    current = structuredClone({ ...source, steps: source.steps.map(stepContent) });
    names = { animations: modelNames(animations), parts: modelNames(parts), clips: modelNames(clips) };
    const select = actionSelect("viewerActionEndIdle", names.animations, current.endIdle === null ? [] : [current.endIdle], {
      emptyLabel: "None",
    });
    select.addEventListener("change", () => {
      if (idle.contains(select)) publish({ ...current, endIdle: select.value || null });
    });
    const loop = document.createElement("input");
    loop.type = "checkbox";
    loop.dataset.viewerActionLoop = "";
    loop.checked = current.loop;
    loop.addEventListener("change", () => {
      if (idle.contains(loop)) publish({ ...current, loop: loop.checked });
    });
    idle.replaceChildren(labelField("Loop", loop), labelField("End idle", select));
    renderRows();
  }

  /** In: current steps and name lists. Out: a fresh vertical list and Add state.
   *  Why: added, removed or reordered rows must be wired to their new positions. */
  function renderRows() {
    endDrag();
    list.replaceChildren(...current.steps.map((step, index) => {
      const row = createActionStepRow(step, names, {
        onChange: (next) => {
          if (row.parentNode !== list) return;
          const steps = current.steps.slice();
          steps[index] = next;
          publish({ ...current, steps });
        },
        onRemove: () => {
          if (row.parentNode === list) publish({ ...current, steps: current.steps.filter((_, i) => i !== index) }, true);
        },
        onDragStart: (event) => startDrag(event, row, index),
        onDragEnd: endDrag,
        onMove: (offset) => { if (row.parentNode === list) moveStep(index, index + offset, true); },
        onAudition,
      });
      return row;
    }));
    add.disabled = current.steps.length >= LIMITS.maxSteps;
  }

  /** In: a valid next action and whether its list structure changed.
   *  Out: updates local state and supplies an independent snapshot to onChange.
   *  Why: host persistence or mutation must not affect the editor or another target. */
  function publish(next, redraw = false) {
    if (!enabled) return;
    current = next;
    if (redraw) renderRows();
    onChange(structuredClone(current));
  }

  /** In: Add button click. Out: one appended combined step (first animation, else the next
   *    bubble line) if within limits.
   *  Why: even the initial step must already be valid on disk. */
  function addStep() {
    if (!enabled || current.steps.length >= LIMITS.maxSteps) return;
    publish({ ...current, steps: [...current.steps, newActionStep(names)] }, true);
  }

  /** In: source and final row indices, optional keyboard-focus restoration.
   *  Out: publishes a reordered sequence if both indices are distinct and valid.
   *  Why: neither the incoming action nor a previous snapshot may change under its owner. */
  function moveStep(from, to, restoreFocus = false) {
    if (!enabled || from < 0 || to < 0 || from >= current.steps.length || to >= current.steps.length || from === to) return;
    const steps = current.steps.slice();
    steps.splice(to, 0, ...steps.splice(from, 1));
    const next = { ...current, steps };
    publish(next, true);
    if (restoreFocus && current === next) list.children[to].querySelector("[data-viewer-action-drag]").focus();
  }

  /** In: handle drag event, its row and index. Out: a locally tracked move drag.
   *  Why: external drags must not import steps or reorder another mount. */
  function startDrag(event, row, index) {
    if (!enabled || row.parentNode !== list) return event.preventDefault();
    dragged = index;
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", "");
    }
  }

  /** In: drag end or row replacement. Out: clears the local drag source.
   *  Why: a canceled drag or a change of target invalidates its old index. */
  function endDrag() {
    dragged = -1;
  }

  /** In: dragover event. Out: permits a drop only over a row during a local move.
   *  Why: the page keeps its native drop behavior for unrelated drags. */
  function dragOver(event) {
    if (dropIndex(event) < 0) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
  }

  /** In: drop event. Out: reorders to the destination row's index when accepted.
   *  Why: dropping on another row moves the step to that row's position. */
  function drop(event) {
    const target = dropIndex(event);
    if (target < 0) return;
    event.preventDefault();
    const source = dragged;
    endDrag();
    moveStep(source, target);
  }

  /** In: drag event. Out: directly owned target row index, or -1.
   *  Why: stale targets and drags from outside this editor must be ignored. */
  function dropIndex(event) {
    if (!enabled || dragged < 0) return -1;
    const row = event.target.closest?.("[data-viewer-action-step]");
    return row?.parentNode === list ? Array.prototype.indexOf.call(list.children, row) : -1;
  }

  /** In: contextmenu event. Out: opens step commands without overriding native editing.
   *  Why: form fields and selected text should retain their native context menu. */
  function openMenu(event) {
    if (!enabled || event.defaultPrevented || menu.contains(event.target) || nativeEditing(event.target)) return;
    event.preventDefault();
    closeMenu();
    menuTrigger = event.target.closest("button") ?? element;
    paste.disabled = copied === null;
    menu.showPopover();
    dismissMenu = new AbortController();
    element.ownerDocument.addEventListener("pointerdown", (pointer) => {
      if (!menu.contains(pointer.target)) closeMenu();
    }, { capture: true, signal: dismissMenu.signal });
    copy.focus();
  }

  /** In: optional restore-focus flag. Out: closes commands and removes the temporary listener.
   * Why: native auto dismissal races the opening context event; focus and cleanup still belong to this menu. */
  function closeMenu(restoreFocus = false) {
    dismissMenu?.abort();
    dismissMenu = null;
    if (menu.matches(":popover-open")) menu.hidePopover();
    if (restoreFocus && menuTrigger?.isConnected) menuTrigger.focus({ preventScroll: true });
    menuTrigger = null;
  }

  /** In: keydown inside this mount. Out: consumes a supported local clipboard command.
   *  Why: system clipboard and host shortcuts must remain available outside the editor. */
  function handleShortcut(event) {
    if (event.key === "Escape" && menu.matches(":popover-open")) {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
      return;
    }
    if (!enabled || event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey
      || !(event.ctrlKey || event.metaKey) || nativeEditing(event.target)) return;
    const key = event.key.toLowerCase();
    if (key !== "c" && (key !== "v" || copied === null)) return;
    event.preventDefault();
    event.stopPropagation();
    runCommand(key === "c" ? "copy" : "paste");
  }

  /** In: copy, paste or apply command. Out: clipboard update, edited action or host request.
   *  Why: owner 2026-12-15: an action's Loop and End idle travel with its steps when copied,
   *    pasted or applied to all, so the destination plays the same set. */
  function runCommand(command) {
    if (!enabled) return;
    closeMenu(true);
    const action = () => ({ loop: current.loop, steps: structuredClone(current.steps), endIdle: current.endIdle });
    if (command === "copy") copied = action();
    else if (command === "paste" && copied !== null) {
      show({ action: copied, ...names, enabled }); // redraws Loop and End idle too
      onChange(structuredClone(current));
    }
    else if (command === "apply") onApplyToAll(action());
  }

  return { element, show, closeMenu };
}

/** In: model name array. Out: a detached list of unique, valid exact names.
 *  Why: a model may expose names that cannot be authored in companion v2. */
function modelNames(values) {
  return [...new Set(values.filter((value) => typeof value === "string" && value.length > 0 && value.length <= LIMITS.maxNameLength))];
}

/** In: event target. Out: whether the user is editing a field or selecting text.
 *  Why: those contexts keep the native clipboard rather than the editor's local steps. */
function nativeEditing(target) {
  return Boolean(target.isContentEditable || target.closest?.("input, textarea, select")
    || target.ownerDocument?.getSelection()?.toString());
}
