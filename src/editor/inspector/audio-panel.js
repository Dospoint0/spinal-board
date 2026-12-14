/**
 * audio-panel.js: the inspector's Audio section: custom audio list, voice-line
 * categories, mute, and adding or removing a sprite's custom audio files.
 *
 * INDEX
 *   createAudioPanel     build this part from the inspector context
 *   audioButtonLabel     "All", "n/total" or "—" for the selected voice-line categories
 *   rebuildAudioPanel    redraw the Audio section for the active sprite
 *   addCustomAudio       attach an uploaded audio line to a sprite
 *   removeCustomAudio    delete a custom audio file (server file or IndexedDB upload)
 *   nextIdbAudioName     next free file name for an IndexedDB upload
 *   uploadCustomAudio    store an uploaded file (server first, IndexedDB otherwise)
 *   wireAudioControls    connect the add/upload, category and mute listeners
 */
import { saveAudioUpload, deleteAudioUpload, listAudioUploads } from "../../runtime/audio.js";

/** In: ctx (inspector context: scene, charactersById, browserMode, getActiveSprite,
 *   elements), parts (reads refreshSnippetEditor at call time).
 * Out: { audioButtonLabel, rebuildAudioPanel, addCustomAudio, removeCustomAudio,
 *   nextIdbAudioName, uploadCustomAudio, wireAudioControls }
 * Why: a sprite's audio files and categories are one inspector section; the
 *   snippet trimmer below it is refreshed whenever the list changes. */
