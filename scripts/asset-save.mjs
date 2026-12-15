/**
 * asset-save.mjs: session-scoped safe asset writer with grants, undo history and private backups.
 *
 * INDEX
 *   createAssetSaveService   create the writer service (grants, save, undo, close/dispose)
 *   AssetSaveError           structured error carrying HTTP status, code and safe message
 *   _isInside                true when a canonical path stays under a root
 *   _safeRelativePath        validate a portable content-relative path
 *   _normalizeContentUrl     map a manifest URL (with or without library/) to a relative path
 *   _sha256                  lowercase SHA-256 hex digest of bytes
 *   _lstatOrNull             lstat a path, returning null when it is absent
 *   _createBackupRoot        create the private 0700 backup directory outside content/grants
 *   _contentRoot             canonicalize and check the current content folder
 *   _destinationRoot         resolve in-place content root or a granted separate root
 *   _resolveContentSource    verify a source file exists, is regular and stays inside content
 *   _inspectDestination      verify destination containment and reject symlink components/targets
 *   _readCurrentTarget       read a destination's current bytes and hash, or absent
 *   _ensureParents           create missing destination directories without following symlinks
 *   _writeAtomic             write a 0600 exclusive temp file in the target directory, then rename
 *   _deleteBackupFiles       best-effort removal of backup files for output records
 *   _cleanupCreatedDirs      best-effort removal of empty directories created by a save
 *   _validateEnvelope        validate mode/kind/baseHash/grantId on a save payload
 *   _planSpine               derive exact Spine files and companion bytes from the atlas
 *   _planPng                 validate PNG data and derive its single output
 *   _preflightDestinations   verify every planned output and read its current state
 *   _checkConflicts          enforce baseHash/lastWritten overwrite rules before any write
 *   _createBackups           store prior bytes privately before modifying outputs
 *   _writeChanged            create directories and atomically write changed outputs with rollback
 *   _currentHashForUndo      safely hash a history output before undoing it
 *   _restoreOutput           restore prior bytes or remove a newly created output
 *
 * NOTES
 *   - Grants are in-memory capabilities for existing directories canonicalized by realpath.
 *   - Backups live only under a mkdtemp directory (0700) chosen outside content and grants;
 *     backup files are 0600 and are removed on undo and on service close/dispose.
 *   - Every save validates all inputs, sources, destinations and conflicts before writing;
 *     a failed write rolls back files already changed in that save.
 *   - Public keys are opaque and reused for the same destination root + logical asset path.
 */
