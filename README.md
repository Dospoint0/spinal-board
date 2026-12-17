# Spinal Board

Build custom animated desktop wallpapers from **your own** characters and media, then export one
self-contained interactive wallpaper that runs in **Lively Wallpaper**, **Octos** and **Wallpaper Engine**.

Compose Spine skeletons (3.7–4.2) plus images/GIFs/videos on a stage, give each element its animation, click/hold
reaction and audio, and export an **offline, interactive** wallpaper folder — the scene is baked in, so it
works with no account, network or extra files.

> Bring your own library, or try the web editor’s **Demo** scene (welcome screen → **Open demo scene**, or **Scenes → Demo**) and **Examples → Spine → Slasher Skeleton** (CC0).
> The bundled assets are human-made; see the [asset credits](assets/CREDITS.md). The editor defaults to crimson/dark gray; use the header’s **Theme** button to switch to pastel.

---

## Install & run

- **Windows app** — run the installer (`Spinal-Board-Setup-*.exe`). On first launch it creates
  `Documents\SpinalBoard\` with a `content` folder, and asks you to choose your library folder.
- **From source** — Node.js 20+, then:

  ```bash
  pnpm install
  pnpm run build       # build the editor and wallpaper runtimes
  pnpm run electron    # open the desktop editor
  # or: pnpm run serve # local Node-backed editor at http://127.0.0.1:8080
  pnpm test            # e2e tests (downloads public Spine samples once into .fixtures/)
  ```

### Static browser edition

Open the web editor in a current desktop browser with WebGL. Use **Choose library folder…** or drop a folder, compose a scene, and hit **Export** to download an offline ZIP. The browser reads the selected files locally; it does not upload them. Supported Chromium versions remember the folder and may ask for access again; other browsers keep a local copy in site storage if it fits. If there isn't enough space, you can still use the folder in the current tab, but you'll need to choose it again after reloading. For large libraries you want to keep connected, use the desktop app or a browser that remembers folder access. Use **Clear local library** to disconnect it, or clear the site's browser data to remove all its local data. The editor does not modify your original files.

The browser edition keeps uploaded audio in site storage and includes it in exports. It does not open the OS file manager; use the browser's downloads list instead. The desktop edition continues to support native folders and writes both an unpacked folder and a ZIP.

To build for a static host (including GitHub Pages), run the command below and publish **only** the directory it prints. Do not publish the repository root, the local Node API, or user asset folders. See the [third-party notices](THIRD_PARTY_NOTICES.md) for Spine runtime licensing.

  ```sh
  node scripts/build-pages.mjs
  ```

---

## Your content library

Spinal Board reads characters and media from a **library folder** on your computer. Neither edition uploads your library. The desktop app reads the folder directly; the web editor keeps a copy in browser storage.

**Choosing your library**

- On first launch the stage shows **Choose library folder…** — click it and pick the folder you
  downloaded or extracted (for example the folder holding your Spine characters).
- Later, open **＋ Add character** and use **Choose folder…** in the *Library* bar, or simply
  **drag a folder onto the window**.
- The app tells you what it found when switching ("12 items in 3 tabs"), or why it found nothing.
  Your choice is remembered for the next launch. On desktop, **Default** goes back to
  `Documents\SpinalBoard\content`.

**What it looks for**

- **Spine** skeletons — a `.skel` (or Spine `.json`) next to an `.atlas` with the same name, plus the
  `.png` texture(s) the atlas lists. Spine **3.7, 3.8, 4.0, 4.1 and 4.2** exports are supported.
  Unity-style `name.skel.bytes` + `name.atlas.txt` work too.
- **Images / GIFs / videos** (PNG/JPEG/WebP/GIF, WebM/MP4) — each file is one item. Keep them in
  folders *without* skeletons: files next to a skeleton are treated as its textures.
- **Audio** (WAV/MP3/OGG/M4A) named after a character (`<name>_00.wav`, `_01`, …) becomes that
  element's voice lines.
- **Live2D** (`.model3.json`) — experimental, see Notes.

**Any of these folder layouts work**

```
BD2 Spines\                    a pack of character folders → one tab
├── char000101\char000101.skel (+ .atlas, .png)
└── char000102\char000102.skel …

char000101\                    a single character → one item

rips\a.skel, rips\b.skel …     loose skeletons → one item each

