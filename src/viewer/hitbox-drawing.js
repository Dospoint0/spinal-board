/**
 * hitbox-drawing.js: the Draw hitboxes lifecycle of one Spine authoring session.
 *
 * INDEX
 *   createHitboxDrawing   hand drawing between the hitbox form, the overlay and the pointer tools
 *     begin / cancel / commit   arm, abandon or finish one shape
 *     end / leaveTool           stop drawing; return from the Draw hitboxes tool
 *     toolChanged               arm or stop drawing when the pointer tool changes
 */

/** In: { overlay, pointerTools, session() -> active session or null, ready(), refresh(opts),
 *   update(mutate, opts), requestDraw(), chooseBone(name) } from spine-authoring.js.
 * Out: { begin, cancel, commit, toolChanged }.
 * Why: drawing state and tool switching are one concern, separate from companion editing. */
export function createHitboxDrawing({ overlay, pointerTools, session, ready, refresh, update, requestDraw, chooseBone }) {
  let hitboxSeq = 0;
  let returnTool = null;

  /** In: draw tool { name, kind, bone, width }. Out: arms the preview canvas for one shape and
   *   makes Draw hitboxes the active pointer tool.
   * Why: coordinates must be captured in the same viewport as the animated bone. */
  function begin(tool) {
    if (!ready()) return;
    session().drawing = true;
    overlay.begin(tool);
    refresh({ outlines: false });
    if (pointerTools.current() !== "hitboxes") pointerTools.select("hitboxes");
  }

  /** In: none. Out: cancels input without editing the companion, then leaves the Draw hitboxes tool.
   * Why: incomplete drawing gestures should never create draft records. */
  function cancel() {
    end();
    leaveTool();
  }

  /** In: none. Out: disarms drawing without changing the pointer tool.
   * Why: switching tools mid-drawing must not recurse into another tool change. */
  function end() {
    const active = session();
    if (!active) return;
    active.drawing = false;
    overlay.cancel();
    refresh({ outlines: false });
  }

  /** In: none. Out: returns from Draw hitboxes to the tool active before it (Interact by default).
   * Why: after a shape (or a cancel) clicks should audition or pick again, while the form keeps its values. */
  function leaveTool() {
    if (pointerTools.current() === "hitboxes") pointerTools.select(returnTool ?? "interact");
  }

  /** In: next and previous pointer tool IDs. Out: arms drawing with the form, or stops it.
   * Why: choosing Draw hitboxes draws with the form's current bone, shape and name, if valid. */
  function toolChanged(next, previous) {
    if (previous === "hitboxes" && session()?.drawing) end();
    if (next !== "hitboxes") return;
    returnTool = previous;
    if (session() && !session().drawing) requestDraw();
  }

  /** In: completed drawing tool and saved polygon/stroke, or null.
   * Out: adds and selects the new hitbox if validation accepts it; the Bone select shows the
   *   bone it was saved on (the overlay may have picked the part's bone, B-083).
   * Why: each drawn hitbox follows its bone and owns its own action. */
  function commit(tool, shape) {
    const active = session();
    if (!active?.drawing) return;
    active.drawing = false;
    if (!shape) refresh({ outlines: false });
    else {
      const ids = new Set(active.file.read().hitboxes.map(({ id }) => id));
      let id;
      do id = `hitbox-${++hitboxSeq}`; while (ids.has(id));
      active.selectedId = id;
      chooseBone(tool.bone);
      update((file) => file.hitboxes.push({ id, name: tool.name, bone: tool.bone, shape,
        action: { loop: false, steps: [], endIdle: null } }));
    }
    leaveTool();
  }

  return { begin, cancel, commit, toolChanged };
}
