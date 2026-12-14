/**
 * browser-export.js: collect the scene and its dependencies into a wallpaper ZIP.
 *
 * INDEX
 *   EMPTY_ASSETS.get                    return no file when no library is provided
 *   EMPTY_ASSETS.paths                  list no paths when no library is provided
 *   isAudio                             identify supported audio extensions
 *   baseName                            extract a filename
 *   directory                           extract the parent directory prefix
 *   urlPath                             encode path segments for a URL
 *   assetPath                           choose the audio or assets archive path
 *   isVisible                           detect paths with no hidden segments
 *   sceneName                           sanitize the package name
 *   normalizedRelative                  resolve a safe relative asset path
 *   decodedPath                         decode asset paths without changing their structure
 *   relativePath                        compute an encoded path between archive files
 *   fetchStatic                         fetch an export dependency from the current site
 *   indexHtml                           bake scene data and runtime scripts into the entry page
 *   exportBrowserWallpaper              package the scene, assets and runtimes
 *     putText                           store a text file in the package
 *     putJson                           serialize a JSON file into the package
 *     lookup                            resolve a provider file path
 *     fromLibrary                       resolve a manifest URL to a provider file
 *     copy                              include a provider file and return its archive URL
 *     prepareAtlas                      package a Spine atlas and its textures
 *     prepareCompanion                  keep usable bytes or report the omitted file
 *     prepareLive2D                     package a Live2D model and its dependencies
 *       rewrite                         copy and rebase a model file reference
 *     prepareAudio                      package audio for a character
 */
import { listAudioUploads } from "../runtime/audio.js";
import { isSafeArchivePath, storedZip } from "./browser-export-zip.js";
import { bundledWallpaperAsset } from "../library/bundled-library.js";
import { bubbleFontFiles, EXPORT_FONT_DIR } from "../runtime/bubble-config.js";
import { COMPANION_LIMITS, readCompanionBytes } from "../runtime/companion-format.js";

const COMPOSITOR_SPINE_VERSION = "4.1.56";
const SPINE_VERSIONS = ["3.7.94", "3.8.95", "4.0.31", COMPOSITOR_SPINE_VERSION, "4.2.120"];
const URL_KINDS = new Set(["image", "video", "gif", "live2d"]);
const EMPTY_ASSETS = { get: () => undefined, paths: () => [] };
const isAudio = (path) => /\.(wav|mp3|ogg|m4a)$/i.test(path);
const baseName = (path) => path.slice(path.lastIndexOf("/") + 1);
const directory = (path) => path.slice(0, path.lastIndexOf("/") + 1);
const urlPath = (path) => path.split("/").map(encodeURIComponent).join("/");
const assetPath = (path) => `${isAudio(path) ? "audio" : "assets"}/${path}`;
const isVisible = (path) => !path.split("/").some((part) => part.startsWith("."));

function sceneName(name) {
  return String(name || "scene").trim().replace(/[^A-Za-z0-9_. -]+/g, "-")
    .replace(/ +/g, " ").trim().slice(0, 60).replace(/^[^A-Za-z0-9]+/, "") || "scene";
}

function normalizedRelative(path, base = "") {
  if (!path || path.startsWith("/") || /[\\:\u0000-\u001f\u007f]/.test(path)) return null;
  const parts = [];
  for (const segment of `${base}${path}`.split("/")) {
    if (!segment || segment === ".") continue;
    if (segment === "..") {
      if (!parts.length) return null;
      parts.pop();
    } else {
      parts.push(segment);
    }
  }
  const joined = parts.join("/");
  return isSafeArchivePath(joined) ? joined : null;
}

function decodedPath(path) {
  try {
    const raw = path.split("/");
    const segments = raw.map(decodeURIComponent);
    // Percent escapes may encode filename characters but not separators or dot segments.
    if (segments.some((s, i) => /[\\/]/.test(s) || (/^\.{1,2}$/.test(s) && s !== raw[i]))) return null;
    return segments.join("/");
  } catch {
    return null;
  }
}

