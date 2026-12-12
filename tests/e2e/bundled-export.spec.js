import { test, expect } from "playwright/test";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { buildPackage } from "../../scripts/export-package.mjs";

const id = "bundled/slasher-skeleton";
const source = "assets/examples/spine/slasher-skeleton";
const dest = "bundled/spine/slasher-skeleton";

function bakedScene(folder) {
  const html = readFileSync(join(folder, "index.html"), "utf8");
  return JSON.parse(html.match(/<script id="lwpg-scene" type="application\/json">(.*?)<\/script>/s)[1]);
}

test("server packages only a referenced bundled rig and keeps its CC0 notice", async ({}, testInfo) => {
  const opts = { contentDir: testInfo.outputPath("empty-library"), exportDir: testInfo.outputPath("exports") };
  const used = await buildPackage({
    ...opts,
    name: "With Slasher Skeleton",
    scene: { sprites: [{ characterId: id, variant: "not-a-bundled-variant" }, { characterId: id }] },
  });
  expect(used.sprites).toBe(2);
  expect(existsSync(used.zip)).toBe(true);
  const assetFiles = ["LICENSE-CC0.txt", "PROVENANCE.md", "slasher-skeleton.atlas", "slasher-skeleton.json", "slasher-skeleton.png"];
  expect(readdirSync(join(used.folder, dest)).sort()).toEqual(assetFiles);
  for (const file of assetFiles) {
    expect(readFileSync(join(used.folder, dest, file)).equals(readFileSync(join(source, file))), file).toBe(true);
  }
  const baked = bakedScene(used.folder);
  expect(baked.characters).toHaveLength(1);
  expect(baked.characters[0]).toMatchObject({
    id,
    kind: "spine",
    variant: "normal",
    variants: { normal: { skel: `${dest}/slasher-skeleton.json`, atlas: `${dest}/slasher-skeleton.atlas` } },
  });
  expect(baked.state.sprites.map((sprite) => sprite.variant)).toEqual(["normal", "normal"]);
  expect(existsSync(join(used.folder, "runtime/spine-4.2.120.LICENSE.txt"))).toBe(true);

  const unused = await buildPackage({ ...opts, name: "Without Slasher Skeleton", scene: { sprites: [] } });
  expect(existsSync(join(unused.folder, "bundled"))).toBe(false);
  expect(bakedScene(unused.folder).characters).toEqual([]);
});