import { createHash, randomBytes } from "node:crypto";
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  statSync,
} from "node:fs";
import {
  chmod,
  lstat,
  mkdir,
  open,
  readFile,
  realpath,
  rename,
  rmdir,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { spineSavePaths } from "../src/library/spine-save-paths.js";
import { encodeCompanionBytes } from "../src/runtime/companion-encode.js";

const MAX_ATLAS_BYTES = 2 * 1024 * 1024;
const MAX_PNG_BYTES = 32 * 1024 * 1024;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/**
 * In:   HTTP status, machine-readable code and a safe human message.
 * Out:  Error carrying public `status`, `code` and `message` fields.
 * Why:  service calls and HTTP routes share one structured error contract.
 */
export class AssetSaveError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = "AssetSaveError";
    this.status = status;
    this.code = code;
    Object.defineProperty(this, "message", {
      value: message,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
}

/**
 * In:   root and candidate canonical absolute paths.
 * Out:  true when candidate is root or stays under root.
 * Why:  containment checks must compare canonical paths with a path boundary.
 */
function _isInside(root, candidate) {
  if (typeof root !== "string" || typeof candidate !== "string") return false;
  const rel = relative(root, candidate);
  return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

/**
 * In:   one path segment.
 * Out:  true when the segment is portable and cannot alias a Windows device or strip characters.
 * Why:  saved paths must stay safe on both POSIX and the Windows desktop app.
 */
function _portableSegment(part) {
  return !!part && !/[<>"|?*]|[ .]$/u.test(part)
    && !/^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])$/iu.test(part.split(".")[0].trimEnd());
}

/**
 * In:   untrusted relative path.
 * Out:  the unchanged safe relative path, or null when absolute/traversing/unsafe.
 * Why:  a save output must never reinterpret a caller-controlled path segment.
 */
function _safeRelativePath(path) {
  if (typeof path !== "string" || !path.length) return null;
  if (path.startsWith("/") || path.includes("\\") || /[:\x00-\x1f\x7f]/.test(path)) return null;
  for (const part of path.split("/")) {
    if (!part || part === "." || part === ".." || !_portableSegment(part)) return null;
  }
  return path;
}

/**
 * In:   a server manifest URL (with or without leading library/, or /library/).
 * Out:  validated content-relative path, or null when invalid.
 * Why:  manifest URLs mount the library under library/ while saves address content-relative paths.
 */
function _normalizeContentUrl(raw) {
  if (typeof raw !== "string" || !raw) return null;
  if (/[\x00-\x1f\x7f]/.test(raw) || raw.includes("\\") || raw.includes(":")) return null;
  let value = raw;
  if (value.startsWith("/library/")) value = value.slice(1);
  else if (value.startsWith("/")) return null;
  if (value.startsWith("library/")) value = value.slice("library/".length);
  return _safeRelativePath(value);
}

/**
 * In:   bytes (Buffer or Uint8Array).
 * Out:  lowercase SHA-256 hex digest.
 * Why:  conflict checks and undo compare file contents by hash, not timestamps.
 */
function _sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

/**
 * In:   absolute filesystem path.
 * Out:  lstat result, or null when the path does not exist.
 * Why:  destination checks must detect symlinks without following them.
 */
async function _lstatOrNull(target) {
  try {
    return await lstat(target);
  } catch (err) {
    if (err && err.code === "ENOENT") return null;
    throw err;
  }
}

/**
 * In:   optional backup parent directory and the initial content directory.
 * Out:  canonical absolute path of a fresh private 0700 backup directory.
 * Why:  backups must be private and never stored inside the content library.
 */
function _createBackupRoot(backupParent, contentDirPath) {
  const parent = backupParent == null || backupParent === ""
    ? tmpdir()
    : resolve(String(backupParent));
  try {
    mkdirSync(parent, { recursive: true, mode: 0o700 });
  } catch {
    throw new AssetSaveError(500, "backup_unavailable", "Private backup storage is unavailable.");
  }
  let realParent;
  try {
    realParent = realpathSync(parent);
  } catch {
    throw new AssetSaveError(500, "backup_unavailable", "Private backup storage is unavailable.");
  }
  let realContent = null;
  try {
    realContent = realpathSync(resolve(contentDirPath));
  } catch {
    /* content folder may not exist yet */
  }
  if (realContent && _isInside(realContent, realParent)) {
    throw new AssetSaveError(500, "unsafe_backup_location", "Private backup storage must stay outside the content folder.");
  }
  let root;
  try {
    root = mkdtempSync(join(realParent, "spinal-save-"));
    chmodSync(root, 0o700);
  } catch {
    throw new AssetSaveError(500, "backup_unavailable", "Private backup storage is unavailable.");
  }
  let realRoot;
  try {
    realRoot = realpathSync(root);
  } catch {
    try { rmSync(root, { recursive: true, force: true }); } catch { /* best effort */ }
    throw new AssetSaveError(500, "backup_unavailable", "Private backup storage is unavailable.");
  }
  if (realContent && _isInside(realContent, realRoot)) {
    try { rmSync(realRoot, { recursive: true, force: true }); } catch { /* best effort */ }
    throw new AssetSaveError(500, "unsafe_backup_location", "Private backup storage must stay outside the content folder.");
  }
  return realRoot;
}

/**
 * In:   configured content folder and the private backup root.
 * Out:  canonical realpath of the current content directory.
 * Why:  every save must compare sources and destinations against the canonical library root.
 */
async function _contentRoot(configured, backupRoot) {
  let real;
  try {
    real = await realpath(resolve(configured));
  } catch {
    throw new AssetSaveError(500, "content_unavailable", "The content folder is unavailable.");
  }
  let info;
  try {
    info = await stat(real);
  } catch {
    throw new AssetSaveError(500, "content_unavailable", "The content folder is unavailable.");
  }
  if (!info.isDirectory()) {
    throw new AssetSaveError(500, "content_unavailable", "The content folder is unavailable.");
  }
  const st = await _lstatOrNull(real);
  if (!st || st.isSymbolicLink() || !st.isDirectory()) {
    throw new AssetSaveError(403, "unsafe_destination", "The content folder is not safe.");
  }
  if (_isInside(real, backupRoot)) {
    throw new AssetSaveError(500, "unsafe_backup_location", "Private backup storage must stay outside the content folder.");
  }
  return real;
}

/**
 * In:   save mode, optional grant id, canonical content root and the grants map.
 * Out:  canonical destination root path.
 * Why:  in-place saves target content, while separate saves require a live user grant.
 */
async function _destinationRoot(mode, grantId, contentRoot, grants) {
  if (mode === "inplace") return contentRoot;
  const grant = grants.get(grantId);
  if (!grant) throw new AssetSaveError(403, "invalid_grant", "The destination folder is not granted.");
  let real;
  try {
    real = await realpath(grant.path);
  } catch {
    throw new AssetSaveError(404, "grant_folder_missing", "The destination folder no longer exists.");
  }
  if (real !== grant.path) {
    throw new AssetSaveError(403, "unsafe_destination", "The destination folder changed after it was granted.");
  }
  let info;
  try {
    info = await stat(real);
  } catch {
    throw new AssetSaveError(404, "grant_folder_missing", "The destination folder no longer exists.");
  }
  if (!info.isDirectory()) {
    throw new AssetSaveError(400, "invalid_folder", "The destination path is not a folder.");
  }
  const st = await _lstatOrNull(real);
  if (!st || st.isSymbolicLink() || !st.isDirectory()) {
    throw new AssetSaveError(403, "unsafe_destination", "The destination folder is not safe.");
  }
  return real;
}

/**
 * In:   canonical content root and a safe content-relative source path.
 * Out:  { abs, size } for the canonical source file.
 * Why:  sources must exist as regular files and their realpath must stay inside the library.
 */
async function _resolveContentSource(contentRoot, rel) {
  if (!_safeRelativePath(rel)) {
    throw new AssetSaveError(400, "invalid_path", "Asset path is not a safe relative path.");
  }
  const abs = join(contentRoot, ...rel.split("/"));
  if (!_isInside(contentRoot, abs) || abs === contentRoot) {
    throw new AssetSaveError(403, "path_not_allowed", "Asset path is outside the content library.");
  }
  let real;
  let info;
  try {
    real = await realpath(abs);
  } catch {
    throw new AssetSaveError(404, "source_missing", "A required asset file is missing.");
  }
  if (!_isInside(contentRoot, real) || real === contentRoot) {
    throw new AssetSaveError(403, "path_not_allowed", "Asset path is outside the content library.");
  }
  try {
    info = await stat(real);
  } catch {
    throw new AssetSaveError(404, "source_missing", "A required asset file is missing.");
  }
  if (!info.isFile()) {
    throw new AssetSaveError(400, "invalid_source", "A required asset path is not a regular file.");
  }
  return { abs: real, size: info.size };
}

/**
 * In:   canonical destination root and a safe relative output path.
 * Out:  { path, exists } with no symlink components or symlink/irregular target.
 * Why:  output paths must not escape the root or redirect writes through links.
 */
async function _inspectDestination(root, rel) {
  if (!_safeRelativePath(rel)) {
    throw new AssetSaveError(400, "invalid_path", "Destination path is not a safe relative path.");
  }
  const parts = rel.split("/");
  let cursor = root;
  for (let i = 0; i < parts.length - 1; i++) {
    cursor = join(cursor, parts[i]);
    if (!_isInside(root, cursor)) {
      throw new AssetSaveError(403, "path_not_allowed", "Destination path is outside the granted folder.");
    }
    const info = await _lstatOrNull(cursor);
    if (!info) break;
    if (info.isSymbolicLink()) {
      throw new AssetSaveError(403, "unsafe_destination", "Destination path contains a symbolic link.");
    }
    if (!info.isDirectory()) {
      throw new AssetSaveError(409, "path_conflict", "Destination path conflicts with an existing file.");
    }
  }
  const abs = join(root, ...parts);
  if (!_isInside(root, abs) || abs === root) {
    throw new AssetSaveError(403, "path_not_allowed", "Destination path is outside the granted folder.");
  }
  const info = await _lstatOrNull(abs);
  if (info) {
    if (info.isSymbolicLink()) {
      throw new AssetSaveError(403, "unsafe_destination", "Destination is a symbolic link.");
    }
    if (!info.isFile()) {
      throw new AssetSaveError(409, "path_conflict", "Destination is not a regular file.");
    }
    return { path: abs, exists: true };
  }
  return { path: abs, exists: false };
}

/**
 * In:   inspected destination.
 * Out:  { exists, bytes, hash } for the current target.
 * Why:  conflict checks need the exact bytes and SHA-256 of what is on disk now.
 */
async function _readCurrentTarget(inspected) {
  if (!inspected.exists) return { exists: false, bytes: null, hash: null };
  let bytes;
  try {
    bytes = await readFile(inspected.path);
  } catch (err) {
    if (err && err.code === "ENOENT") return { exists: false, bytes: null, hash: null };
    throw err;
  }
  return { exists: true, bytes, hash: _sha256(bytes) };
}

/**
 * In:   canonical destination root, safe relative directory path, created-dirs set.
 * Out:  none; creates missing parent directories safely.
 * Why:  separate saves may need nested folders, but must never follow a symlink component.
 */
async function _ensureParents(root, relDir, createdDirs) {
  if (!relDir) return;
  let cursor = root;
  for (const part of relDir.split("/")) {
    cursor = join(cursor, part);
    if (!_isInside(root, cursor)) {
      throw new AssetSaveError(403, "path_not_allowed", "Destination path is outside the granted folder.");
    }
    const info = await _lstatOrNull(cursor);
    if (info) {
      if (info.isSymbolicLink()) {
        throw new AssetSaveError(403, "unsafe_destination", "Destination path contains a symbolic link.");
      }
      if (!info.isDirectory()) {
        throw new AssetSaveError(409, "path_conflict", "Destination path conflicts with an existing file.");
      }
      continue;
    }
    let made = false;
    try {
      await mkdir(cursor, { mode: 0o755 });
      made = true;
    } catch (err) {
      if (!err || err.code !== "EEXIST") throw err;
    }
    const after = await _lstatOrNull(cursor);
    if (!after || after.isSymbolicLink() || !after.isDirectory()) {
      throw new AssetSaveError(403, "unsafe_destination", "Destination path contains a symbolic link.");
    }
    if (made) createdDirs.add(cursor);
  }
}

/**
 * In:   target absolute path and bytes to write.
 * Out:  none; replaces the target atomically with a 0600 file.
 * Why:  a crash or failure must not leave a half-written asset or follow a symlink target.
 */
async function _writeAtomic(targetPath, bytes) {
  const tmp = join(dirname(targetPath), `.spinal-save-${randomBytes(8).toString("hex")}.tmp`);
  let handle = null;
  try {
    handle = await open(tmp, "wx", 0o600);
    await handle.writeFile(bytes);
    await handle.close();
    handle = null;
    try { await chmod(tmp, 0o600); } catch { /* mode already set on creation */ }
    const current = await _lstatOrNull(targetPath);
    if (current && (current.isSymbolicLink() || !current.isFile())) {
      throw new AssetSaveError(403, "unsafe_destination", "The destination is not a safe file.");
    }
    await rename(tmp, targetPath);
  } catch (err) {
    if (handle) {
      try { await handle.close(); } catch { /* best effort */ }
    }
    try { await unlink(tmp); } catch { /* best effort */ }
    throw err;
  }
}

/**
 * In:   output records that may have backupFile paths.
 * Out:  none; removes their backup files best effort.
 * Why:  failed saves and undone history entries must not leave private copies behind.
 */
async function _deleteBackupFiles(outputs) {
  for (const out of outputs) {
    if (!out.backupFile) continue;
    try { await unlink(out.backupFile); } catch { /* best effort */ }
  }
}

/**
 * In:   iterable of absolute directories created by a save.
 * Out:  none; removes empty directories in reverse creation order.
 * Why:  undo and failed saves should not leave empty destination folders behind.
 */
async function _cleanupCreatedDirs(createdDirs) {
  const dirs = [...createdDirs].reverse();
  for (const dir of dirs) {
    try { await rmdir(dir); } catch { /* non-empty or already gone */ }
  }
}

/**
 * In:   untrusted save payload.
 * Out:  { mode, kind, baseHash, grantId } after validating envelope fields.
 * Why:  every save needs a valid mode, asset kind, explicit baseHash property and grant when separate.
 */
function _validateEnvelope(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new AssetSaveError(400, "invalid_payload", "Save payload must be a JSON object.");
  }
  if (payload.mode !== "inplace" && payload.mode !== "separate") {
    throw new AssetSaveError(400, "invalid_mode", "Save mode must be inplace or separate.");
  }
  if (payload.kind !== "spine" && payload.kind !== "png") {
    throw new AssetSaveError(400, "invalid_kind", "Asset kind must be spine or png.");
  }
  if (!Object.prototype.hasOwnProperty.call(payload, "baseHash")) {
    throw new AssetSaveError(400, "missing_base_hash", "baseHash is required (null when the target should not exist).");
  }
  let baseHash = payload.baseHash;
  if (baseHash !== null) {
    if (typeof baseHash !== "string" || !/^[0-9a-f]{64}$/i.test(baseHash)) {
      throw new AssetSaveError(400, "invalid_base_hash", "baseHash must be null or a SHA-256 hex digest.");
    }
    baseHash = baseHash.toLowerCase();
  }
  let grantId = null;
  if (payload.mode === "separate") {
    if (typeof payload.grantId !== "string" || !payload.grantId) {
      throw new AssetSaveError(400, "grant_required", "Separate saves require a grantId.");
    }
    grantId = payload.grantId;
  }
  return { mode: payload.mode, kind: payload.kind, baseHash, grantId };
}

/**
 * In:   validated payload and canonical content root.
 * Out:  plan { kind, logical, outputs, targetPath, targetHash } for a Spine save.
 * Why:  the atlas and companion determine the exact files; unreferenced siblings are never copied.
 */
async function _planSpine(payload, contentRoot) {
  const asset = payload.asset;
  if (!asset || typeof asset !== "object" || Array.isArray(asset)) {
    throw new AssetSaveError(400, "invalid_asset", "Spine saves require an asset with skel and atlas.");
  }
  const skelRel = _normalizeContentUrl(asset.skel);
  const atlasRel = _normalizeContentUrl(asset.atlas);
  if (!skelRel || !atlasRel) {
    throw new AssetSaveError(400, "invalid_path", "Spine asset paths must be safe content-relative paths.");
  }
  let companionUrlRel;
  if (asset.companion !== undefined && asset.companion !== null) {
    companionUrlRel = _normalizeContentUrl(asset.companion);
    if (!companionUrlRel) {
      throw new AssetSaveError(400, "invalid_path", "Spine companion path must be a safe content-relative path.");
    }
  }
  const atlasSource = await _resolveContentSource(contentRoot, atlasRel);
  if (atlasSource.size > MAX_ATLAS_BYTES) {
    throw new AssetSaveError(413, "atlas_too_large", "The atlas file is too large.");
  }
  let atlasRaw;
  try {
    atlasRaw = await readFile(atlasSource.abs);
  } catch {
    throw new AssetSaveError(404, "source_missing", "A required asset file is missing.");
  }
  if (atlasRaw.length > MAX_ATLAS_BYTES) {
    throw new AssetSaveError(413, "atlas_too_large", "The atlas file is too large.");
  }
  let atlasText;
  try {
    atlasText = new TextDecoder("utf-8", { fatal: true }).decode(atlasRaw);
  } catch {
    throw new AssetSaveError(400, "invalid_atlas", "The atlas is not valid UTF-8 text.");
  }
  const variant = { skel: skelRel, atlas: atlasRel };
  if (companionUrlRel !== undefined) variant.companion = companionUrlRel;
  const pathPlan = spineSavePaths(variant, atlasText);
  if (!pathPlan) {
    throw new AssetSaveError(400, "invalid_spine_plan", "The Spine asset does not resolve to a safe file plan.");
  }
  const companionBytes = encodeCompanionBytes(payload.companion);
  if (!companionBytes) {
    throw new AssetSaveError(400, "invalid_companion", "The companion draft is not a valid v1 companion.");
  }
  const companionBuffer = Buffer.from(companionBytes);
  const sourceRels = [pathPlan.skeleton, pathPlan.atlas, ...pathPlan.textures];
  for (const rel of sourceRels) {
    if (!_safeRelativePath(rel)) {
      throw new AssetSaveError(400, "invalid_spine_plan", "The Spine asset does not resolve to a safe file plan.");
    }
  }
  const sources = new Map();
  for (const rel of sourceRels) {
    if (rel === pathPlan.atlas) {
      sources.set(rel, { info: atlasSource, bytes: atlasRaw });
    } else {
      const info = await _resolveContentSource(contentRoot, rel);
      sources.set(rel, { info, bytes: null });
    }
  }
  const outputs = [];
  if (payload.mode === "inplace") {
    outputs.push({ rel: pathPlan.companion, bytes: companionBuffer });
  } else {
    for (const rel of sourceRels) {
      const src = sources.get(rel);
      let bytes = src.bytes;
      if (!bytes) {
        try {
          bytes = await readFile(src.info.abs);
        } catch {
          throw new AssetSaveError(404, "source_missing", "A required asset file is missing.");
        }
      }
      outputs.push({ rel, bytes });
    }
    outputs.push({ rel: pathPlan.companion, bytes: companionBuffer });
  }
  return {
    kind: "spine",
    logical: pathPlan.skeleton,
    outputs,
    targetPath: pathPlan.companion,
    targetHash: _sha256(companionBuffer),
  };
}

/**
 * In:   validated PNG payload and canonical content root.
 * Out:  plan { kind, logical, outputs, targetPath, targetHash } for a PNG save.
 * Why:  edited bytes must be a bounded PNG for an existing content image path.
 */
async function _planPng(payload, contentRoot) {
  const rel = _normalizeContentUrl(payload.url);
  if (!rel || !/\.png$/i.test(rel)) {
    throw new AssetSaveError(400, "invalid_path", "PNG saves require a safe .png content path.");
  }
  await _resolveContentSource(contentRoot, rel);
  const data = payload.pngData;
  if (typeof data !== "string" || !data) {
    throw new AssetSaveError(400, "invalid_png", "pngData must be non-empty base64 PNG data.");
  }
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(data) || data.length % 4 !== 0) {
    throw new AssetSaveError(400, "invalid_png", "pngData must be valid base64.");
  }
  const padding = data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0;
  if ((data.length / 4) * 3 - padding > MAX_PNG_BYTES) {
    throw new AssetSaveError(413, "png_too_large", "The PNG data is too large.");
  }
  let bytes;
  try {
    bytes = Buffer.from(data, "base64");
  } catch {
    throw new AssetSaveError(400, "invalid_png", "pngData must be valid base64.");
  }
  if (bytes.length > MAX_PNG_BYTES) {
    throw new AssetSaveError(413, "png_too_large", "The PNG data is too large.");
  }
  if (bytes.length < PNG_SIGNATURE.length || !bytes.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
    throw new AssetSaveError(400, "invalid_png", "The PNG data has an invalid signature.");
  }
  return {
    kind: "png",
    logical: rel,
    outputs: [{ rel, bytes }],
    targetPath: rel,
    targetHash: _sha256(bytes),
  };
}