const relativePath = (from, dest) => {
  const a = from.split("/").slice(0, -1);
  const b = dest.split("/");
  while (a.length && a[0] === b[0]) {
    a.shift();
    b.shift();
  }
  return "../".repeat(a.length) + urlPath(b.join("/"));
};

function fetchStatic(path) {
  return fetch(new URL(path, document.baseURI)).then((res) => {
    if (!res.ok) throw new Error(`Cannot load wallpaper export resource ${path} (HTTP ${res.status})`);
    return res;
  });
}

/**
 * In: live wallpaper HTML template, baked package data, and packaged Spine versions.
 * Out: standalone wallpaper entry page with embedded scene data and local scripts.
 * Why: the package must load only the runtime files it ships.
 * Side effects / errors: throws if the template lacks the expected live entry script.
 */
function indexHtml(template, baked, spineVersions) {
  const liveScript = /<script\s+type="module"\s+src="dist\/template\/wallpaper\.js"><\/script>/;
  if (!liveScript.test(template)) throw new Error("Wallpaper export template is incompatible");
  // Script raw text isn't HTML entity-decoded. A JSON escape keeps all input
  // intact (including a literal </script>) without letting it end the tag.
  const json = JSON.stringify(baked).replace(/</g, "\\u003c");
  const scripts = spineVersions.map((v) => `<script src="runtime/spine-${v}.js"></script>`).join("\n  ");
  return template
    .replace(/<!--[^]*?-->/g, "") // Drop the live template's editor/storage instructions.
    .replace(/<title>[^<]*<\/title>/, () => `<title>${baked.name}</title>`)
    .replace(/<script\s+src="vendor\/spine-[^"]+\/spine-webgl\.global\.js"><\/script>\s*/g, "")
    .replace(/<\/head>/, () => `${scripts ? `  ${scripts}\n` : ""}</head>`)
    .replace(liveScript, () => `<script id="lwpg-scene" type="application/json">${json}</script>\n  <script type="module" src="wallpaper.js"></script>`);
}

const CUBISM_README = `# Cubism runtime (Live2D)

The licensed Cubism runtime is intentionally not included. Live2D is experimental
and degrades to a placeholder without a user-provided Cubism SDK for Web:

  cubism/Core/live2dcubismcore.min.js
  cubism/Framework/live2d.min.js
  cubism/Shaders/WebGL/*

Cubism 2 models (model.json/.moc) are not supported.
`;

/**
 * In: package name, scene, optional backdrop, manifest (`library/` URLs), and provider (unprefixed, unescaped paths).
 * Out: ZIP Blob, download metadata and `omittedCompanions` ({ path, reason }[]);
 *   does not start a download. Spine variants keep usable companions byte-for-byte.
 * Why: a standalone wallpaper needs the scene, its packaged assets, and their playback runtimes.
 * Side effects / errors: reads static resources and available audio uploads; rejects on packaging failure.
 */
