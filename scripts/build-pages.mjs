#!/usr/bin/env node
/** Build and stage a GitHub Pages artifact. Prints its absolute path to stdout. */
import { execFileSync } from "node:child_process";
import { copyFile, cp, mkdir, mkdtemp, realpath, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = await realpath(fileURLToPath(new URL("..", import.meta.url)));
const out = join(root, "out");

// Build all browser entries directly; npm's prebuild would run Cubism tooling.
execFileSync(process.execPath, ["esbuild.config.mjs"], { cwd: root, stdio: ["ignore", 2, 2] });

// Do not copy whole dist/vendor trees. Browser exports fetch the static bundle
// and licenses at their original relative URLs; wallpaper.html uses the live bundle.
const files = [
  "index.html",
  "style.css",
  "viewer.html",
  "wallpaper.html",
  "dist/editor/editor.js",
  "dist/viewer/viewer.js",
  "dist/template/wallpaper.js",
  "dist/template-static/wallpaper.js",
  ...["3.7.94", "3.8.95", "4.0.31", "4.1.56", "4.2.120"].flatMap((version) => [
    `vendor/spine-${version}/spine-webgl.global.js`,
    `vendor/spine-${version}/LICENSE`,
  ]),
  "vendor/spine-4.0.31/spine-webgl.min.js",
  "vendor/spine-4.1.56/spine-webgl.min.js",
];

for (const file of files) {
  const source = join(root, file);
  if (await realpath(source) !== source || !(await stat(source)).isFile()) {
    throw new Error(`Refusing to publish a symlink or non-file: ${file}`);
  }
}

await mkdir(out, { recursive: true });
if (await realpath(out) !== out) throw new Error("Refusing to stage Pages through a symlinked out directory");
const stage = await mkdtemp(join(out, "pages-"));
for (const file of files) {
  const target = join(stage, file);
  await mkdir(dirname(target), { recursive: true });
  await copyFile(join(root, file), target);
}

// Bundled art, sounds and fonts (with their licences and assets/CREDITS.md).
const assetsSource = join(root, "assets");
if (await realpath(assetsSource) !== assetsSource) throw new Error("Refusing to publish a symlinked assets directory");
await cp(assetsSource, join(stage, "assets"), { recursive: true, dereference: false, verbatimSymlinks: false });
console.log(stage);
