/**
 * library-boot.js: library steps the editor runs at boot, before the picker exists.
 *
 * INDEX
 *   CONTENT_FOLDER_KEY          localStorage key of the remembered server content folder
 *   LIBRARY_SWITCHED_KEY        sessionStorage key: summary shown after a switch reloads
 *   applyPersistedContentRoot   point the server at the remembered content folder
 *   restoreBrowserLibrary       reopen the static editor's remembered local library
 *   libraryCharacters           the editor's asset list for a library
 */
import { setLocalAssetSource } from "../../runtime/asset-source.js";
import {
  folderPermission,
  libraryFiles,
  prepareBrowserLibrary,
  readBrowserLibrary,
} from "../../library/browser-library.js";
import { BUNDLED_CHARACTERS } from "../../library/bundled-library.js";

// The picker's "content folder" control remembers its choice under this key;
// it is re-applied to the server on every boot BEFORE the manifest is fetched
// so the library reflects the folder the user last chose.
export const CONTENT_FOLDER_KEY = "lwpg.contentRoot";

/** Set after a switch so the reloaded editor can confirm what was loaded. */
export const LIBRARY_SWITCHED_KEY = "lwpg.librarySwitched";

/** In: none (reads CONTENT_FOLDER_KEY). Out: Promise<void>.
 * Why: the manifest and picker must describe the library the user last chose,
 *   so this runs before the manifest is fetched. A no-op when nothing was
 *   remembered or when there is no /api/content (static hosting).
 * Side effects / errors: may POST /api/content; forgets a folder the server rejects. */
export async function applyPersistedContentRoot() {
  let stored = null;
  try {
    stored = localStorage.getItem(CONTENT_FOLDER_KEY);
  } catch {}
  if (!stored) return;
  try {
    const res = await fetch("api/content", { cache: "no-store" });
    if (!res.ok) return; // static deployment — leave localStorage alone
    const cur = await res.json();
    if (cur && cur.dir === stored) return; // already applied
    const apply = await fetch("api/content", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dir: stored }),
    });
    const data = await apply.json().catch(() => null);
    if (!apply.ok || !data || !data.ok) {
      // The remembered folder is gone — drop it and keep the server default.
      try {
        localStorage.removeItem(CONTENT_FOLDER_KEY);
      } catch {}
    }
  } catch {
    // No server reachable — keep the remembered choice for the next run.
  }
}

/** In: none (browser mode only).
 * Out: Promise<{ localLibrary, folderNeedsPermission, libraryRestoreError }>; each
 *   is null when not applicable.
 * Why: a remembered folder may need permission again (asked on a click) or may be
 *   gone; the editor explains either case instead of failing to boot.
 * Side effects / errors: sets the local asset source; never throws. */
export async function restoreBrowserLibrary() {
  let localLibrary = null;
  let folderNeedsPermission = null;
  let libraryRestoreError = null;
  try {
    const record = await readBrowserLibrary();
    if (record?.handle && (await folderPermission(record.handle)) !== "granted") {
      folderNeedsPermission = record;
    } else if (record) {
      localLibrary = await prepareBrowserLibrary(await libraryFiles(record));
    }
  } catch (error) {
    console.warn("Could not restore the browser library:", error);
    libraryRestoreError = error?.name === "NotFoundError"
      ? "Your library folder could not be found. It may have been moved, renamed or deleted."
      : `Your library could not be opened (${error?.message || error}).`;
  }
  setLocalAssetSource(localLibrary?.assets);
  return { localLibrary, folderNeedsPermission, libraryRestoreError };
}

/** In: library ({ characters, ... }), browserMode (static editor without a server).
 * Out: the asset list the editor offers.
 * Why: the static editor always adds the bundled demo assets after the user's own
 *   (the user's copy wins when ids clash); with a server the library is used as is. */
export function libraryCharacters(library, browserMode) {
  return browserMode
    ? [...library.characters.filter((c) => !BUNDLED_CHARACTERS.some((b) => b.id === c.id)), ...BUNDLED_CHARACTERS]
    : library.characters;
}
