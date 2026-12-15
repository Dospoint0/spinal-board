/**
 * png-authoring.js: apply PNG tools to the preview, then publish per-sprite edits.
 *
 * INDEX
 *   createPngAuthoring   bind the PNG controls to the isolated preview
 *     show / clear       start or invalidate one active PNG session
 *     submit / reset     propose an appended or empty edit list
 *     apply              verify preview replay before notifying the optional host
 *     inspect / sync     read preview pixels' dimensions and update controls
 */
import { normaliseEdits } from "../pixel-editing/edit-list.js";
import { createPngToolControls } from "./png-tool-controls.js";

/** In: the isolated preview scene.
 * Out: detached tool controls, status element and lifecycle functions.
 * Why: the standalone viewer has no scene to save; embedded tools publish only accepted lists. */
export function createPngAuthoring({ scene }) {
  const ui = createPngToolControls({ onOperation: submit, onReset: reset });
  // PLACEHOLDER: not designed (feedback for a rejected operation).
  const status = document.createElement("output");
  status.dataset.viewerPngStatus = "";
  let active = null;

  scene.on("status", (sprite) => {
    if (active?.sprite === sprite) sync();
  });

  /** In: newly opened PNG preview sprite and optional async host commit function.
   * Out: none; starts a session keyed by this specific preview sprite.
   * Why: a late replay must not update a different asset or a reopened instance. */
  function show(sprite, onImageEdits) {
    ui.resetFields();
    active = { sprite, onImageEdits, busy: false };
    sync();
  }

  /** In: none. Out: disables tools and releases the active sprite and callback.
   * Why: closing or replacing the preview invalidates pending callbacks. */
  function clear() {
    active = null;
    status.value = "";
    sync();
  }

  /** In: one normalized edit operation from the UI. Out: none.
   * Why: every operation uses coordinates in the preceding edited image. */
  function submit(operation) {
    const before = inspect()?.edits;
    if (!before || active.busy) return;
    const edits = normaliseEdits([...before.ops, operation]);
    if (edits.ops.length === before.ops.length) {
      status.value = "Edit not applied";
      return;
    }
    void apply(active, before, edits);
  }

  /** In: none. Out: none; requests a return to unedited pixels.
   * Why: resetting the PNG list must not reset scene transforms or preview controls. */
  function reset() {
    const before = inspect()?.edits;
    if (!before?.ops.length || active.busy) return;
    void apply(active, before, normaliseEdits([]));
  }

  /** In: originating session and previous/candidate lists.
   * Out: promise after the candidate is applied or the preview has been restored.
   * Why: a candidate rejected by replay or by the owning scene must not be saved. */
  async function apply(session, before, edits) {
    const id = session.sprite.id;
    let previewChanged = false;
    let accepted = false;
    session.busy = true;
    status.value = "";
    sync();
    try {
      previewChanged = await scene.setSpriteImageEdits(id, edits);
      if (active !== session) return;
      if (previewChanged) accepted = session.onImageEdits ? await session.onImageEdits(edits) : true;
    } catch {
      // An optional host callback can fail even after the isolated preview succeeded.
    }
    if (active !== session) return;
    if (!accepted && previewChanged) await scene.setSpriteImageEdits(id, before, { allowFallback: true });
    if (active === session) {
      if (!accepted) status.value = "Edit not applied";
      session.busy = false;
      sync();
    }
  }

  /** In: none. Out: current preview { size, edits }, or null outside a PNG session.
   * Why: dimensions come from the rendered replay result, not from the requested operation. */
  function inspect() {
    if (!active) return null;
    const { sprite } = active;
    const size = sprite.status?.code === "loaded" ? sprite.model.imageSize() : null;
    return { size, edits: scene.getSpriteImageEdits(sprite.id) };
  }

  /** In: none. Out: updates sizes and availability without replacing tool nodes.
   * Why: submitting one operation at a time keeps the replay order deterministic. */
  function sync() {
    const snapshot = inspect();
    ui.setState({ ...snapshot?.size, editable: !!snapshot?.size, busy: active?.busy,
      canReset: !!snapshot?.edits?.ops.length });
  }

  return { ...ui, status, show, clear, inspect };
}
