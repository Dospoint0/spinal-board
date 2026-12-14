#!/usr/bin/env node
/**
 * Shared asset scanner — builds the character manifest from the FOLDER
 * structure of the content library.
 *
 * Used by:
 *   - scripts/generate-manifest.mjs  (writes src/library/manifest.js fallback)
 *   - scripts/serve.mjs              (serves GET /api/manifest dynamically)
 *   - scripts/export-package.mjs     (resolves a scene's characters to files)
 *
 * Nothing here is hard-coded to a specific content root or asset catalogue:
 * the picker's tabs/subtabs are generated from the folders the assets live
 * in, so dropping in a new folder (or removing one) changes the picker on the
 * next load with no code or manifest change.
 *
 * People point the app at whatever folder they downloaded, so the library
 * root is read forgivingly — any of these work:
 *
 *   - a library of tab folders      (content/characters/<char>/…)
 *   - a pack of character folders   (BD2/char000101/char000101.skel, …)
 *   - one character folder          (char000101/char000101.skel)
 *   - a flat dump of skeletons      (rips/a.skel, rips/b.skel, …)
 *
 * Layout rules:
 *
 *   1. Library root. Every direct child folder that is a GROUPING folder
 *      (holds no asset of its own) becomes a TAB. Everything else at the root
 *      — loose files and single-asset folders — goes into one tab named after
 *      the root folder itself. When the root is itself a single-asset folder
 *      it is that tab's only item. Hidden entries (starting with ".") are
 *      ignored.
 *
 *   2. A single-asset folder is ONE picker item (a character card), NOT a
 *      subtab. It is a folder holding
 *        - a Live2D model (.model3.json, or a legacy Cubism 2 model), or
 *        - a Spine skeleton named after the folder (`<dir>_00` or `<dir>`), or
 *        - exactly one Spine skeleton (any name).
 *      Its subfolders are Spine variants (e.g. `aim/`, `cover/`) or model
 *      resources and are never listed separately.
 *
 *   3. Within a tab, grouping folders become navigable folders at every
 *      depth. A folder's own assets appear directly in that folder; its
 *      single-asset child folders are still cards per rule 2.
 *
 *   4. Items:
 *      - Spine skeletons are a skeleton file + atlas with the same stem.
 *        Skeleton: `.skel` / `.skel.bytes` (binary — or JSON misnamed, the
 *        player content-sniffs), or `.json` that opens with a "skeleton"
 *        block. Atlas: `.atlas` / `.atlas.txt` (Unity rips use the .bytes/.txt
 *        suffixes).
 *      - Spine base folder: the base skeleton is variant "normal"; a subfolder
 *        `<v>/` holding `<dir>_<v>_00` / `<dir>_<v>` / a single skeleton, or a
 *        flat `<dir>_<v>_00` / `<dir>_<v>` next to the base, becomes variant
 *        `<v>`; other skeletons in the folder become variants named after
 *        their stem.
 *      - Live2D: each `.model3.json` file is one item.
 *      - Media: PNG/JPEG/WebP images, animated GIFs and WebM/MP4 videos are
 *        per-file items ONLY in folders that contain no skeleton — a media
 *        file next to a skeleton is that skeleton's texture page.
 *      - Audio: per-asset audio files sit next to their asset and are
 *        attached to it; they are never standalone items.
 *      - Companion: `<stem>.spinal.json` next to a skeleton (any variant) is
 *        that variant's `companion` URL; it is never an item or a variant.
 *
 * Every URL in the manifest is relative to the library root (the server
 * mounts the root at /library/, the exporter joins it onto the root path).
 * Every entry has `tab` and the legacy `subtab` (the first grouping, or null
 * at the tab root). Grouped assets also have a tab-relative `folderPath` array
 * so the editor can reconstruct every level of the folder tree.
 *
 * INDEX
 *   createLibraryScanner   build a scanner over list/fileHead/join adapters
 *     listing              folder listing within the scan budget
 *     skeletonsIn          Spine skeletons (+ atlas, companion) of one folder
 *     isLegacyLive2d       Cubism 2 model folder test
 *     baseSkeleton         the skeleton that names a folder
 *     inspect              listing, skeletons and kind of a folder
 *     placeLabels / tabRelativeId   tab/subtab labels and ids of an item
 *     attachAudio          per-asset audio metadata
 *     spineVariant         variant entry URLs for one skeleton
 *     collectUnit / collectFileItems / collectGroup   emit items (rules 2, 4, 3)
 *     ensureUniqueIds      de-duplicate ids
 *     scanContentRoot      (returned) scan a whole library (rule 1)
 */
