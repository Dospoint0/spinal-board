# Third-party notices

Spinal Board does not ship user libraries or proprietary Cubism runtimes. The [asset credits](assets/CREDITS.md) document the editor’s bundled backdrop, sounds, fonts and CC0 demo character. The demo’s CC0 dedication does not cover the Spine software that renders it.

Exported wallpapers that use speech bubbles copy the needed SIL OFL 1.1 typefaces (Comic Neue and Bangers for the comic look, Press Start 2P and VT323 for the pixel look) into `fonts/`, together with each font’s `OFL-*.txt` licence. The bubbles themselves are drawn in code.

## Runtime dependencies bundled into the app / exported wallpapers

| Component | Role | License | Where it lives |
| --------- | ---- | ------- | -------------- |
| [esbuild](https://esbuild.github.io/) | bundling (dev-time) | MIT | dev dependency |
| [Electron](https://www.electronjs.org/) | desktop app shell (V1 Windows app) | MIT (Electron); its bundled Chromium/Node/V8 components carry their own permissive licenses (BSD/MIT-style) | dev dependency; the installed app IS an Electron app (NSIS package) |
| [Spine Runtimes](http://esotericsoftware.com/) `spine-webgl` 3.7.94, 3.8.95, 4.0.31, 4.1.56, 4.2.120 | Spine .skel/.json decoding/rendering | Spine Runtimes License; see licensing note below | vendored under `vendor/spine-<version>/`; each has its own `LICENSE`. **Exported wallpaper packages copy these runtimes into `runtime/` together with their `LICENSE.txt` files.** |
| [gifuct-js](https://github.com/matt-way/gifuct-js) | animated GIF decoding | MIT | npm dependency, bundled |
| [wavesurfer.js](https://wavesurferjs.org/) | audio waveform UI (editor only) | BSD-3-Clause | npm dependency, editor bundle only |
| [Playwright](https://playwright.dev/) | e2e tests (dev-time) | Apache-2.0 | dev dependency |
| [electron-builder](https://www.electron.build/) | NSIS packaging (dev-time) | MIT | dev dependency |

### Spine licensing

Spine Runtimes are not MIT-licensed. See the license next to each vendored runtime and [section 2 of the Spine Editor license](https://esotericsoftware.com/spine-editor-license#s2). Unless the product is distributed under applicable Spine Editor license rights, Spine runtime use requires each user to have their own Spine Editor license. Verify the terms before publicly distributing the editor or wallpapers containing those runtimes. The site build and wallpaper ZIPs retain the runtime notices.

## Explicitly never shipped

- **Live2D/Cubism SDK for Web** (`vendor/cubism/`): licensed, user-provided.
  Cubism Framework sources are under the Live2D Open Software License and the
  Core under the Live2D Proprietary Software License — both are user-local,
  git-ignored, never bundled, and never copied into exports. Exported packages
  ship an empty `cubism/` folder with instructions. Live2D is not a supported
  feature of this project.
- **User content** (`content/`): all Spine/Live2D/media/audio assets are
  user-local. Exports copy only the referenced files.
- **Test fixtures**: the e2e tests download Esoteric Software's public
  `spineboy` example exports (from the spine-runtimes repository) into the
  git-ignored `.fixtures/` folder at test time; they are never committed or
  packaged. `tests/fixtures/media/` holds tiny generated sample media.
- No other third-party binaries or asset packs are distributed.
