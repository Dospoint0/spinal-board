/**
 * viewer-page.js: entry of the standalone viewer page (viewer.html, bundled to
 * dist/viewer/viewer.js). Mounts the asset configurer with the browser open
 * controls; never loads the scene editor, the server manifest or saved scenes.
 *
 * Test hook: window.__spinalViewer = { ready, inspect(), drawnPixels() }.
 */
import { createAssetConfigurer } from "./asset-configurer.js";
import { createAssetOpen } from "./asset-open.js";

const configurer = createAssetConfigurer({ host: document.getElementById("viewer") });
createAssetOpen({
  bar: configurer.bar,
  dropTarget: configurer.element,
  // Every scan produces a new source entry: unrelated same-named files must not share drafts.
  onOpened: (character) => configurer.showCharacter(character, { draftKey: character }),
  onMessage: configurer.setMessage,
});

window.__spinalViewer = {
  ready: true,
  inspect: configurer.inspect,
  drawnPixels: configurer.drawnPixels,
};