content\                       a library of tabs: every folder of folders
├── characters\c312\c312_00.skel    becomes a tab ("Characters", "Media", …)
└── media\clip.webm
```

A character folder can hold **variants**: `c312\aim\c312_aim_00.skel` (subfolder) or
`c312\c312_cover_00.skel` (next to the base) show up as variants *aim* / *cover*.

If something is skipped (for example a `.skel` without its `.atlas`), the Library bar shows
**⚠ N skipped** — click it to see why.

*(Advanced: launch with `LWPG_CONTENT` / `LWPG_EXPORTS` to override the default folders.)*

---

## Making a wallpaper

1. **＋ Add character** (top left) → pick characters/assets from the tabs. Repeat up to 30 elements.
2. **Click an element on the stage** → the right panel edits it: variant & animation, click/hold
   animation, audio, scale/opacity/colour/mirror, layer.
3. **Edit mode** (top bar) drags/resizes elements on the stage; **Scenes** saves several arrangements;
   **Guides** overlays your monitor ratio (16:9, 21:9, …). In the picker, a folder shows everything inside it, including its subfolders. Use the folder chips as filters (**All** shows the whole folder) and the breadcrumb trail to go back up. Scroll to load more thumbnails and use **Thumbnail size** to zoom. Search matches names, IDs and folder paths across the library.
4. **Preview** (`F`, `Esc` to leave), then hit **Export**.

**Panel tabs and small screens.** The **Tools / Scene / Settings** tabs at the board's top right show or hide the top bar, the bottom bar and the element settings panel. `H` hides all three, or brings them all back. Tab visibility is remembered separately for each screen layout:

- **Desktop:** bars above and below, with settings docked on the right.
- **Phone or tablet held upright:** the toolbar is one scrolling row above the board. Element settings and the bottom bar sit below it.
- **Phone on its side:** compact rows and a narrower settings panel. Hide what you don't need with the tabs to give the board the room.

When the bottom bar is hidden, and on phones, status messages appear briefly over the bottom of the board.

### Speech bubbles

Under **Speech bubble** in the right panel, set **On click** to show a bubble whenever the element is clicked in Preview or the exported wallpaper:

- **Shapes:** speech bubble, rectangle, thought cloud, shout burst, whisper (dashed) and onomatopoeia (sound-effect text with no bubble).
- **Looks:** **Comic** (inked outlines, Comic Neue and Bangers), **Visual novel** (translucent panels, typewriter text, a name tag on rectangles) and **Pixel art** (stepped outlines on a pixel grid, Press Start 2P and VT323).
- **Lines:** one per click, shown in turn or at random. **Size** and **Show for** control size and timing (**Auto** depends on text length). **▶ Preview** shows the next line.
- **Position:** **Position on stage** keeps the bubble up with handles. Drag the bubble where you want it, and drag the pink dot to the character’s mouth to aim the tail. The position is saved relative to the element (Spine, image, GIF or video), so the bubble moves, scales and mirrors with it. **Auto position** returns to automatic placement above the head.
- **Moves with (Spine only):** pick a bone, such as the head, and the bubble follows that bone while the character animates.

The bubbles are drawn in code, so they stay sharp at any resolution. The only bundled files are the OFL fonts, which exports include in `fonts/` only when a bubble uses them.

### Perspective and character height

Open **Perspective** (`P`) to mark a flat ground plane. Drag the panel by its header if it covers a spot you need to click. The panel’s **Enable perspective** switch hides the guides and pauses automatic sizing and depth ordering when off, without clearing the guides or changing those settings. New scenes start with perspective enabled. If you switch it off and back on over a transparent or solid-colour backdrop with no guides, the Eye level preset is applied. You can choose another preset while the guides still match a preset, or edit the guides directly.

You can mix guide types:

- **Left / right side lines:** for each side, click twice along a receding ground edge, then twice along the same boundary at a known height (6 ft by default).
- **Two 6 ft posts** or **Height post:** mark feet and tops at different depths. A single post needs another guide to establish the horizon.
- **Ground rectangle:** go around four corners in order. Enter width (corner 1 to 2) and length (2 to 3) if known. An unsized rectangle gives relative scale. Use **Eye test** to position and size a reference sprite by eye, enter its real height, and save it. A second reference at a different depth helps check agreement.

Sizing is an estimate from one image; it works best with a flat surface and straight lines, and can be less accurate in stylized, heavily tilted or cropped images. Size is anchored at each sprite’s feet. **Size & height** lets you mark head and feet, set a height for the asset, or override it for just one sprite. Unset heights use the scene default (5′6″). In auto-size mode the slider, resize handle and `+` / `−` adjust the 0.1–2× character scale; the labels describe height and don’t change its animation. The Perspective panel has an overall 0.25–4× multiplier, an auto-size toggle, and an ft/in ↔ cm switch. Above the horizon, a sprite keeps its last size and shows a red editor outline.

**Layer by depth (nearer in front)** in the Perspective panel stacks sprites automatically by how close their feet are to the camera. As a character moves toward the viewer, it passes in front of characters standing farther back. The order comes from the solved guides, so it stays correct when the horizon is tilted. Layers still take priority: depth only reorders sprites within the same layer, so a background layer stays behind. Dragging a sprite won't bring it to the front while this is on. The setting is saved per scene, is off by default, and is baked into exports.

Guides save per scene. **Save as backdrop default** makes the same guides available to other scenes using that backdrop; scene guides override the default. **Scenes → Export file** saves an editable `.spinal-scene.json` with the backdrop and effective guides. **Import file** adds it as another scene. Personal library assets aren’t embedded; reconnect the library to load those sprites.

The bundled **Demo** scene lives in `assets/examples/examples.json`. It is added once to each browser’s scene list, and only where its characters are available (the web editor’s bundled examples). To package another scene, export it as a scene file and add that object to `scenes` with a unique `id`. Set `backdropDefault: true` only if those guides should apply by default to other scenes using the backdrop. Rebuild the static site. The CC0 Slasher Skeleton in **Examples → Spine** can be added without choosing a library folder.

### Browsing a large rig

Select a sprite and press **Shift+E** to open its Asset workspace. **Animations** and **Settings** toggle the side panels. Drag a divider to resize it, or double-click to reset. Press the backtick key over a panel or the preview to maximize it, then press again to restore. **Focus** hides both panels and the tool shelf. The double chevron on the shelf shows tool names.

Press **/** outside an input to search animations. Try `299 atkl` to find `battle/sword_heavy/attack_left_299`. Terms can appear in any order. Matching folders open temporarily. **Enter** plays the first visible result, **Up/Down** cycle through results and **Esc** clears a nonempty query. Hover a row to see its full identifier. Choose **Flat** to see every path, or group by folders, prefixes or numbered families. Enable **Natural sort** to put `run_2` before `run_10`.

Choose an animation, then open **Organize**. Save an alias, or enter a collection name and press **Add**. To remove a member, filter by its collection, select the member and press **Remove**. Save a blank alias to restore the original name. Your browser keeps these preferences locally for that asset and variant. Clearing site data removes them. Playback, source files and exports still use the original names.

## Export

**Export** writes the wallpaper to `Documents\SpinalBoard\exports\<scene name>\` and a ready
`<scene name>.zip` next to it (**Open folder** reveals it). The exported package is fully static and
offline:

```
<scene name>\
├── index.html      ← entry (scene baked in)
├── wallpaper.js, style.css
├── assets\ …       only the files your scene references
├── audio\ …
└── runtime\ …      Spine runtimes (with their licenses) when used
```

Keep the folder (or the `.zip`) intact — `index.html` loads the files next to it, so don't move single
files out.

---

## Using it with Lively Wallpaper

Spinal Board exports **don't include a `LivelyInfo.json`** on purpose: Lively writes its own when you add
the wallpaper, so importing is just a normal "add wallpaper":

1. **Export** your scene (above) and note the output folder or `.zip`.
2. **Add it to Lively** — either way works:
   - click **＋ (Add wallpaper)** at the top of Lively's wallpaper grid, then **browse** and select the
     exported `.zip` (or open the folder and pick `index.html`), **or**
   - simply **drag & drop** the exported folder or `.zip` onto Lively's window.
3. Lively imports a copy into its own library and **creates `LivelyInfo.json` itself** (Web wallpaper,
   entry `index.html`). If it asks for a type or entry file, choose **Web / Webpage (`index.html`)** —
   name and description are optional.
4. Click the wallpaper thumbnail to run it on your desktop.

**Interacting with the wallpaper**

- **Click or hold** a character to trigger its reaction/voice (mouse input is enabled by default in
  Lively).
- Lively's volume control sets overall sound; if you can't hear the element's audio, check the Lively
  volume and that the element isn't muted in the editor.
- If clicks stop responding, enable **Lively settings → Wallpaper → Interaction → Wallpaper Input →
  Mouse** (keyboard input is not used by this export).

**Troubleshooting**

- *Wallpaper is black / empty:* delete the entry in Lively and re-import the original `.zip` (keep the
  `.zip` or folder intact — don't import a half-moved folder).
- *No click reaction:* make sure the element has a **Click** animation selected in the editor, and that
  Lively's wallpaper input (mouse) is on.
- *Audio doesn't play:* check Lively volume and the element's audio settings (a cleared snippet or muted
  element plays nothing).

## Other wallpaper apps (brief)

- **Octos** — import the exported `<scene name>.zip`.
- **Wallpaper Engine** — add the exported folder; its `project.json` describes the `index.html` web
  wallpaper.

---

## Notes

- Exported wallpapers run fully offline and never phone home; exports contain **only the files your
  scene references**, and Spine runtimes travel with their license files.
- **Live2D/Cubism is experimental and not fully supported.** Without a separately licensed Cubism
  runtime placed in the right folder, Live2D models will not animate; exports never include Cubism files.
- Content stays on your machine — nothing is uploaded or redistributed.
