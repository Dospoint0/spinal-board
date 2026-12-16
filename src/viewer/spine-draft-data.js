/**
 * spine-draft-data.js: read and update one variant's validated companion draft.
 *
 * INDEX
 *   createSpineDraftData   read/change one draft; optionally publish accepted changes to a host
 *     read / change        current companion; validated mutation
 *     reset                drop the draft (the host's edits) so the file companion applies again
 *     publish              hand one stored draft to the host; restore the previous one if rejected
 *   seedSpineDraft         start a draft from a host's per-sprite companion (or none)
 *   validDraft             internal: decode a v2 file-form or normalized companion, or null
 *   combinedSteps          internal: replace LEGACY one-type steps with combined steps (B-069)
 *   allActions             internal: every click and hold action of a companion (B-087)
 */
import { COMPANION_VERSION, decodeCompanion, stepContent } from "../runtime/companion-format.js";

const EMPTY = decodeCompanion({ spinal: COMPANION_VERSION }).companion;

/** In: mount-lifetime draft record, callback for the currently loaded companion, and optional
 *   { onSpineEdits(companion) -> Promise<boolean>, onRevert() } from an embedded host.
 * Out: { read, change, reset }; all exposed companion snapshots are frozen.
 * Why: use the loaded companion until a deliberate edit; opening an asset is not an edit. */
export function createSpineDraftData(draft, readBase, { onSpineEdits = null, onRevert = null } = {}) {
  /** In: none. Out: current authoring data or blank versioned defaults.
   * Why: a companion can arrive after the skeleton has already started rendering. */
  function read() {
    return draft.companion ?? readBase() ?? EMPTY;
  }

  /** In: mutate(snapshot), called with a detached writable copy.
   * Out: whether the change passed companion validation and was stored.
   * Why: drafts must preserve the same constraints as companion files, and never change the loaded source.
   * Side effects: with a host, publishes the stored draft (asynchronously). */
  function change(mutate) {
    const raw = structuredClone(read());
    mutate(raw);
    const companion = validDraft(raw);
    if (!companion) return false;
    const previous = draft.companion ?? null;
    draft.companion = companion;
    if (onSpineEdits) void publish(previous, companion);
    return true;
  }

  /** In: the draft before the change and the validated draft just stored.
   * Out: promise; restores `previous` and calls onRevert if the host rejects or throws.
   * Why: like PNG edits, a change the owning scene refuses must not stay in the preview;
   *   a later change supersedes an earlier pending one, so only the latest draft is restored. */
  async function publish(previous, sent) {
    let accepted = false;
    try {
      accepted = await onSpineEdits(sent);
    } catch {
      // A failing host callback counts as a rejection.
    }
    if (accepted || draft.companion !== sent) return;
    draft.companion = previous;
    onRevert?.();
  }

  /** In: none. Out: Promise<boolean>: true once the draft is dropped; false when there is none or the
   *   host refused (or threw on) `onSpineEdits(null)`, leaving the draft as it was.
   * Why: B-066: a sprite's Spine edits can be dropped so it uses the file again; the draft only
   *   goes once the owning scene agreed, and a newer edit made meanwhile is kept. */
  async function reset() {
    const previous = draft.companion;
    if (!previous) return false;
    if (onSpineEdits) {
      let accepted = false;
      try {
        accepted = await onSpineEdits(null);
      } catch {
        // A failing host callback counts as a refusal.
      }
      if (!accepted) return false;
    }
    if (draft.companion === previous) draft.companion = null;
    return draft.companion === null;
  }

  return { read, change, reset };
}

/** In: draft record and a host's per-sprite companion v2 object, or null/undefined for none.
 * Out: none; sets draft.companion to the validated companion, or null (use the file companion).
 * Why: in embedded mode the sprite's stored edits, not the mount's retained draft, are the truth on open.
 *   An invalid companion is treated as none rather than half-applied. */
export function seedSpineDraft(draft, spineEdits) {
  draft.companion = spineEdits ? validDraft(structuredClone(spineEdits)) : null;
}

/** In: a writable companion object, either v2 file form or the normalized form drafts hold.
 * Out: the validated, frozen companion with combined steps only, or null if it has any issue.
 * Why: a normalized absent action is null (what onSpineEdits sends), but a v2 file represents
 *   absence by omission, so both edited and host-stored drafts must drop it before decoding.
 *   B-069: the viewer writes only combined steps, so LEGACY one-type steps become the combined
 *   steps they mean (nothing is lost; the runtime plays both the same). */
function validDraft(raw) {
  if (raw.defaultAction === null) delete raw.defaultAction;
  const { companion, issues } = decodeCompanion(raw);
  return companion && !issues.length ? combinedSteps(companion) : null;
}

/** In: a decoded, frozen companion. Out: the same companion, or a re-decoded copy whose LEGACY
 *   one-type steps are replaced by their combined form (`stepContent`).
 * Why: drafts are what saves and host edits write; old steps must not be written again (B-069). */
function combinedSteps(companion) {
  if (!allActions(companion).some((action) => action?.steps.some((step) => Object.hasOwn(step, "type")))) return companion;
  const plain = structuredClone(companion);
  for (const action of allActions(plain)) {
    if (action) action.steps = action.steps.map((step) => ({ ...stepContent(step) }));
  }
  if (plain.defaultAction === null) delete plain.defaultAction;
  return decodeCompanion(plain).companion;
}

/** In: a normalized companion. Out: its click and hold actions (B-087), each an Action or null.
 * Why: every action a draft holds, whatever its press kind, is written with combined steps. */
function allActions(companion) {
  return [companion.defaultAction, companion.defaultHoldAction,
    ...companion.hitboxes.flatMap(({ action, holdAction }) => [action, holdAction])];
}
