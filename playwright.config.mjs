/**
 * Playwright end-to-end configuration (Phase 4 complete — this suite replaced
 * the former WebDriver-BiDi harness scripts/e2e-test.mjs).
 *
 * The dev server is started automatically on 127.0.0.1:8092 (port 8092 keeps
 * it clear of any manually-running 8080 dev server) against the fixture
 * library built by scripts/fetch-fixtures.mjs (public Spine samples,
 * downloaded once into the git-ignored .fixtures/ folder). Browsers are kept in the
 * workspace cache (.pw-browsers, git-ignored) so `npm test` works without a
 * system-wide browser cache. Set LWPG_TEST_PORT to run a second suite at the
 * same time (for example from a git worktree) without a port clash.
 */
import { defineConfig } from "playwright/test";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = dirname(fileURLToPath(import.meta.url));
process.env.PLAYWRIGHT_BROWSERS_PATH ??= join(root, ".pw-browsers");
const port = Number(process.env.LWPG_TEST_PORT) || 8092;
const origin = `http://127.0.0.1:${port}`;
const writeToken = process.env.LWPG_TEST_WRITE_TOKEN || "spinal-board-test-write-token-0123456789";
process.env.LWPG_TEST_WRITE_TOKEN = writeToken;
// Exports call /api/export/open; never open real file-manager windows during tests
// (inherited by the Electron specs' server too).
process.env.LWPG_NO_FILE_MANAGER = "1";

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/global-setup.mjs",
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: origin,
    viewport: { width: 1280, height: 800 },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // The "No AI-generated assets" dialog opens on a browser's first visit
    // and would block stage clicks in fresh contexts; mark it as seen.
    // tests/e2e/disclaimer.spec.js clears this to test the dialog itself.
    storageState: {
      cookies: [],
      origins: [
        {
          origin,
          localStorage: [{ name: "spinalBoard.disclaimerSeen", value: "1" }],
        },
        {
          // Static-site origin used by tests/e2e/browser.spec.js.
          origin: "https://example.test",
          localStorage: [{ name: "spinalBoard.disclaimerSeen", value: "1" }],
        },
      ],
    },
    // Headless environments (containers/CI) often lack a usable Chromium
    // sandbox; disable it there — harmless locally.
    launchOptions: { args: ["--no-sandbox"] },
  },
  webServer: {
    command: `node scripts/fetch-fixtures.mjs && node scripts/serve.mjs ${port}`,
    env: { LWPG_CONTENT: join(root, ".fixtures", "library"), LWPG_EXPORTS: join(root, ".fixtures", "exports"), LWPG_WRITE_TOKEN: writeToken },
    url: origin,
    reuseExistingServer: false,
    timeout: 30_000,
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
});
