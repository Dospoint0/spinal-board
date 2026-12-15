/** spine-draft-data.js: read and update one variant's validated companion draft. */
import { COMPANION_VERSION, decodeCompanion } from "../runtime/companion-format.js";

const EMPTY = decodeCompanion({ spinal: COMPANION_VERSION }).companion;

/** In: mount-lifetime draft record and callback for the currently loaded companion.
 * Out: { read, change }; all exposed companion snapshots are frozen.
 * Why: use the loaded companion until a deliberate edit; opening an asset is not an edit. */
export function createSpineDraftData(draft, readBase) {
  /** In: none. Out: current authoring data or blank versioned defaults.
   * Why: a companion can arrive after the skeleton has already started rendering. */
  function read() {
    return draft.companion ?? readBase() ?? EMPTY;
  }

  /** In: mutate(snapshot), called with a detached writable copy.
   * Out: whether the change passed companion validation and was stored.
   * Why: drafts must preserve the same constraints as companion files, and never change the loaded source. */
  function change(mutate) {
    const raw = structuredClone(read());
    mutate(raw);
    // A normalized absent action is null, but a v1 file represents absence by omission.
    if (raw.defaultAction === null) delete raw.defaultAction;
    const { companion, issues } = decodeCompanion(raw);
    if (!companion || issues.length) return false;
    draft.companion = companion;
    return true;
  }

  return { read, change };
}
