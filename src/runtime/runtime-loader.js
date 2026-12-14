/**
 * Runtime selection for Spine skeletons (binary .skel AND .json).
 *
 * The vendored runtimes expose namespaced globals:
 *   - window.spine37  (spine-webgl 3.7.94, loads Spine 3.7.x .json)
 *   - window.spine38  (spine-webgl 3.8.95, loads Spine 3.8.x .skel/.json)
 *   - window.spine40  (spine-webgl 4.0.31, loads Spine 4.0.x .skel)
 *   - window.spine41  (spine-webgl 4.1.56, loads Spine 4.1.x .skel)
 *   - window.spine42  (spine-webgl 4.2.120, loads Spine 4.2.x .skel/.json)
 *
 * The binary formats differ between major versions (4.0 -> 4.1 changed the
 * format, 3.7 -> 3.8 differs too) and the runtimes do not branch on the
 * skeleton version, so each skeleton must be decoded by the runtime that
 * matches its own version header. JSON skeletons carry the version in their
 * "skeleton"."spine" field. We detect version + format from the file and
 * dispatch accordingly — no per-character configuration needed.
 *
 * INDEX
 *   detectSkeletonVersion     version string from a binary .skel header
 *   jsonSkeletonVersion       internal: version from a JSON skeleton
 *   detectSkeleton            format (json/binary) and version of a payload
 *   runtimeLabelFor           runtime label for a version (status text)
 *   pickRuntime               select a Spine runtime or throw a typed load error
 *   isLegacyRuntime           true for the 3.7/3.8 runtimes
 *   legacyAtlasTextureLoader  parse-only stand-in textures for 3.x atlases
 *   attachPageTexture         attach a real texture to a page (fixes 3.x UVs)
 */
import { RuntimeLoadError } from "./load-error.js";

/**
 * Version/label tables keyed by the skeleton's major.minor prefix.
 * Order matters for iteration; dispatch only uses direct lookups.
 */
const RUNTIMES_BY_MAJOR_MINOR = {
  "3.7": { global: "spine37", label: "3.7.94" },
  "3.8": { global: "spine38", label: "3.8.95" },
  "4.0": { global: "spine40", label: "4.0.31" },
  "4.1": { global: "spine41", label: "4.1.56" },
  "4.2": { global: "spine42", label: "4.2.120" },
};

/** The public version string the runtime understands ("3.8.99" -> "3.8"). */
const VERSION_RE = /^(\d+)\.(\d+)/;

function majorMinor(version) {
  const m = VERSION_RE.exec(version || "");
  return m ? `${m[1]}.${m[2]}` : "";
}

/**
 * Read the version string from a Spine binary .skel header.
 *
 * The header layout differs by export era (4.x: 8 raw hash bytes then the
 * version; 3.x: a length-prefixed hash then the version), so instead of
 * trusting one fixed offset we scan the first bytes for the version string
 * itself — a small length byte immediately followed by ASCII digits like
 * "4.0.47" / "3.8.99". Binary hashes are opaque bytes, so a false positive
 * before the real version is effectively impossible in this window.
 * @param {Uint8Array} bytes
 * @returns {string|null} e.g. "4.0.47", "3.8.99" or null if malformed.
 */
export function detectSkeletonVersion(bytes) {
  if (!bytes || bytes.length < 16) return null;
  const maxScan = Math.min(bytes.length - 3, 96);
  for (let i = 0; i < maxScan; i++) {
    const len = bytes[i];
    if (!len || len < 1 || len > 16 || i + 1 + len > bytes.length) continue;
    let s = "";
    for (let j = 0; j < len; j++) {
      const c = bytes[i + 1 + j];
      if (c < 32 || c > 126) break; // version string may share its length with the next field
      s += String.fromCharCode(c);
    }
    if (s.length < 4 || !VERSION_RE.test(s)) continue;
    return s;
  }
  return null;
}

