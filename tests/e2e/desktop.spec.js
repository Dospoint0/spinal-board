/**
 * Desktop smoke tests: launch the Electron shell (`electron .`) and check the
 * editor boots against the internal server, and that the library can be
 * chosen with the native folder dialog (stubbed in the main process) and is
 * remembered across restarts.
 *
 * Gated behind RUN_ELECTRON=1 because they need a display (Windows, a
 * desktop session, or `xvfb-run` on Linux) plus the local Electron binary
 * (`pnpm install` downloads it). Installer testing stays manual.
 */
import { test, expect } from "playwright/test";
import { _electron } from "playwright";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FIXTURE_LIBRARY } from "../../scripts/fetch-fixtures.mjs";
import { ASSET_VIEW } from "./helpers.js";

// A dedicated port so the app never collides with the test server (8092) or
// a manually running 8080.
const LWPG_PORT = 8137;

async function launch(userData, envOverrides = {}) {
  const args = ["."];
  // Container/CI Chromium sandboxes + GPU stacks often can't start; opt out
  // explicitly (harmless on a normal Windows/Linux desktop run).
  if (process.env.LWPG_ELECTRON_NO_SANDBOX === "1") {
    args.push("--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage");
  }
  const env = { ...process.env, LWPG_PORT: String(LWPG_PORT), LWPG_USER_DATA: userData };
  // The default library is the fixture root; the tests switch to a sub-folder.
  env.LWPG_CONTENT = envOverrides.LWPG_CONTENT || FIXTURE_LIBRARY;
  const electronApp = await _electron.launch({ args, cwd: process.cwd(), env, timeout: 90_000 });
  const page = await electronApp.firstWindow();
  await page.waitForFunction(() => !!window.__spineViewer, undefined, { timeout: 30_000 });
  // Dismiss the first-run "No AI-generated assets" dialog so it can't block clicks.
  await page.evaluate(() => {
    localStorage.setItem("spinalBoard.disclaimerSeen", "1");
    document.getElementById("disclaimer-dialog")?.classList.add("hidden");
  });
  return { electronApp, page };
}

