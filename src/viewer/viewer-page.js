/**
 * viewer-page.js: entry of the standalone viewer page (viewer.html, bundled to
 * dist/viewer/viewer.js). Mounts the asset configurer with the browser open
 * controls; never loads the scene editor, the server manifest or saved scenes.
 *
 * Test hook: window.__spinalViewer = { ready, inspect(), drawnPixels(), showOpened(options),
 *   getSaveData(), markSaved(id, hash) }. showOpened re-shows the last opened asset with
 *   embedded-host options (spineEdits, onSpineEdits, colour, onColour, onFileSaved, ...), so
 *   the host contract is testable without the editor; the page itself never passes them.
 */
import { createAssetConfigurer } from "./asset-configurer.js";
import { createAssetOpen } from "./asset-open.js";
import { createStandaloneSaving } from "./standalone-save.js";

let library = null;
let opened = null;
const saving = createStandaloneSaving({ getLibrary: () => library });
const configurer = createAssetConfigurer({
  host: document.getElementById("viewer"),
  saveAdapter: saving.adapter,
});
createAssetOpen({
  bar: configurer.bar,
  dropTarget: configurer.element,
  // Every scan produces a new source entry: unrelated same-named files must not share drafts.
  onOpened: (character, openedLibrary) => {
    library = openedLibrary;
    opened = character;
    configurer.showCharacter(character, { draftKey: character });
  },
  onMessage: configurer.setMessage,
});
saving.initialize();

window.__spinalViewer = {
  ready: true,
  inspect: configurer.inspect,
  drawnPixels: configurer.drawnPixels,
  /** In: showCharacter options. Out: whether a preview sprite was shown.
   * Why: diagnostics only; lets tests mount the last opened asset like an embedded host. */
  showOpened: (options = {}) => !!opened && !!configurer.showCharacter(opened, { draftKey: opened, ...options }),
  getSaveData: configurer.getSaveData,
  markSaved: configurer.markSaved,
};