export function createAudioPanel(ctx, parts) {
  const { scene, charactersById, browserMode, getActiveSprite } = ctx;
  const {
    audioTitle, audioAddBtn, audioUploadInput, audioCustom, audioCatWrap, audioOptions, audioMute, statusEl,
  } = ctx.elements;

  /** In: sprite (or null).
   * Out: "—" without categories, "All" when all are selected, else "selected/total".
   * Why: the Audio heading summarises the voice-line category selection. */
  function audioButtonLabel(sprite) {
    const total = sprite && sprite.audioEntry ? sprite.audioEntry.categories.size : 0;
    if (!total) return "—";
    const selected = sprite.audioCategories.size;
    return selected === total ? "All" : `${selected}/${total}`;
  }

  /** In: none (reads the active sprite).
   * Out: no return value; redraws the custom audio list or the category checkboxes,
   *   the mute box and the heading, then refreshes the snippet trimmer.
   * Why: custom audio replaces the back-compat voice-line category checkboxes. */
  function rebuildAudioPanel() {
    const sprite = getActiveSprite();
    const custom = sprite?.audioEntry?.custom || [];
    const hasCatalog =
      !!sprite && !!sprite.audioEntry && !custom.length && sprite.audioEntry.categories.size > 0;

    audioMute.disabled = !sprite;
    audioMute.checked = !!sprite && sprite.muted;

    if (custom.length) audioTitle.textContent = `Audio (${custom.length})`;
    else if (hasCatalog) audioTitle.textContent = `Audio: ${audioButtonLabel(sprite)}`;
    else audioTitle.textContent = "Audio";

    // Custom audio list (files next to the asset / uploaded).
    audioCustom.innerHTML = "";
    audioCustom.classList.toggle("hidden", !custom.length);
    for (const line of custom) {
      const row = document.createElement("div");
      row.className = "audio-item";

      const name = document.createElement("span");
      name.className = "audio-name";
      name.textContent = line.name;
      name.title = line.url;

      const play = document.createElement("button");
      play.type = "button";
      play.className = "audio-play";
      play.textContent = "▶";
      play.title = "Play this audio";
      play.addEventListener("click", () => {
        // Private SceneController member; reported for a public replacement.
        if (sprite) scene._playAudioUrl(sprite, line.url);
      });

      const del = document.createElement("button");
      del.type = "button";
      del.className = "audio-remove";
      del.textContent = "✕";
      del.title = "Remove this audio file";
      del.addEventListener("click", () => removeCustomAudio(sprite, line));

      row.appendChild(name);
      row.appendChild(play);
      if (!browserMode || line.idb) row.appendChild(del);
      audioCustom.appendChild(row);
    }

    // Back-compat: the voice-line catalogue's categories.
    audioCatWrap.classList.toggle("hidden", !hasCatalog);
    audioOptions.innerHTML = "";
    if (hasCatalog) {
      for (const category of sprite.audioEntry.categories.keys()) {
        const label = document.createElement("label");
        const input = document.createElement("input");
        input.type = "checkbox";
        input.value = category;
        input.checked = sprite.audioCategories.has(category);
        input.addEventListener("change", () => {
          if (input.checked) sprite.audioCategories.add(category);
          else sprite.audioCategories.delete(category);
          audioTitle.textContent = `Audio: ${audioButtonLabel(sprite)}`;
          scene.persistStage();
        });
        label.appendChild(input);
        label.appendChild(document.createTextNode(category));
        audioOptions.appendChild(label);
      }
    }
    parts.refreshSnippetEditor();
  }

  /** In: sprite, line ({ name, url, idb }).
   * Out: no return value; adds the line, redraws the panel, persists, reports it.
   * Why: an upload must show up at once and invalidate the cached audio catalog. */
  function addCustomAudio(sprite, line) {
    let entry = sprite.audioEntry;
    if (!entry) {
      entry = { sourceId: sprite.characterId, categories: new Map(), custom: [] };
      sprite.audioEntry = entry;
    } else if (!Array.isArray(entry.custom)) {
      entry.custom = [];
    }
    if (!entry.custom.some((l) => l.name === line.name)) entry.custom.push(line);
    scene.audioCatalog.invalidate(sprite.characterId);
    rebuildAudioPanel();
    scene.persistStage();
    statusEl.textContent = `Audio added: ${line.name}`;
  }

  /** In: sprite, line (a custom audio line of that sprite).
   * Out: promise; resolves after the line (and any snippet using it) is removed.
   * Why: the file is deleted where it lives: IndexedDB upload or server file.
   * Side effects / errors: failed deletes are logged or ignored; the line goes anyway. */
  async function removeCustomAudio(sprite, line) {
    const entry = sprite.audioEntry;
    if (!entry?.custom) return;
    if (line.idb) {
      try {
        await deleteAudioUpload(sprite.characterId, line.name);
      } catch (err) {
        console.warn("cannot delete audio upload:", err);
      }
      if (line.url) {
        try {
          URL.revokeObjectURL(line.url);
        } catch {}
      }
    } else {
      // A file next to the asset — ask the dev server to delete it.
      try {
        await fetch(`api/audio?path=${encodeURIComponent(line.url)}`, { method: "DELETE" });
      } catch {}
    }
    entry.custom = entry.custom.filter((l) => l !== line);
    // A snippet referencing the deleted file is gone too.
    if (sprite.audioSnippet && sprite.audioSnippet.name === line.name) {
      sprite.audioSnippet = null;
    }
    scene.audioCatalog.invalidate(sprite.characterId);
    rebuildAudioPanel();
    scene.persistStage();
    statusEl.textContent = `Audio removed: ${line.name}`;
  }

  /** In: charId, base (file name stem), ext (".wav" etc.).
   * Out: promise of a file name not used by the character's audio or uploads.
   * Why: IndexedDB uploads follow the server's base_NN naming without a server. */
  async function nextIdbAudioName(charId, base, ext) {
    const character = charactersById.get(charId);
    const existing = new Set();
    for (const url of character?.audio || []) existing.add(url.slice(url.lastIndexOf("/") + 1));
    try {
      for (const u of await listAudioUploads(charId)) existing.add(u.name);
    } catch {}
    const first = `${base}${ext}`;
    if (!existing.has(first)) return first;
    for (let n = 1; n < 1000; n++) {
      const name = `${base}_${String(n).padStart(2, "0")}${ext}`;
      if (!existing.has(name)) return name;
    }
    return `${base}_${Date.now()}${ext}`;
  }

  /** In: sprite, file (File from the upload input).
   * Out: promise; resolves once the file is stored and listed, or a status explains why not.
   * Why: the dev server writes the file next to the asset; without it IndexedDB keeps it. */
  async function uploadCustomAudio(sprite, file) {
    const character = charactersById.get(sprite.characterId);
    if (!character || !character.audioBase || !character.audioDir) {
      statusEl.textContent = "This asset cannot take custom audio.";
      return;
    }
    const dot = file.name.lastIndexOf(".");
    const ext = dot >= 0 ? file.name.slice(dot).toLowerCase() : "";
    const AUDIO_EXTS = [".wav", ".mp3", ".ogg", ".m4a"];
    if (!AUDIO_EXTS.includes(ext)) {
      statusEl.textContent = `Unsupported audio format (${ext || "none"}).`;
      return;
    }
    const base = character.audioBase;
    if (!browserMode) try {
      const res = await fetch(
        `api/audio?folder=${encodeURIComponent(character.audioDir)}&base=${encodeURIComponent(base)}&ext=${encodeURIComponent(ext)}`,
        { method: "POST", body: file }
      );
      if (res.ok) {
        const data = await res.json();
        addCustomAudio(sprite, { name: data.name, url: data.path, idb: false });
        return;
      }
    } catch {
      // No server — fall through to IndexedDB storage.
    }
    try {
      const name = await nextIdbAudioName(sprite.characterId, base, ext);
      await saveAudioUpload(sprite.characterId, name, file);
      addCustomAudio(sprite, { name, url: URL.createObjectURL(file), idb: true });
    } catch (err) {
      console.warn("cannot store audio upload:", err);
      statusEl.textContent = "Could not save the audio file.";
    }
  }

  /** In: none (uses ctx.elements).
   * Out: no return value; adds the add/upload, all/none category and mute listeners.
   * Why: uploads, category choices and muting apply to the active sprite. */
  function wireAudioControls() {
    audioAddBtn.addEventListener("click", () => audioUploadInput.click());
    audioUploadInput.addEventListener("change", () => {
      const file = audioUploadInput.files && audioUploadInput.files[0];
      audioUploadInput.value = ""; // allow re-selecting the same file
      const sprite = getActiveSprite();
      if (!file || !sprite) return;
      uploadCustomAudio(sprite, file);
    });
    audioCatWrap.addEventListener("click", (ev) => {
      const act = ev.target.closest("[data-act]");
      if (!act) return;
      const sprite = getActiveSprite();
      if (!sprite || !sprite.audioEntry || !sprite.audioEntry.categories.size) return;
      if (act.dataset.act === "all") sprite.audioCategories = new Set(sprite.audioEntry.categories.keys());
      else sprite.audioCategories = new Set();
      rebuildAudioPanel();
      scene.persistStage();
    });
    // Muting also stops the sprite's playing audio at once.
    audioMute.addEventListener("change", () => {
      const sprite = getActiveSprite();
      if (!sprite) return;
      sprite.muted = audioMute.checked;
      if (sprite.muted && sprite.audio) {
        try {
          sprite.audio.pause();
        } catch {}
        sprite.audio = null;
      }
      scene.persistStage();
    });
  }

  return {
    audioButtonLabel,
    rebuildAudioPanel,
    addCustomAudio,
    removeCustomAudio,
    nextIdbAudioName,
    uploadCustomAudio,
    wireAudioControls,
  };
}