/**
 * In:   canonical destination root and planned outputs.
 * Out:  none; attaches destPath, newHash and current target state to every output.
 * Why:  all destinations must be safe and read before any conflict decision or write.
 */
async function _preflightDestinations(destRoot, outputs) {
  const seen = new Set();
  for (const out of outputs) {
    if (!_safeRelativePath(out.rel)) {
      throw new AssetSaveError(400, "invalid_path", "Output path is not a safe relative path.");
    }
    const inspected = await _inspectDestination(destRoot, out.rel);
    if (seen.has(inspected.path)) {
      throw new AssetSaveError(400, "invalid_plan", "The save plan repeats an output path.");
    }
    seen.add(inspected.path);
    out.destPath = inspected.path;
    out.newHash = _sha256(out.bytes);
    out.current = await _readCurrentTarget(inspected);
  }
}

/**
 * In:   mode, baseHash, planned outputs and the service's lastWritten map.
 * Out:  none; marks unchanged outputs or throws a 409 conflict before any write.
 * Why:  in-place writes require baseHash/lastWritten proof; separate writes never clobber foreign files.
 */
function _checkConflicts(mode, baseHash, outputs, lastWritten) {
  for (const out of outputs) {
    const currentHash = out.current.exists ? out.current.hash : null;
    const last = lastWritten.get(out.destPath);
    const matchesLast = last !== undefined && currentHash === last;
    if (mode === "inplace") {
      if (!(currentHash === baseHash || matchesLast)) {
        throw new AssetSaveError(409, "conflict", "The file changed on disk since it was read.");
      }
    } else if (out.current.exists && currentHash !== out.newHash) {
      if (!matchesLast) {
        throw new AssetSaveError(409, "overwrite_conflict", "The destination already contains a different file.");
      }
    }
    out.unchanged = out.current.exists && currentHash === out.newHash;
  }
}