export async function exportBrowserWallpaper({ name, scene, bgFile = null, characters = [], assets = EMPTY_ASSETS }) {
  if (!Array.isArray(scene?.sprites)) throw new Error("export needs a scene state with a sprites array");
  const folderName = sceneName(name);
  const byId = new Map(characters.map((character) => [character.id, character]));
  const paths = [...assets.paths()].filter(isSafeArchivePath);

  const files = new Map();
  const omittedCompanions = new Map();
  const registry = new Map();
  const preparedAtlases = new Set();
  const audioById = new Map();
  const putText = (path, text) => files.set(path, new Blob([text]));
  const putJson = (path, value) => putText(path, JSON.stringify(value, null, 2));

  // Keep uploaded audio in its own namespace, with no collision with provider files.
  const topFolders = new Set(paths.map((p) => p.split("/")[0].toLowerCase()));
  let uploadDir = "browser-uploads";
  while (topFolders.has(uploadDir)) uploadDir += "-local";

  function lookup(path, base = "") {
    const raw = normalizedRelative(path, base);
    if (raw && assets.get(raw)) return raw;
    const decoded = decodedPath(path);
    const candidate = decoded && normalizedRelative(decoded, base);
    return candidate && assets.get(candidate) ? candidate : null;
  }

  function fromLibrary(ref) {
    if (typeof ref !== "string") return null;
    return lookup(ref.replace(/^\/?library\//, ""));
  }

  function copy(path, dest = path && assetPath(path)) {
    if (!path) return null;
    const data = assets.get(path);
    if (!data) return null;
    if (!files.has(dest)) files.set(dest, data);
    return urlPath(dest);
  }

  /** In: a Spine variant's optional companion manifest URL.
   * Out: packaged URL or null; records rejected paths and reason codes.
   * Why: validate the same Blob that goes into the ZIP, without rewriting usable files. */
  async function prepareCompanion(ref) {
    if (!ref || omittedCompanions.has(ref)) return null;
    const path = fromLibrary(ref);
    const blob = path && assets.get(path);
    let reason = "companionReadFailed";
    if (blob) {
      const dest = assetPath(path);
      if (blob.size > COMPANION_LIMITS.maxBytes) reason = "companionTooLarge";
      else {
        try { reason = readCompanionBytes(await blob.arrayBuffer()).reason; } catch { /* unreadable */ }
      }
      if (!reason) {
        files.set(dest, blob);
        return urlPath(dest);
      }
    }
    omittedCompanions.set(ref, { path: path || ref, reason });
    return null;
  }

  async function prepareAtlas(atlas) {
    const url = copy(atlas);
    if (preparedAtlases.has(atlas)) return url;
    preparedAtlases.add(atlas);
    const atlasDest = assetPath(atlas);
    const text = await assets.get(atlas).text();
    let foundPages = 0;
    // An atlas page is the first nonempty line in a section (preceded by a
    // blank line, or the start of the file). Do not turn region names into URLs.
    const lines = text.split(/(\r\n|\n|\r)/);
    let sectionStart = true;
    for (let i = 0; i < lines.length; i += 2) {
      const line = lines[i].trim();
      if (!line) {
        sectionStart = true;
        continue;
      }
      if (!sectionStart) continue;
      // 4.2 files may have optional atlas metadata before their first page.
      if (line.includes(":")) continue;
      sectionStart = false;
      const page = lookup(line, directory(atlas));
      if (!page) throw new Error(`Missing texture “${line}” for Spine atlas “${atlas}”`);
      copy(page);
      lines[i] = relativePath(atlasDest, assetPath(page));
      foundPages++;
    }
    if (!foundPages) throw new Error(`Spine atlas “${atlas}” does not list any textures`);
    const rewritten = lines.join("");
    if (rewritten !== text) putText(atlasDest, rewritten);
    return url;
  }

  async function prepareLive2D(path) {
    const dir = directory(path);
    const dest = `assets/${path}`;
    const url = copy(path, dest);
    if (dir) {
      for (const file of paths) {
        // Dedicated model folders may include additional files for Cubism.
        if (file.startsWith(dir) && isVisible(file) && !/\.spinal\.json$/i.test(file)) copy(file, `assets/${file}`);
      }
    }
    // A model at the library root does not own the entire library. Copy its
    // declared files only. Rebase and encode model dependencies in either case.
    let model;
    try { model = JSON.parse(await assets.get(path).text()); } catch { return url; }
    const refs = model?.FileReferences;
    if (!refs || typeof refs !== "object") return url;
    let changed = false;
    const rewrite = (obj, key) => {
      const ref = obj?.[key];
      if (typeof ref !== "string" || !ref) return;
      const file = lookup(ref, dir);
      if (!file) return;
      const fileDest = `assets/${file}`;
      copy(file, fileDest);
      const relative = relativePath(dest, fileDest);
      if (relative !== ref) {
        obj[key] = relative;
        changed = true;
      }
    };
    for (const key of ["Moc", "Physics", "Pose", "DisplayInfo", "UserData"]) rewrite(refs, key);
    if (Array.isArray(refs.Textures)) refs.Textures.forEach((_, i) => rewrite(refs.Textures, i));
    if (Array.isArray(refs.Expressions)) refs.Expressions.forEach((item) => rewrite(item, "File"));
    for (const group of Object.values(refs.Motions || {})) {
      if (!Array.isArray(group)) continue;
      for (const item of group) {
        rewrite(item, "File");
        rewrite(item, "Sound");
      }
    }
    if (changed) putJson(dest, model);
    return url;
  }

  async function prepareAudio(char) {
    const audio = new Map(); // Raw/decoded names -> packaged URL.
    for (const ref of char.audio || []) {
      const path = fromLibrary(ref);
      const url = copy(path);
      if (url && !audio.has(baseName(path))) audio.set(baseName(path), url);
    }
    if (typeof indexedDB !== "undefined") {
      try {
        for (const { name, blob } of await listAudioUploads(char.id)) {
          if (audio.has(name) || !isSafeArchivePath(name) || name.includes("/") || !blob) continue;
          const path = `audio/${uploadDir}/${audioById.size}/${name}`;
          files.set(path, blob);
          audio.set(name, urlPath(path));
        }
      } catch (err) {
        // Match the editor's best-effort handling (e.g. storage denied).
        console.warn("cannot read audio uploads for export:", err);
      }
    }
    audioById.set(char.id, audio);
    return [...audio.values()];
  }

  const sprites = [];
  for (const sprite of scene.sprites) {
    const bundled = bundledWallpaperAsset(sprite?.characterId);
    const char = bundled?.entry ?? byId.get(sprite?.characterId);
    if (!char) continue;
    const kind = URL_KINDS.has(char.kind) ? char.kind : "spine";
    let entry = registry.get(char.id);
    const snapshot = { ...sprite };
    if (bundled) {
      if (!entry) {
        const blobs = await Promise.all(bundled.files.map(async ({ source }) => (await fetchStatic(source)).blob()));
        bundled.files.forEach(({ destination }, i) => files.set(destination, blobs[i]));
        entry = { ...bundled.entry, audio: await prepareAudio(char) };
      }
      snapshot.variant = entry.variant;
    } else if (kind === "spine") {
      const variants = char.variants || {};
      const variant = sprite.variant && Object.hasOwn(variants, sprite.variant) ? sprite.variant :
        Object.hasOwn(variants, "normal") ? "normal" : Object.keys(variants)[0];
      if (!variant) continue;
      if (!entry || !Object.hasOwn(entry.variants, variant)) {
        const skel = fromLibrary(variants[variant]?.skel);
        const atlas = fromLibrary(variants[variant]?.atlas);
        if (!skel || !atlas) continue;
        entry ??= { id: char.id, name: char.name, kind, variant, variants: Object.create(null), audio: await prepareAudio(char) };
        entry.variants[variant] = { skel: copy(skel), atlas: await prepareAtlas(atlas) };
        const companion = await prepareCompanion(variants[variant]?.companion);
        if (companion) entry.variants[variant].companion = companion;
      }
      snapshot.variant = variant;
    } else if (!entry) {
      const path = fromLibrary(char.url);
      if (!path) continue;
      if (kind === "live2d" && !/\.model3\.json$/i.test(path)) continue;
      const url = kind === "live2d" ? await prepareLive2D(path) : copy(path);
      entry = { id: char.id, name: char.name, kind, url, audio: await prepareAudio(char) };
      if (kind === "live2d") entry.live2dVersion = char.live2dVersion ?? 3;
    }
    registry.set(char.id, entry);

    if (snapshot.audioSnippet) {
      const snippet = snapshot.audioSnippet;
      const audio = audioById.get(char.id);
      const file = audio.get(snippet.name) || audio.get(decodedPath(snippet.name || "")) || copy(fromLibrary(snippet.file));
      if (file && !entry.audio.length) entry.audio.push(file); // enable the static fallback player
      snapshot.audioSnippet = { ...snippet, file: file || null, name: file ? baseName(file) : snippet.name };
    }
    sprites.push(snapshot);
  }

  const bg = { ...(scene.bg || { mode: "transparent", color: "#000000" }) };
  delete bg.file;
  delete bg.video;
  if (bg.mode === "image" && bgFile?.data?.size) {
    const ext = String(bgFile.ext || "").replace(/^\./, "").toLowerCase();
    bg.file = `assets/bg.${/^[a-z0-9]{1,10}$/.test(ext) ? ext : bgFile.video ? "webm" : "png"}`;
    bg.video = !!bgFile.video;
    // Normally bg.ext lives above the library. A root-level library file may
    // share that filename; preserve both when it does.
    if (files.has(bg.file)) bg.file = `assets/background/${baseName(bg.file)}`;
    while (files.has(bg.file)) bg.file = `assets/background/${bg.file.slice("assets/".length)}`;
    files.set(bg.file, bgFile.data);
  } else if (bg.mode === "image") {
    bg.mode = "transparent";
  }

  // Speech-bubble typefaces (OFL; licence texts travel with them).
  const fontFiles = bubbleFontFiles(sprites).flatMap((font) => [font.file, font.license]);
  const fonts = await Promise.all(fontFiles.map(async (file) => (await fetchStatic(`assets/fonts/${file}`)).blob()));
  fontFiles.forEach((file, i) => files.set(`${EXPORT_FONT_DIR}${file}`, fonts[i]));

  const baked = { name: folderName, characters: [...registry.values()], state: { ...scene, bg, sprites } };
  // Media sprites use Spine's WebGL compositor even without a Spine model.
  const spineVersions = baked.characters.some((entry) => entry.kind === "spine") ? SPINE_VERSIONS
    : baked.characters.length ? [COMPOSITOR_SPINE_VERSION] : [];
  const [template, css, runtime, ...spineFiles] = await Promise.all([
    fetchStatic("wallpaper.html").then((res) => res.text()),
    fetchStatic("style.css").then((res) => res.blob()),
    fetchStatic("dist/template-static/wallpaper.js").then((res) => res.blob()),
    ...spineVersions.flatMap((version) => [
      [`runtime/spine-${version}.js`, `vendor/spine-${version}/spine-webgl.global.js`],
      [`runtime/spine-${version}.LICENSE.txt`, `vendor/spine-${version}/LICENSE`],
    ]).map(async ([dest, src]) => [dest, await (await fetchStatic(src)).blob()]),
  ]);
  putText("index.html", indexHtml(template, baked, spineVersions));
  files.set("style.css", new Blob([css, "\nbody.wallpaper #stage-canvas { touch-action: none; }\n"]));
  files.set("wallpaper.js", runtime);
  for (const [path, blob] of spineFiles) files.set(path, blob);
  putText("cubism/README.md", CUBISM_README);
  putJson("project.json", {
    title: folderName,
    type: "web",
    file: "index.html",
    description: "Interactive live wallpaper exported by Spinal Board",
    tags: ["live", "animated"],
    contentrating: "Everyone",
    visibility: "private",
    general: { properties: {
      schemecolor: { order: 0, text: "ui_browse_properties_scheme_color", type: "color", value: "0 0 0 255" },
      fps: { order: 1, text: "fps", type: "int", value: 30, min: 10, max: 60 },
    } },
  });
  putJson("octos.json", {
    name: folderName,
    description: "Interactive live wallpaper exported by Spinal Board (click/hold + audio).",
    entry: "index.html",
    author: "Spinal Board",
    version: "1.0.0",
  });

  const blob = await storedZip(files);
  return {
    ok: true,
    name: folderName,
    filename: `${folderName}.zip`,
    blob,
    files: files.size,
    bytes: [...files.values()].reduce((n, file) => n + file.size, 0),
    zipBytes: blob.size,
    sprites: sprites.length,
    omittedCompanions: [...omittedCompanions.values()],
  };
}
