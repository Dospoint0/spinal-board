/**
 * Playwright global setup: make sure the fixture library exists (public
 * Spine samples, see scripts/fetch-fixtures.mjs) before any spec runs.
 */
import { buildFixtureLibrary } from "../scripts/fetch-fixtures.mjs";

export default async function globalSetup() {
  await buildFixtureLibrary();
}
