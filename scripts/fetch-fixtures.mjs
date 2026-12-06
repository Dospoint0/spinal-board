#!/usr/bin/env node
/**
 * Build the test content library from Esoteric Software's public Spine
 * example exports (spineboy, from EsotericSoftware/spine-runtimes).
 *
 * Nothing here is committed: downloads are cached in .fixtures/cache and the
 * library is laid out in .fixtures/library (both git-ignored). The test
 * server points LWPG_CONTENT at that library.
 *
 * The library deliberately mixes the folder layouts people actually drop in,
 * so the scanner is exercised the way real users use it:
 *
 *   characters/                     tab using the app's own convention
 *     hero40/hero40_00.skel         Spine 4.0 base ("normal")
 *     hero40/aim/hero40_aim_00.skel   variant in a subfolder
 *     hero40/hero40_cover_00.skel     variant flat next to the base
 *     hero41/hero41_00.skel         Spine 4.1 base
 *     hero42/hero42_00.skel         Spine 4.2 base (physics runtime)
 *   packs/                          tab: a game-rip style pack, one folder
 *     char000101/char000101.skel    per character named after its skeleton
 *     char000102/char000102.skel
 *   legacy/                         tab: older runtimes
 *     boy37/boy37.json              Spine 3.7 JSON skeleton
 *     boy38/boy38.skel              Spine 3.8 binary skeleton
 *   custom_assets/samples/          tab + subtab of media items (sample.png,
 *                                   sample.gif, sample.webm — tiny generated
 *                                   files committed in tests/fixtures/media)
 *   stress/img01.png … img32.png    enough items to hit the 30-sprite cap
 *   live2d/Haru/Haru.model3.json    a Live2D model entry (no runtime needed:
 *                                   the tests check it degrades cleanly)
 *
 * The atlas files reference their texture by name ("spineboy.png"), so the
 * texture keeps that name while the skeleton/atlas pair is renamed.
 *
 * Usage: node scripts/fetch-fixtures.mjs [--force]
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, copyFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const FIXTURES = join(ROOT, ".fixtures");
const CACHE = join(FIXTURES, "cache");
export const FIXTURE_LIBRARY = join(FIXTURES, "library");

const RAW = (branch, file) =>
  `https://raw.githubusercontent.com/EsotericSoftware/spine-runtimes/${branch}/examples/spineboy/export/${file}`;

async function cached(branch, file) {
  const dest = join(CACHE, branch, file);
  if (existsSync(dest)) return dest;
  const res = await fetch(RAW(branch, file));
  if (!res.ok) throw new Error(`download failed (HTTP ${res.status}): ${RAW(branch, file)}`);
  mkdirSync(dirname(dest), { recursive: true });
  writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
  return dest;
}

/** Place one skeleton (`.skel` or `.json`) + atlas + texture as `<dir>/<stem>.*`. */
async function place(branch, { source, ext }, dir, stem) {
  mkdirSync(dir, { recursive: true });
  copyFileSync(await cached(branch, `${source}.${ext}`), join(dir, `${stem}.${ext}`));
  copyFileSync(await cached(branch, "spineboy.atlas"), join(dir, `${stem}.atlas`));
  copyFileSync(await cached(branch, "spineboy.png"), join(dir, "spineboy.png"));
}

const MEDIA_FIXTURES = join(ROOT, "tests", "fixtures", "media");

export async function buildFixtureLibrary({ force = false } = {}) {
  const stamp = join(FIXTURES, "library.stamp");
  const VERSION = "6";
  if (!force && existsSync(stamp) && readFileSync(stamp, "utf8") === VERSION) return FIXTURE_LIBRARY;
  rmSync(FIXTURE_LIBRARY, { recursive: true, force: true });

  const pro = { source: "spineboy-pro", ext: "skel" };
  const ess = { source: "spineboy-ess", ext: "skel" };
  const C = join(FIXTURE_LIBRARY, "characters");
  await place("4.0", pro, join(C, "hero40"), "hero40_00");
  await place("4.0", ess, join(C, "hero40", "aim"), "hero40_aim_00");
  await place("4.0", ess, join(C, "hero40"), "hero40_cover_00");
  await place("4.1", pro, join(C, "hero41"), "hero41_00");
  await place("4.2", pro, join(C, "hero42"), "hero42_00");

  const P = join(FIXTURE_LIBRARY, "packs");
  await place("4.1", pro, join(P, "char000101"), "char000101");
  await place("4.1", ess, join(P, "char000102"), "char000102");

  const L = join(FIXTURE_LIBRARY, "legacy");
  await place("3.7", { source: "spineboy-ess", ext: "json" }, join(L, "boy37"), "boy37");
  await place("3.8", pro, join(L, "boy38"), "boy38");

  const M = join(FIXTURE_LIBRARY, "custom_assets", "samples");
  mkdirSync(M, { recursive: true });
  for (const f of ["sample.png", "sample.gif", "sample.webm"]) copyFileSync(join(MEDIA_FIXTURES, f), join(M, f));

  const B = join(FIXTURE_LIBRARY, "stress");
  mkdirSync(B, { recursive: true });
  for (let i = 1; i <= 32; i++) copyFileSync(join(MEDIA_FIXTURES, "sample.png"), join(B, `img${String(i).padStart(2, "0")}.png`));

  const H = join(FIXTURE_LIBRARY, "live2d", "Haru");
  mkdirSync(H, { recursive: true });
  writeFileSync(
    join(H, "Haru.model3.json"),
    JSON.stringify({ Version: 3, FileReferences: { Moc: "Haru.moc3", Textures: ["Haru.2048/texture_00.png"] } }, null, 2)
  );

  writeFileSync(stamp, VERSION);
  return FIXTURE_LIBRARY;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dir = await buildFixtureLibrary({ force: process.argv.includes("--force") });
  console.log(`fixture library ready: ${dir}`);
}