test.describe("desktop app", () => {
  test.skip(!process.env.RUN_ELECTRON, "set RUN_ELECTRON=1 on a machine with a display to run the desktop tests");

  let userData;
  test.beforeEach(() => {
    userData = mkdtempSync(join(tmpdir(), "spinal-board-test-"));
  });
  test.afterEach(() => rmSync(userData, { recursive: true, force: true }));

  test("electron shell opens the working editor", async () => {
    const { electronApp, page } = await launch(userData);
    try {
      await page.waitForFunction(
        () => {
          const p = window.__spineViewer?.player;
          return !!p && !!p.skeleton;
        },
        undefined,
        { timeout: 40_000 }
      );
      expect(await page.title()).toMatch(/Spinal Board/);
      expect(await page.evaluate(() => window.spinalBoard?.isDesktop)).toBe(true);
      await page.waitForSelector("#export-btn", { timeout: 15_000 });
    } finally {
      await electronApp.close();
    }
  });

  test("scene rename works in the Electron renderer", async () => {
    const { electronApp, page } = await launch(userData);
    try {
      await page.locator("#scenes-btn").click();
      await page.getByTitle("Rename scene").click();
      const field = page.getByRole("textbox", { name: "Scene name" });
      await field.fill("Electron scene");
      await page.getByRole("button", { name: "Rename scene", exact: true }).click();
      await expect(page.locator(".scene-item.active .scene-load")).toHaveText("Electron scene (current)");
    } finally {
      await electronApp.close();
    }
  });

  test("native folder dialog switches the library and it is remembered", async () => {
    const pack = join(FIXTURE_LIBRARY, "packs");
    let { electronApp, page } = await launch(userData);
    try {
      // Stub the native dialog: answer with the pack folder.
      await electronApp.evaluate(({ dialog }, dir) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] });
      }, pack);
      page.on("dialog", (d) => d.accept());

      await page.click("#add-char-btn");
      // Desktop build: the path entry is a separate, secondary action.
      await expect(page.locator("#picker-path-btn")).toBeVisible();
      const boot = await page.evaluate(() => window.__spineViewer.bootId);
      await page.click("#picker-folder-btn");
      await page.waitForFunction(
        (b) => window.__spineViewer && window.__spineViewer.bootId !== b && window.__spineViewer.CHARACTERS.length === 2,
        boot,
        { timeout: 30_000 }
      );
      await expect(page.locator("#status")).toContainText("Library loaded: 2 items");

      // The server persisted the choice in the profile's settings file.
      const settings = JSON.parse(readFileSync(join(userData, "settings.json"), "utf8"));
      expect(settings.contentDir).toBe(pack);
    } finally {
      await electronApp.close();
    }

    // A restart opens straight into the chosen library.
    ({ electronApp, page } = await launch(userData));
    try {
      expect(await page.evaluate(() => window.__spineViewer.CHARACTERS.map((c) => c.id))).toEqual([
        "char000101",
        "char000102",
      ]);
    } finally {
      await electronApp.close();
    }
  });

  test("desktop save writes a companion to a granted folder and in place, with undo", async () => {
    const content = mkdtempSync(join(tmpdir(), "spinal-board-content-"));
    const destination = mkdtempSync(join(tmpdir(), "spinal-board-destination-"));
    mkdirSync(join(content, "characters"), { recursive: true });
    cpSync(join(FIXTURE_LIBRARY, "characters", "hero40"), join(content, "characters", "hero40"), { recursive: true });
    const { electronApp, page } = await launch(userData, { LWPG_CONTENT: content });
    try {
      await electronApp.evaluate(({ dialog }, dir) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [dir] });
      }, destination);
      await page.evaluate(() => {
        const v = window.__spineViewer;
        for (const sprite of v.sprites()) v.removeSprite(sprite.id);
        v.addSprite("hero40");
      });
      await page.waitForFunction(() => window.__spineViewer.sprites().some((s) => s.characterId === "hero40")
        && window.__spineViewer.player?.skeleton && window.__spineViewer.activeId);
      const skeletonBefore = readFileSync(join(content, "characters/hero40/hero40_00.skel"));
      await page.locator("#asset-configurer-btn").click();
      const dialog = page.locator(ASSET_VIEW);
      await expect(dialog.locator("[data-viewer-status]")).toHaveText("loaded");
      const slot = await dialog.locator("[data-viewer-spine-part]").first().getAttribute("data-viewer-spine-part");
      await dialog.locator("[data-viewer-spine-part]").first().uncheck();
      const mode = dialog.locator("[data-viewer-save-mode]");
      expect(await mode.locator("option").evaluateAll((options) => options.map((option) => option.value)))
        .toEqual(["inplace", "separate"]);

      await mode.selectOption("separate");
      await dialog.locator("[data-viewer-save-destination]").click();
      await dialog.locator("[data-viewer-save-btn]").click();
      await expect(dialog.locator("[data-viewer-save-status]")).toHaveText("Saved");
      const separateCompanion = join(destination, "characters/hero40/hero40_00.spinal.json");
      expect(existsSync(separateCompanion)).toBe(true);
      expect(JSON.parse(readFileSync(separateCompanion, "utf8")).parts.hidden).toContain(slot);
      for (const name of ["hero40_00.skel", "hero40_00.atlas", "spineboy.png"]) {
        expect(readFileSync(join(destination, "characters/hero40", name)))
          .toEqual(readFileSync(join(content, "characters/hero40", name)));
      }

      await mode.selectOption("inplace");
      await dialog.locator("[data-viewer-save-btn]").click();
      await expect(dialog.locator("[data-viewer-save-status]")).toHaveText("Saved");
      const inPlace = join(content, "characters/hero40/hero40_00.spinal.json");
      expect(JSON.parse(readFileSync(inPlace, "utf8")).parts.hidden).toContain(slot);
      expect(readFileSync(join(content, "characters/hero40/hero40_00.skel"))).toEqual(skeletonBefore);

      await dialog.locator("[data-viewer-undo]").click();
      await expect(dialog.locator("[data-viewer-save-status]")).toHaveText("Undone");
      expect(existsSync(inPlace)).toBe(false);
      expect(existsSync(separateCompanion)).toBe(true);
    } finally {
      await electronApp.close();
      rmSync(content, { recursive: true, force: true });
      rmSync(destination, { recursive: true, force: true });
    }
  });
});