/**
 * In:   changed outputs, private backup root and an entry id.
 * Out:  none; stores each existing target's prior bytes in mode-0600 backup files.
 * Why:  undo and rollback need the exact prior bytes without retaining them inside content or grants.
 */
async function _createBackups(changed, backupRoot, entryId) {
  const files = [];
  try {
    try {
      mkdirSync(backupRoot, { mode: 0o700 });
    } catch (err) {
      if (!err || err.code !== "EEXIST") {
        throw new AssetSaveError(500, "backup_failed", "Could not store a private backup.");
      }
    }
    try { chmodSync(backupRoot, 0o700); } catch { /* keep directory private */ }
    for (let i = 0; i < changed.length; i++) {
      const out = changed[i];
      if (!out.current.exists) {
        out.backupFile = null;
        continue;
      }
      const file = join(backupRoot, `${entryId}-${i}.bak`);
      out.backupFile = file;
      files.push(file);
      await writeFile(file, out.current.bytes, { flag: "wx", mode: 0o600 });
      await chmod(file, 0o600);
    }
  } catch {
    for (const file of files) {
      try { await unlink(file); } catch { /* best effort */ }
    }
    throw new AssetSaveError(500, "backup_failed", "Could not store a private backup.");
  }
}

/**
 * In:   destination root and changed outputs with backup metadata.
 * Out:  { createdDirs } after writing every changed output.
 * Why:  writes are atomic per file, and a later failure restores already changed files.
 */