const AUDIO_EXTS = [".wav", ".mp3", ".ogg", ".m4a"];
const IMAGE_EXTS = [".png", ".jpg", ".jpeg", ".webp"];
const GIF_EXTS = [".gif"];
const VIDEO_EXTS = [".webm", ".mp4"];
/** Binary skeleton suffixes, longest first so `.skel.bytes` wins over `.bytes`. */
const SKEL_SUFFIXES = [".skel.bytes", ".skel"];
const ATLAS_SUFFIXES = [".atlas.txt", ".atlas"];
/** Companion file suffix: `<stem>.spinal.json` beside a skeleton (B-030). */
const COMPANION_SUFFIX = ".spinal.json";

/**
 * Scan scanBudget: picking a huge folder by mistake (a whole drive, the user's
 * home) must not hang the app. Past this many folders the scan stops and
 * says so in the warnings.
 */
const MAX_FOLDERS = 20000;
/** Build a synchronous scanner over a filesystem or a pre-indexed File list. */
export function createLibraryScanner({ list, fileHead, join }) {
  let scanBudget;

  function listing(path) {
    if (++scanBudget.folders > MAX_FOLDERS) {
      scanBudget.exhausted = true;
      return { files: [], dirs: [] };
    }
    return list(path);
  }

  const lower = (s) => s.toLowerCase();
  const extOf = (f) => (f.includes(".") ? lower(f.slice(f.lastIndexOf("."))) : "");

  const looksLikeSpineJson = (fsPath) => /"(skeleton|skins|bones)"/.test(fileHead(fsPath));

  /**
   * In:   folder path and its file names.
   * Out:  { skeletons: [{ stem, skel, atlas, companion? }] sorted by stem
   *       (file names), missing: skeleton files without an atlas }.
   * Why:  a skeleton needs an atlas with the same stem; `companion` is its
   *       `<stem>.spinal.json` (B-030). JSON skeletons count only when the folder
   *       has no binary skeleton (JSON next to a .skel is support data), and a
   *       companion is never a skeleton, so it adds no card or variant.
   */
  function skeletonsIn(fsDir, files) {
    const byLower = new Map(files.map((f) => [lower(f), f]));
    const atlasFor = (stem) => {
      for (const suf of ATLAS_SUFFIXES) {
        const hit = byLower.get(lower(stem) + suf);
        if (hit) return hit;
      }
      return null;
    };
    const found = [];
    const missing = [];
    for (const f of files) {
      const suf = SKEL_SUFFIXES.find((s) => lower(f).endsWith(s));
      if (!suf) continue;
      const stem = f.slice(0, f.length - suf.length);
      if (found.some((s) => s.stem === stem)) continue;
      const atlas = atlasFor(stem);
      if (atlas) found.push({ stem, skel: f, atlas });
      else missing.push(f);
    }
    if (!found.length && !missing.length) {
      for (const f of files) {
        if (extOf(f) !== ".json" || lower(f).endsWith(".model3.json") || lower(f).endsWith(COMPANION_SUFFIX)) continue;
        const stem = f.slice(0, -5);
        const atlas = atlasFor(stem);
        if (atlas && looksLikeSpineJson(join(fsDir, f))) found.push({ stem, skel: f, atlas });
      }
    }
    for (const s of found) {
      const companion = byLower.get(lower(s.stem) + COMPANION_SUFFIX);
      if (companion) s.companion = companion;
    }
    found.sort((a, b) => a.stem.localeCompare(b.stem));
    return { skeletons: found, missing };
  }

  /**
   * Legacy Live2D (Cubism 2) model folder? Cubism 2 is the older model.json
   * format (a `model.json` referencing `model.moc`, `motions/*.mtn`, …). Such
   * models CANNOT be rendered by the Cubism 3/4/5 runtime, but their folders
   * must still be recognized so their texture pages are never listed as media.
   */
  function isLegacyLive2d(files) {
    if (files.some((f) => extOf(f) === ".moc")) return true;
    return files.includes("model.json") && files.some((f) => extOf(f) === ".mtn");
  }

  /** The skeleton that names a folder: `<dir>_00`, then `<dir>`, then the only one. */
  function baseSkeleton(dirName, skeletons) {
    const by = (stem) => skeletons.find((s) => lower(s.stem) === lower(stem));
    return by(`${dirName}_00`) || by(dirName) || (skeletons.length === 1 ? skeletons[0] : null);
  }

  /**
   * Inspect a folder once: its listing, skeletons and kind.
   *   "live2d"    — holds a .model3.json or a legacy Cubism 2 model
   *   "spine"     — a single-character Spine folder (rule 2)
   *   "container" — anything else (a tab/subtab grouping or a loose-asset folder)
   */
  function inspect(fsDir, dirName) {
    const { files, dirs } = listing(fsDir);
    const { skeletons, missing } = skeletonsIn(fsDir, files);
    let kind = "container";
    if (files.some((f) => lower(f).endsWith(".model3.json")) || isLegacyLive2d(files)) kind = "live2d";
    else if (baseSkeleton(dirName, skeletons)) kind = "spine";
    return { fsDir, dirName, files, dirs, skeletons, missing, kind };
  }

  const joinUrl = (...parts) => parts.filter(Boolean).join("/");

  /**
   * Where an item lands: its tab/subtab labels plus the URL of the tab's own
   * folder. Ids are relative to that folder (unchanged from earlier releases,
   * so saved scenes keep resolving).
   */
  const placeLabels = ({ tab, folderPath }) => folderPath.length
    ? { tab, subtab: folderPath[0], folderPath }
    : { tab, subtab: null };
  const tabRelativeId = (place, url) =>
    place.tabUrl && url.startsWith(`${place.tabUrl}/`) ? url.slice(place.tabUrl.length + 1) : url;

  /**
   * Attach custom-audio metadata to an item: audio files in the asset's folder
   * named after the asset (c010_00.wav next to c010_00.skel, then c010_00_01.wav,
   * …). The upload UI uses audioBase/audioDir to name new files; the audio
   * catalog uses `audio` to find existing ones.
   */
  function attachAudio(item, files, base, urlDir) {
    item.audioBase = base;
    item.audioDir = urlDir;
    const escaped = base.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const pattern = new RegExp(`^${escaped}(?:_\\d+)?\\.(wav|mp3|ogg|m4a)$`, "i");
    const hits = files.filter((f) => pattern.test(f));
    if (hits.length) item.audio = hits.map((f) => joinUrl(urlDir, f));
  }

  /** In: folder URL, one skeleton record of `skeletonsIn`.
   *  Out: variant entry { skel, atlas, companion? } with library-relative URLs.
   *  Why: the runtime loads a variant from this entry, companion included. */
  const spineVariant = (url, s) => {
    const variant = { skel: joinUrl(url, s.skel), atlas: joinUrl(url, s.atlas) };
    if (s.companion) variant.companion = joinUrl(url, s.companion);
    return variant;
  };

  /**
   * Emit the item for a single-asset folder (rule 2).
   * @param {object} info  result of inspect()
   * @param {string} url   folder URL relative to the library root ("" = root)
   * @param {{tab: string, folderPath: string[], tabUrl: string}} place
   */
  function collectUnit(info, url, place, out) {
    const { fsDir, dirName, files, skeletons } = info;
    const id = tabRelativeId(place, url) || dirName;
    const where = url || dirName;

    if (info.kind === "live2d") {
      const models = files.filter((f) => lower(f).endsWith(".model3.json"));
      if (models.length) {
        for (const file of models) {
          const stem = file.slice(0, -".model3.json".length);
          out.characters.push({
            id: tabRelativeId(place, joinUrl(url, stem)),
            name: stem,
            kind: "live2d",
            live2dVersion: 3,
            ...placeLabels(place),
            url: joinUrl(url, file),
          });
        }
      } else {
        // Legacy Cubism 2: listed (so the editor can explain it is
        // unsupported) but with no loadable url.
        out.characters.push({ id, name: dirName, kind: "live2d", live2dVersion: 2, ...placeLabels(place) });
      }
      return;
    }

    for (const f of info.missing) out.warnings.push(`${where}: atlas missing for ${f} — skipped`);

    const base = baseSkeleton(dirName, skeletons);
    const variants = { normal: spineVariant(url, base) };

    // Variants in subfolders: `<v>/<dir>_<v>_00`, `<v>/<dir>_<v>` or the only
    // skeleton in `<v>/`.
    for (const sub of info.dirs) {
      const subInfo = inspect(join(fsDir, sub), sub);
      const s =
        subInfo.skeletons.find((k) => lower(k.stem) === lower(`${dirName}_${sub}_00`)) ||
        subInfo.skeletons.find((k) => lower(k.stem) === lower(`${dirName}_${sub}`)) ||
        (subInfo.skeletons.length === 1 ? subInfo.skeletons[0] : null);
      if (s && !variants[sub]) variants[sub] = spineVariant(joinUrl(url, sub), s);
    }

    // Other skeletons next to the base: `<dir>_<v>_00` / `<dir>_<v>` become
    // variant `<v>`; anything else keeps its stem so no real asset is dropped.
    const prefix = new RegExp(`^${dirName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}_(.+?)(?:_00)?$`, "i");
    for (const s of skeletons) {
      if (s === base) continue;
      const m = s.stem.match(prefix);
      const key = m ? m[1] : s.stem;
      if (!variants[key]) variants[key] = spineVariant(url, s);
    }

    const character = { id, name: dirName, variants, ...placeLabels(place) };
    attachAudio(character, files, base.stem, url);
    out.characters.push(character);
  }

  /**
   * Emit per-file items found directly in a container folder: media files and
   * loose Spine skeletons. In a folder holding a skeleton, images/GIFs/videos
   * are its texture pages and are NOT listed — keep standalone media in
   * folders without skeletons.
   */
  function collectFileItems(info, url, place, out) {
    const { files, skeletons } = info;
    const where = url || info.dirName;
    for (const f of info.missing) out.warnings.push(`${where}: atlas missing for ${f} — skipped`);

    if (skeletons.length || info.missing.length) {
      for (const s of skeletons) {
        const item = {
          id: tabRelativeId(place, joinUrl(url, s.stem)),
          name: s.stem,
          kind: "spine",
          ...placeLabels(place),
          variants: { [s.stem]: spineVariant(url, s) },
        };
        attachAudio(item, files, s.stem, url);
        out.characters.push(item);
      }
      return;
    }

    for (const file of files) {
      const ext = extOf(file);
      const stem = file.slice(0, file.length - ext.length);
      let kind = null;
      if (IMAGE_EXTS.includes(ext)) kind = "image";
      else if (GIF_EXTS.includes(ext)) kind = "gif";
      else if (VIDEO_EXTS.includes(ext)) kind = "video";
      if (!kind) continue;
      const item = { id: tabRelativeId(place, joinUrl(url, file)), name: stem, kind, ...placeLabels(place), url: joinUrl(url, file) };
      attachAudio(item, files, stem, url);
      out.characters.push(item);
    }
  }

  /**
   * Scan a grouping folder (rule 3). Only grouping folders add a navigation
   * level; single-asset folders stay cards in the current folder.
   */
  function collectGroup(info, url, place, out) {
    collectFileItems(info, url, place, out);
    for (const entry of info.dirs) {
      const child = inspect(join(info.fsDir, entry), entry);
      const childUrl = joinUrl(url, entry);
      if (child.kind === "container") {
        collectGroup(child, childUrl, { ...place, folderPath: [...place.folderPath, entry] }, out);
      } else {
        collectUnit(child, childUrl, place, out);
      }
    }
  }

  /** Make ids unique across the whole library (a rare folder-layout edge). */
  function ensureUniqueIds(characters) {
    const seen = new Set();
    for (const c of characters) {
      if (seen.has(c.id)) {
        let n = 2;
        while (seen.has(`${c.id}-${n}`)) n++;
        c.id = `${c.id}-${n}`;
      }
      seen.add(c.id);
    }
  }

  /**
   * Scan the whole library (rule 1). Entries are sorted by (tab, subtab, id)
   * so the manifest order is deterministic and stable across re-scans.
   * @param {string} contentDir the library root (default ./content)
   * @returns {{characters: Array, warnings: string[]}}
   */
  return function scanContentRoot(contentDir, rootName) {
    const out = { characters: [], warnings: [] };
    scanBudget = { folders: 0, exhausted: false };

    const root = inspect(contentDir, rootName);
    const rootPlace = { tab: rootName, folderPath: [], tabUrl: "" };

    if (root.kind !== "container") {
      collectUnit(root, "", rootPlace, out);
      return out;
    }
    const finish = () => {
      if (scanBudget.exhausted) {
        out.warnings.unshift(
          `Stopped after ${MAX_FOLDERS} folders — this folder is very large. Choose the folder that holds your characters instead.`
        );
      }
    };

    // Loose files and single-asset folders at the root share a tab named after
    // the root; grouping folders are tabs of their own.
    collectFileItems(root, "", rootPlace, out);
    for (const entry of root.dirs) {
      const child = inspect(join(contentDir, entry), entry);
      if (child.kind !== "container") {
        collectUnit(child, entry, rootPlace, out);
        continue;
      }
      const before = out.characters.length;
      collectGroup(child, entry, { tab: entry, folderPath: [], tabUrl: entry }, out);
      if (out.characters.length === before) {
        out.warnings.push(`${entry}: no supported assets found in this folder`);
      }
    }

    finish();
    ensureUniqueIds(out.characters);
    out.characters.sort(
      (a, b) =>
        (a.tab ?? "").localeCompare(b.tab ?? "") ||
        (a.subtab ?? "").localeCompare(b.subtab ?? "") ||
        a.id.localeCompare(b.id)
    );
    return out;
  };
}
