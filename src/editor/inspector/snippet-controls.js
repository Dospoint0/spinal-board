/**
 * snippet-controls.js: the inspector's audio snippet section: pick one of the
 * active sprite's custom audio files and trim the part it plays when pressed.
 *
 * INDEX
 *   createSnippetControls   build this part from the inspector context
 *   snippetEditor           the shared waveform trimmer, created on first use
 *   currentSnippetLine      the audio line the trimmer targets for a sprite
 *   applySnippetFromUI      store a trimmed range as the sprite's snippet
 *   setSnippetInputs        write start/end into the number inputs quietly
 *   refreshSnippetEditor    redraw the section for the active sprite
 *   wireSnippetControls     connect the file, clear, start/end and preview listeners
 *
 * NOTES
 *   The waveform itself (wavesurfer.js) lives in audio-snippet-editor.js.
 */
import { assetUrl } from "../../runtime/asset-source.js";
import { SnippetWaveform } from "./audio-snippet-editor.js";

const fmtSec = (v) => `${(Number(v) || 0).toFixed(2)}s`;

/** In: ctx (inspector context: scene, getActiveSprite, elements).
 * Out: { snippetEditor, currentSnippetLine, applySnippetFromUI, setSnippetInputs,
 *   refreshSnippetEditor, wireSnippetControls }
 * Why: trimming is editor-only (wavesurfer.js); the runtime just plays the stored range. */