async function _writeChanged(destRoot, changed) {
  const createdDirs = new Set();
  const written = [];
  try {
    for (const out of changed) {
      const slash = out.rel.lastIndexOf("/");
      const dirRel = slash >= 0 ? out.rel.slice(0, slash) : "";
      await _ensureParents(destRoot, dirRel, createdDirs);
      await _inspectDestination(destRoot, out.rel);
      await _writeAtomic(out.destPath, out.bytes);
      written.push(out);
    }
  } catch (err) {
    for (let i = written.length - 1; i >= 0; i--) {
      const out = written[i];
      try {
        if (out.current.exists) {
          await _writeAtomic(out.destPath, out.current.bytes);
        } else {
          try { await unlink(out.destPath); } catch { /* best effort */ }
        }
      } catch {
        /* keep rolling back the rest */
      }
    }
    await _cleanupCreatedDirs(createdDirs);
    throw err;
  }
  return { createdDirs };
}

/**
 * In:   history entry root, relative path and post-write hash.
 * Out:  current SHA-256 on disk (or null when absent); throws 409 on changed/unsafe state.
 * Why:  undo must verify every touched file still matches what the service wrote.
 */
async function _currentHashForUndo(root, rel, postHash) {
  const conflict = () => new AssetSaveError(409, "conflict", "The saved file changed on disk; undo cancelled.");
  let rootInfo;
  try {
    rootInfo = await lstat(root);
  } catch {
    throw conflict();
  }
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) throw conflict();
  try {
    if (await realpath(root) !== root) throw conflict();
  } catch (err) {
    if (err instanceof AssetSaveError) throw err;
    throw conflict();
  }
  const parts = rel.split("/");
  let cursor = root;
  for (let i = 0; i < parts.length - 1; i++) {
    cursor = join(cursor, parts[i]);
    const info = await _lstatOrNull(cursor);
    if (!info) throw conflict();
    if (info.isSymbolicLink() || !info.isDirectory()) throw conflict();
  }
  const target = join(root, ...parts);
  let info;
  try {
    info = await lstat(target);
  } catch (err) {
    if (err && err.code === "ENOENT") throw conflict();
    throw conflict();
  }
  if (info.isSymbolicLink() || !info.isFile()) throw conflict();
  let bytes;
  try {
    bytes = await readFile(target);
  } catch {
    throw conflict();
  }
  const hash = _sha256(bytes);
  if (hash !== postHash) throw conflict();
  return hash;
}

