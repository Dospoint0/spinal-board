// Fixed public assets shipped by Spinal Board, independent of user libraries.
// Package paths use a separate top-level directory to avoid user-file collisions.
const id = "bundled/slasher-skeleton";
const name = "Slasher Skeleton";
const folder = "spine/slasher-skeleton";
const file = (filename) => Object.freeze({
  source: `assets/examples/${folder}/${filename}`,
  destination: `bundled/${folder}/${filename}`,
});
const skel = file("slasher-skeleton.json");
const atlas = file("slasher-skeleton.atlas");
const files = Object.freeze([
  skel,
  atlas,
  file("slasher-skeleton.png"),
  file("LICENSE-CC0.txt"),
  file("PROVENANCE.md"),
]);
const variants = (pathKey) => Object.freeze({
  normal: Object.freeze({ skel: skel[pathKey], atlas: atlas[pathKey] }),
});

export const BUNDLED_CHARACTERS = Object.freeze([Object.freeze({
  id,
  name,
  kind: "spine",
  tab: "examples",
  folderPath: Object.freeze(["spine"]),
  variants: variants("source"),
})]);

const packaged = Object.freeze({
  files,
  entry: Object.freeze({ id, name, kind: "spine", variant: "normal", variants: variants("destination") }),
});

/** Exact allowlist of package files; never infer a path from a scene or import. */
export function bundledWallpaperAsset(characterId) {
  return characterId === id ? packaged : null;
}
