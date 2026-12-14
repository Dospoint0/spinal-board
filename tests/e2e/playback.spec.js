/**
 * Spine playback semantics: version dispatch, variant loading + defaults,
 * click/hold behaviour. Uses the fixture library's public spineboy exports
 * (scripts/fetch-fixtures.mjs): hero40 (Spine 4.0, with aim/cover variants),
 * hero41 (4.1), hero42 (4.2), boy38 (3.8 binary) and boy37 (3.7 JSON).
 */
import { test, expect } from "playwright/test";
import { bootEditor, evalIn, renderedPixels, waitTruthy } from "./helpers.js";

const EXPECTED = {
  hero40: { version: "4.0.31", anims: 11 },
  hero41: { version: "4.1.17", anims: 11 },
  hero42: { version: /^4\.2\./, anims: 11 },
  boy38: { version: /^3\.8\./, anims: 11 },
  boy37: { version: /^3\.7\./, anims: 7 },
};
/** spineboy-ess (the aim/cover variants) has 8 animations. */
const VARIANT_ANIMS = 8;

/** Select a fixture and wait until ITS skeleton (by version) is loaded. */
async function loadFixture(page, id) {
  await evalIn(page, `window.__spineViewer.selectCharacter(${JSON.stringify(id)}); true`);
  const v = EXPECTED[id].version;
  const check = v instanceof RegExp ? `${v}.test(ver)` : `ver === ${JSON.stringify(v)}`;
  await waitTruthy(
    page,
    `(() => { const v = window.__spineViewer; const s = v.sprites().find((x) => x.id === v.activeId);
      const ver = v.player?.skeleton?.data.version; return s?.characterId === ${JSON.stringify(id)} && !!ver && ${check}; })()`
  );
  return id;
}

test("every supported Spine version loads (3.7 JSON, 3.8, 4.0, 4.1, 4.2)", async ({ page }) => {
  await bootEditor(page);
  for (const [id, exp] of Object.entries(EXPECTED)) {
    await loadFixture(page, id);
    const version = await evalIn(page, `window.__spineViewer.player.skeleton.data.version`);
    if (exp.version instanceof RegExp) expect(version).toMatch(exp.version);
    else expect(version).toBe(exp.version);
    expect(await evalIn(page, `window.__spineViewer.player.animationNames.length`), id).toBe(exp.anims);
    expect(await renderedPixels(page), `${id} draws`).toBeGreaterThan(500);
  }
  expect(await evalIn(page, `window.__spineViewer.player.currentAnimation`)).toBe("idle");
});

// B-019: a 3.x model alone on the stage drew nothing; it only drew when a 4.x
// model had drawn earlier in the same frame (the default 4.0 sprite hid it above).
for (const id of ["boy38", "boy37"]) {
  test(`a Spine ${id === "boy38" ? "3.8" : "3.7 JSON"} model alone on the stage draws`, async ({ page }) => {
    await bootEditor(page);
    await loadFixture(page, id);
    await evalIn(page, `(() => { const v = window.__spineViewer;
      for (const s of v.sprites()) if (s.characterId !== ${JSON.stringify(id)}) v.removeSprite(s.id);
      return true; })()`);
    expect(await evalIn(page, `window.__spineViewer.sprites().map((s) => s.characterId)`)).toEqual([id]);
    expect(await renderedPixels(page), `${id} draws alone`).toBeGreaterThan(500);
  });
}

test("variants in a subfolder and flat next to the base both load", async ({ page }) => {
  await bootEditor(page);
  await loadFixture(page, "hero40");
  const options = await page.locator("#variant-select option").allTextContents();
  expect(options).toEqual(expect.arrayContaining(["normal", "aim", "cover"]));

  for (const variant of ["cover", "aim"]) {
    await page.selectOption("#variant-select", variant);
    await waitTruthy(page, `window.__spineViewer.player.animationNames.length === ${VARIANT_ANIMS}`);
  }
  await page.selectOption("#variant-select", "normal");
  await waitTruthy(page, `window.__spineViewer.player.animationNames.length === ${EXPECTED.hero40.anims}`);
});

test("click/hold plays the click animation and returns to idle", async ({ page }) => {
  await bootEditor(page);
  await loadFixture(page, "hero40");

  // spineboy has no conventional reaction animation, so the default is none.
  expect(await evalIn(page, `document.getElementById("click-select").value`)).toBe("none");
  await page.selectOption("#click-select", "jump");

  const state = () => evalIn(page, `(() => { const t = window.__spineViewer.player.state.tracks[0]; return { name: t.animation?.name ?? null, loop: t.loop }; })()`);

  // Press the sprite centre and hold: the click animation must loop.
  await pressCenter(page, true);
  await page.waitForTimeout(300);
  expect(await state()).toMatchObject({ name: "jump", loop: true });
  await page.waitForTimeout(900);
  expect((await state()).name).toBe("jump");
  await release(page);
  // After release the instance finishes and the previous animation resumes.
  await page.waitForFunction(() => {
    const t = window.__spineViewer.player.state.tracks[0];
    return t.animation?.name === "idle";
  });
  expect((await state()).name).toBe("idle");

  // Pressing outside the sprite does nothing.
  await pressCorner(page);
  await page.waitForTimeout(250);
  await release(page);
  await page.waitForTimeout(150);
  expect((await state()).name).toBe("idle");

  // Setting the click to "none" disables the reaction.
  await page.selectOption("#click-select", "none");
  await pressCenter(page, true);
  await page.waitForTimeout(250);
  await release(page);
  await page.waitForTimeout(150);
  expect((await state()).name).toBe("idle");
});

async function pressCenter(page, hold = true) {
  await evalIn(page, `(() => {
    const c = window.__spineViewer.activeCanvas;
    const r = c.getBoundingClientRect();
    const p = window.__spineViewer.activeCenter;
    c.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 1, isPrimary: true, button: 0, buttons: 1, clientX: r.left + p.x, clientY: r.top + p.y }));
    return true;
  })()`);
  if (!hold) await release(page);
}
async function pressCorner(page) {
  await evalIn(page, `(() => {
    const c = window.__spineViewer.activeCanvas;
    const r = c.getBoundingClientRect();
    c.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 2, isPrimary: true, button: 0, buttons: 1, clientX: r.left + 4, clientY: r.top + 4 }));
    return true;
  })()`);
}
async function release(page) {
  await evalIn(page, `window.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 1, button: 0, buttons: 0, clientX: 0, clientY: 0 })); true`);
}