/**
 * In:   history output record and its prior bytes (or null when absent).
 * Out:  none; restores the file atomically or deletes a newly created file.
 * Why:  undo steps back through one saved state without leaving temp files.
 */
async function _restoreOutput(out, priorBytes) {
  if (priorBytes) {
    await _inspectDestination(out.root, out.rel);
    await _writeAtomic(out.path, priorBytes);
  } else {
    await _inspectDestination(out.root, out.rel);
    try { await unlink(out.path); } catch (err) {
      if (!err || err.code !== "ENOENT") throw err;
    }
  }
}

/**
 * In:   service options { contentDir, backupParent? }.
 * Out:  service { grantFolder, save, undo, close, dispose, setContentDir }.
 * Why:  serve.mjs and tests need a session-scoped writer with grants, history and private backups.
 */
export function createAssetSaveService({ contentDir, backupParent } = {}) {
  if (typeof contentDir !== "string" || !contentDir) {
    throw new AssetSaveError(400, "invalid_content_dir", "A content folder is required.");
  }
  let contentDirPath = resolve(contentDir);
  let closed = false;
  const backupRoot = _createBackupRoot(backupParent, contentDirPath);
  const grants = new Map();
  const recordsByTarget = new Map();
  const keyToRecord = new Map();
  const lastWritten = new Map();

  /** In: none. Out: none; throws when the service has been closed. Why: closed cleanup invalidates state. */
  function _assertOpen() {
    if (closed) throw new AssetSaveError(500, "service_closed", "The save session is closed.");
  }

  /**
   * In:   none.
   * Out:  fresh opaque public key.
   * Why:  clients receive a capability-like undo key that does not reveal filesystem paths.
   */
  function _newKey() {
    let key;
    do {
      key = `s_${randomBytes(18).toString("hex")}`;
    } while (keyToRecord.has(key));
    return key;
  }

  /**
   * In:   asset kind, mode, destination root and logical asset path.
   * Out:  stable internal target key.
   * Why:  repeated saves of the same asset to the same destination root keep one public key/history.
   */
  function _targetKey(kind, mode, destRoot, logical) {
    return JSON.stringify([kind, mode, destRoot, logical]);
  }

  /**
   * In:   absolute path of an existing directory.
   * Out:  { id, path, name } with canonical realpath as path.
   * Why:  separate-folder saves may only write under a directory the user explicitly granted.
   */
  function grantFolder(folderPath) {
    _assertOpen();
    try {
      if (typeof folderPath !== "string" || !folderPath) {
        throw new AssetSaveError(400, "invalid_folder", "A folder path is required.");
      }
      let real;
      try {
        real = realpathSync(resolve(folderPath));
      } catch {
        throw new AssetSaveError(404, "folder_not_found", "That folder does not exist.");
      }
      let info;
      try {
        info = statSync(real);
      } catch {
        throw new AssetSaveError(404, "folder_not_found", "That folder does not exist.");
      }
      if (!info.isDirectory()) {
        throw new AssetSaveError(400, "invalid_folder", "That path is not a folder.");
      }
      if (_isInside(real, backupRoot) || _isInside(backupRoot, real)) {
        throw new AssetSaveError(400, "unsafe_grant_folder", "That folder overlaps the private backup storage.");
      }
      const grant = {
        id: `g_${randomBytes(16).toString("hex")}`,
        path: real,
        name: basename(real) || real,
      };
      grants.set(grant.id, grant);
      return { id: grant.id, path: grant.path, name: grant.name };
    } catch (err) {
      if (err instanceof AssetSaveError) throw err;
      throw new AssetSaveError(400, "invalid_folder", "The folder could not be opened.");
    }
  }

  /**
   * In:   save payload { mode, grantId?, kind, asset?/url?, companion?, baseHash, pngData? }.
   * Out:  { ok, key, files, written, unchanged, targetPath, targetHash }.
   * Why:  the editor needs exact dependency writes with conflict checks, backups and undo history.
   */
  async function save(payload) {
    _assertOpen();
    try {
      const envelope = _validateEnvelope(payload);
      const contentRoot = await _contentRoot(contentDirPath, backupRoot);
      const destRoot = await _destinationRoot(envelope.mode, envelope.grantId, contentRoot, grants);
      const plan = envelope.kind === "spine"
        ? await _planSpine(payload, contentRoot)
        : await _planPng(payload, contentRoot);
      await _preflightDestinations(destRoot, plan.outputs);
      _checkConflicts(envelope.mode, envelope.baseHash, plan.outputs, lastWritten);

      const changed = plan.outputs.filter((out) => !out.unchanged);
      const unchanged = plan.outputs.filter((out) => out.unchanged);
      const targetKey = _targetKey(plan.kind, envelope.mode, destRoot, plan.logical);
      let record = recordsByTarget.get(targetKey) || null;
      const key = record ? record.key : _newKey();

  if (changed.length) {
    const entryId = randomBytes(12).toString("hex");
    await _createBackups(changed, backupRoot, entryId);
    let createdDirs = new Set();
    try {
      const writeResult = await _writeChanged(destRoot, changed);
      createdDirs = writeResult.createdDirs;
        } catch (err) {
          await _deleteBackupFiles(changed);
          throw err;
        }
        const entry = {
          id: entryId,
          root: destRoot,
          targetPath: plan.targetPath,
          outputs: changed.map((out) => ({
            root: destRoot,
            rel: out.rel,
            path: out.destPath,
            outputKey: out.destPath,
            existed: out.current.exists,
            priorHash: out.current.exists ? out.current.hash : null,
            postHash: out.newHash,
            backupFile: out.current.exists ? out.backupFile : null,
          })),
          createdDirs: [...createdDirs],
        };
        if (!record) {
          record = { key, targetKey, history: [] };
          recordsByTarget.set(targetKey, record);
          keyToRecord.set(key, record);
        }
        record.history.push(entry);
        for (const out of changed) lastWritten.set(out.destPath, out.newHash);
      } else if (!record) {
        record = { key, targetKey, history: [] };
        recordsByTarget.set(targetKey, record);
        keyToRecord.set(key, record);
      }

      return {
        ok: true,
        key: record.key,
        files: plan.outputs.map((out) => out.rel),
        written: changed.map((out) => out.rel),
        unchanged: unchanged.map((out) => out.rel),
        targetPath: plan.targetPath,
        targetHash: plan.targetHash,
      };
    } catch (err) {
      if (err instanceof AssetSaveError) throw err;
      throw new AssetSaveError(500, "save_failed", "Could not save the asset.");
    }
  }

  /**
   * In:   { key } public key returned by save.
   * Out:  { ok, key, canUndo, targetPath, targetHash } after restoring one save step.
   * Why:  in-place and separate saves must be reversible for the lifetime of the session.
   */
  async function undo(payload) {
    _assertOpen();
    try {
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        throw new AssetSaveError(400, "invalid_payload", "Undo payload must be a JSON object.");
      }
      if (typeof payload.key !== "string" || !payload.key) {
        throw new AssetSaveError(400, "invalid_key", "An undo key is required.");
      }
      const record = keyToRecord.get(payload.key);
      if (!record) throw new AssetSaveError(404, "unknown_key", "No save history exists for that key.");
      if (!record.history.length) {
        throw new AssetSaveError(409, "nothing_to_undo", "There is no earlier save to undo.");
      }
      const entry = record.history[record.history.length - 1];
      for (const out of entry.outputs) {
        await _currentHashForUndo(entry.root, out.rel, out.postHash);
      }
      for (const out of entry.outputs) {
        if (out.existed) {
          try {
            out.priorBytes = await readFile(out.backupFile);
          } catch {
            throw new AssetSaveError(500, "backup_missing", "A private backup needed for undo is missing.");
          }
          if (_sha256(out.priorBytes) !== out.priorHash) {
            throw new AssetSaveError(500, "backup_corrupt", "A private backup needed for undo is corrupt.");
          }
        } else {
          out.priorBytes = null;
        }
      }
      for (const out of entry.outputs) {
        await _restoreOutput(out, out.priorBytes);
      }
      await _cleanupCreatedDirs(entry.createdDirs);
      await _deleteBackupFiles(entry.outputs);
      record.history.pop();
      for (const out of entry.outputs) {
        const remains = record.history.some((prior) => prior.outputs.some(
          (priorOut) => priorOut.outputKey === out.outputKey && priorOut.postHash === out.priorHash
        ));
        if (out.priorHash && remains) lastWritten.set(out.outputKey, out.priorHash);
        else lastWritten.delete(out.outputKey);
        delete out.priorBytes;
      }
      const anyBackups = [...recordsByTarget.values()].some((item) => item.history.some(
        (prior) => prior.outputs.some((priorOut) => priorOut.backupFile)
      ));
      if (!anyBackups) {
        try { await rmdir(backupRoot); } catch { /* keep non-empty backup root */ }
      }
      let targetHash;
      const targetOut = entry.outputs.find((out) => out.rel === entry.targetPath);
      if (targetOut) {
        targetHash = targetOut.existed ? targetOut.priorHash : null;
      } else {
        targetHash = null;
        try {
          const targetPath = join(entry.root, ...entry.targetPath.split("/"));
          const info = await lstat(targetPath);
          if (!info.isSymbolicLink() && info.isFile()) {
            targetHash = _sha256(await readFile(targetPath));
          }
        } catch {
          targetHash = null;
        }
      }
      return {
        ok: true,
        key: record.key,
        canUndo: record.history.length > 0,
        targetPath: entry.targetPath,
        targetHash,
      };
    } catch (err) {
      if (err instanceof AssetSaveError) throw err;
      throw new AssetSaveError(500, "undo_failed", "Could not undo the save.");
    }
  }

  /**
   * In:   new content folder path.
   * Out:  none; updates the session content root.
   * Why:  the picker can switch libraries at runtime while preserving grants and undo history.
   */
  function setContentDir(next) {
    _assertOpen();
    if (typeof next !== "string" || !next) {
      throw new AssetSaveError(400, "invalid_content_dir", "A content folder is required.");
    }
    const resolved = resolve(next);
    try {
      const real = realpathSync(resolved);
      if (_isInside(real, backupRoot)) {
        throw new AssetSaveError(500, "unsafe_backup_location", "Private backup storage must stay outside the content folder.");
      }
    } catch (err) {
      if (err instanceof AssetSaveError) throw err;
      /* missing folder is reported on the next save */
    }
    contentDirPath = resolved;
  }

  /**
   * In:   none.
   * Out:  none; removes all private backups and drops in-memory grants/history.
   * Why:  backups must be deleted when the local server shuts down.
   */
  function close() {
    if (closed) return;
    closed = true;
    try { rmSync(backupRoot, { recursive: true, force: true }); } catch { /* best effort */ }
    grants.clear();
    recordsByTarget.clear();
    keyToRecord.clear();
    lastWritten.clear();
  }

  /**
   * In:   none.
   * Out:  none; alias of close for hosts that dispose services.
   * Why:  callers can use either lifecycle name without changing cleanup behavior.
   */
  function dispose() {
    close();
  }

  return {
    grantFolder,
    save,
    undo,
    close,
    dispose,
    setContentDir,
  };
}