/** Pull the version from a JSON skeleton's "skeleton"."spine" field. */
function jsonSkeletonVersion(text) {
  const m = /"spine"\s*:\s*"([^"]+)"/.exec(text || "");
  return m ? m[1] : null;
}

/**
 * Inspect a skeleton payload (bytes + decoded text) and report its format and
 * version. JSON skeletons are plain text beginning with '{' (games commonly
 * ship them misnamed with a .skel extension, which is why we sniff content).
 * @param {Uint8Array} bytes
 * @param {string} text decoded UTF-8 of `bytes`
 * @returns {{kind: "json"|"binary", version: string|null}}
 */
export function detectSkeleton(bytes, text) {
  const trimmed = String(text || "").trimStart();
  if (trimmed.startsWith("{")) {
    return { kind: "json", version: jsonSkeletonVersion(text) };
  }
  return { kind: "binary", version: detectSkeletonVersion(bytes) };
}

/** Human label for the runtime that decodes `version` (used in status text). */
export function runtimeLabelFor(version) {
  const info = RUNTIMES_BY_MAJOR_MINOR[majorMinor(version)];
  return info ? info.label : null;
}

/**
 * In:   skeleton version (string or null).
 * Out:  matching runtime namespace; throws a typed error if unsupported or missing.
 * Why:  the Spine runtime must decode skeletons with matching version semantics.
 */
export function pickRuntime(version) {
  const key = majorMinor(version);
  const info = RUNTIMES_BY_MAJOR_MINOR[key];
  if (!info) {
    throw new RuntimeLoadError({ errorCode: "spineVersionUnsupported", version });
  }
  const rt = window[info.global];
  if (!rt) {
    throw new RuntimeLoadError({ errorCode: "spineRuntimeMissing", runtime: info.label });
  }
  return rt;
}

/** True when `runtime` is a 3.x runtime (3.7/3.8 webgl bundles). */
export function isLegacyRuntime(runtime) {
  return runtime === window.spine37 || runtime === window.spine38;
}

/** Width and height (px) the legacy stand-in texture reports while parsing. */
const STAND_IN_PX = 1;

/**
 * In:   runtime namespace.
 * Out:  for 3.7/3.8, a loader returning a parse-only stand-in texture; else undefined.
 * Why:  the 3.x TextureAtlas constructor REQUIRES a loader and calls it while
 *       parsing; real GL textures are attached later (attachPageTexture).
 *       The 3.x parser takes the page size from the stand-in's getImage()
 *       (STAND_IN_PX), so region UVs come out in pixels until attachPageTexture.
 */
export function legacyAtlasTextureLoader(runtime) {
  if (!isLegacyRuntime(runtime)) return undefined;
  return () => ({
    setFilters() {},
    setWraps() {},
    setMagFilter() {},
    setMinFilter() {},
    setUWrap() {},
    setVWrap() {},
    bind() {},
    unbind() {},
    update() {},
    restore() {},
    dispose() {},
    getImage() {
      return { width: STAND_IN_PX, height: STAND_IN_PX };
    },
  });
}

/**
 * In:   page and atlas (parsed TextureAtlas), texture (real GLTexture of the page).
 * Out:  none; the page and its regions use the texture. Call once per page.
 * Why:  4.x pages have setTexture(). 3.x pages do not: every region must be
 *       repointed (the renderer reads region.texture), and the page size and
 *       region UVs, which the parser computed against the 1×1 stand-in
 *       (pixels, not 0..1), are rescaled to the real image size (B-019).
 */
export function attachPageTexture(page, texture, atlas) {
  if (typeof page.setTexture === "function") {
    page.setTexture(texture);
    return;
  }
  const { width, height } = texture.getImage();
  const sx = STAND_IN_PX / width;
  const sy = STAND_IN_PX / height;
  page.texture = texture;
  page.width = width;
  page.height = height;
  for (const region of atlas.regions) {
    if (region.page !== page) continue;
    region.texture = texture;
    region.u *= sx;
    region.u2 *= sx;
    region.v *= sy;
    region.v2 *= sy;
  }
}