export function createSnippetControls(ctx) {
  const { scene, getActiveSprite } = ctx;
  const {
    audioSnippetEl, snippetFileSel, snippetWaveEl, snippetStartInput, snippetEndInput,
    snippetPreviewBtn, snippetClearBtn, snippetHint,
  } = ctx.elements;

  let snippetWave = null;
  let snippetSpriteId = null;
  let snippetFileUrl = null;
  let snippetInputsLocked = false;

  /** In: none.
   * Out: the one SnippetWaveform, created on first call.
   * Why: created lazily, since the panel can rebuild before the waveform is needed;
   *   dragging the region stores the snippet on the active sprite. */
  function snippetEditor() {
    if (!snippetWave) {
      snippetWave = new SnippetWaveform(snippetWaveEl, (start, end) => {
        const sprite = getActiveSprite();
        if (sprite) applySnippetFromUI(sprite, start, end);
      });
    }
    return snippetWave;
  }

  /** In: sprite (or null).
   * Out: the custom audio line named by the sprite's snippet, else its first line, else null.
   * Why: a snippet belongs to one audio file; without one the first file is trimmed. */
  function currentSnippetLine(sprite) {
    const custom = sprite?.audioEntry?.custom || [];
    if (!custom.length) return null;
    const snip = sprite.audioSnippet;
    if (snip && custom.some((l) => l.name === snip.name)) {
      return custom.find((l) => l.name === snip.name) ?? null;
    }
    return custom[0];
  }

  /** In: sprite, start, end (seconds).
   * Out: no return value; stores the snippet and updates the inputs and hint.
   * Why: dragging and typing both end here, so the model and inputs agree. */
  function applySnippetFromUI(sprite, start, end) {
    const line = currentSnippetLine(sprite);
    if (!line) return;
    scene.setAudioSnippet(sprite.id, {
      name: line.name,
      file: line.idb ? null : line.url,
      start,
      end,
    });
    snippetInputsLocked = true;
    snippetStartInput.value = fmtSec(start).slice(0, -1);
    snippetEndInput.value = fmtSec(end).slice(0, -1);
    snippetInputsLocked = false;
    snippetHint.textContent = `Snippet set: ${fmtSec(start)} → ${fmtSec(end)} (plays on press)`;
  }

  /** In: start, end (seconds, possibly null).
   * Out: no return value; writes both inputs with two decimals.
   * Why: the lock keeps the inputs' own listeners from storing the value back. */
  function setSnippetInputs(start, end) {
    snippetInputsLocked = true;
    snippetStartInput.value = (Number(start) || 0).toFixed(2);
    snippetEndInput.value = (Number(end) || 0).toFixed(2);
    snippetInputsLocked = false;
  }

  /** In: none (reads the active sprite).
   * Out: promise; resolves once the section shows the sprite's snippet.
   * Why: the waveform reloads only when the sprite or file changed, since decoding is slow.
   * Side effects / errors: an undecodable file shows a hint instead of a waveform. */
  async function refreshSnippetEditor() {
    const sprite = getActiveSprite();
    const custom = sprite?.audioEntry?.custom || [];
    const show = !!sprite && custom.length > 0;
    audioSnippetEl.classList.toggle("hidden", !show);
    if (!show) {
      snippetSpriteId = null;
      snippetFileUrl = null;
      snippetFileSel.innerHTML = "";
      snippetHint.textContent = "";
      snippetEditor().destroy();
      return;
    }

    const snip =
      sprite.audioSnippet && custom.some((l) => l.name === sprite.audioSnippet.name)
        ? sprite.audioSnippet
        : null;
    const chosenName = snip ? snip.name : custom[0].name;

    // Refresh the file <select> options for this sprite's audio files.
    snippetFileSel.innerHTML = "";
    for (const line of custom) {
      const opt = document.createElement("option");
      opt.value = line.name;
      opt.textContent = line.name;
      opt.selected = line.name === chosenName;
      snippetFileSel.appendChild(opt);
    }

    const line = custom.find((l) => l.name === chosenName) ?? custom[0];
    if (!line) return;

    if (snippetSpriteId === sprite.id && snippetFileUrl === line.url) {
      // Already showing this file — keep the region in sync with the model.
      if (!snip) setSnippetInputs(0, snippetEditor().duration ?? (snippetEndInput.value || 0));
      else setSnippetInputs(snip.start, snip.end ?? (snippetEditor().duration ?? snip.start));
      return;
    }

    snippetSpriteId = sprite.id;
    snippetFileUrl = line.url;
    snippetHint.textContent = "Loading waveform…";
    const sid = sprite.id;
    const ok = await snippetEditor().load(assetUrl(line.url), snip ? snip.start : 0, snip ? snip.end : null);
    // The active sprite may have changed while the audio was decoding.
    const still = getActiveSprite();
    if (!still || still.id !== sid) return;
    if (ok) {
      const dur = snippetEditor().duration;
      if (snip) setSnippetInputs(snip.start, snip.end != null ? snip.end : dur ?? snip.start);
      else setSnippetInputs(0, dur ?? 0);
      snippetHint.textContent = snip
        ? `Snippet: ${fmtSec(snip.start)} → ${fmtSec(snip.end ?? dur)}`
        : "Drag the region's edges to trim; the element plays the highlighted part when pressed.";
    } else {
      snippetHint.textContent = "Could not decode this audio file for trimming.";
    }
  }

  /** In: none (uses ctx.elements).
   * Out: no return value; adds the file, clear, start/end and preview listeners.
   * Why: typed ranges and previews act on the active sprite's snippet. */
  function wireSnippetControls() {
    snippetFileSel.addEventListener("change", () => {
      const sprite = getActiveSprite();
      if (!sprite) return;
      // A snippet belongs to one audio file — switching files starts untrimmed.
      scene.setAudioSnippet(sprite.id, null);
      snippetSpriteId = null;
      snippetFileUrl = null;
      snippetHint.textContent = "";
      refreshSnippetEditor();
    });

    snippetClearBtn.addEventListener("click", () => {
      const sprite = getActiveSprite();
      if (!sprite) return;
      scene.setAudioSnippet(sprite.id, null);
      snippetSpriteId = null;
      snippetFileUrl = null;
      setSnippetInputs(0, snippetEditor().duration ?? 0);
      snippetHint.textContent = "No snippet — the element plays its audio normally.";
      refreshSnippetEditor();
    });

    snippetStartInput.addEventListener("input", () => {
      if (snippetInputsLocked) return;
      const sprite = getActiveSprite();
      const s = parseFloat(snippetStartInput.value);
      const e = parseFloat(snippetEndInput.value);
      if (!sprite || !Number.isFinite(s) || !Number.isFinite(e) || e <= s) return;
      applySnippetFromUI(sprite, s, e);
      snippetEditor().update(s, e);
    });

    snippetEndInput.addEventListener("input", () => {
      if (snippetInputsLocked) return;
      const sprite = getActiveSprite();
      const s = parseFloat(snippetStartInput.value);
      const e = parseFloat(snippetEndInput.value);
      if (!sprite || !Number.isFinite(s) || !Number.isFinite(e) || e <= s) return;
      applySnippetFromUI(sprite, s, e);
      snippetEditor().update(s, e);
    });

    snippetPreviewBtn.addEventListener("click", () => {
      const sprite = getActiveSprite();
      const line = currentSnippetLine(sprite);
      if (!sprite || !line) return;
      const s = parseFloat(snippetStartInput.value) || 0;
      const e = parseFloat(snippetEndInput.value);
      if (!Number.isFinite(e) || e <= s) {
        snippetHint.textContent = "Set a valid end after the start to preview.";
        return;
      }
      if (!sprite.audioSnippet) {
        scene.setAudioSnippet(sprite.id, {
          name: line.name,
          file: line.idb ? null : line.url,
          start: s,
          end: e,
        });
      }
      snippetEditor().update(s, e);
      snippetEditor().preview();
      snippetHint.textContent = `Previewing ${fmtSec(s)} → ${fmtSec(e)}`;
    });
  }

  return {
    snippetEditor,
    currentSnippetLine,
    applySnippetFromUI,
    setSnippetInputs,
    refreshSnippetEditor,
    wireSnippetControls,
  };
}
