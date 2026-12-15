/**
 * B-047/B-048/B-049 groundwork: SpineModel part queries (`slotsAtPoint`,
 * `slotsInRect`, `animationParts`) on the fixture spineboys: hero40 (4.0,
 * default), hero42 (4.2), boy38 (3.8) and boy37 (3.7 JSON). Also guards the
 * shared outline rules behind `hitTest` (3.x/4.0 regions, mesh hulls, 3.7 bones).
 *
 * INDEX
 *   loadFixture   select a fixture on the active sprite and pause it
 *   headPoint     stage and world centre of the head slot's outline
 *   visibleTopFirst   expected visible slot names, topmost first
 *   partsOf       animationParts plus consistency checks computed in the page
 */
import { test, expect } from "playwright/test";
import { bootEditor, evalIn, waitTruthy } from "./helpers.js";

/** In: page, fixture id. Out: none; the active sprite shows that fixture, paused.
 * Why: a paused pose keeps outlines identical across evaluate calls. */
async function loadFixture(page, id) {
  await evalIn(page, `window.__spineViewer.selectCharacter(${JSON.stringify(id)}); true`);
  await waitTruthy(page, `(() => { const v = window.__spineViewer; const s = v.sprites().find((x) => x.id === v.activeId);
    return s?.characterId === ${JSON.stringify(id)} && !!v.player?.skeleton && !!v.player.modelRect(1, 1); })()`);
  await page.evaluate(() => {
    const p = window.__spineViewer.player;
    if (!p.paused) p.togglePause();
  });
}

/** In: page. Out: { x, y } stage centre and { wx, wy } world centre of the head
 * outline (region quad or mesh hull), plus canvas { w, h }.
 * Why: the head is a region in 3.7 and a mesh in later spineboys. */
function headPoint(page) {
  return page.evaluate(() => {
    const { player: p, activeCanvas: c } = window.__spineViewer;
    const w = c.clientWidth, h = c.clientHeight;
    const slot = p.skeleton.findSlot("head"), a = slot.attachment;
    let v, n;
    if (a instanceof p.runtime.RegionAttachment) {
      v = new Float32Array(8); n = 4;
      a.computeWorldVertices("sequence" in a ? slot : slot.bone, v, 0, 2);
    } else {
      n = (a.hullLength || a.worldVerticesLength) / 2; v = new Float32Array(n * 2);
      a.computeWorldVertices(slot, 0, n * 2, v, 0, 2);
    }
    let wx = 0, wy = 0;
    for (let i = 0; i < n; i++) { wx += v[2 * i] / n; wy += v[2 * i + 1] / n; }
    return { ...p.worldToScreen(wx, wy, w, h), wx, wy, w, h };
  });
}

/** In: page. Out: visible drawn slot names, topmost first, by the documented rule.
 * Why: a rect over everything must return exactly these. */
function visibleTopFirst(page) {
  return page.evaluate(() => {
    const { player: p } = window.__spineViewer;
    const rt = p.runtime, hidden = p.hiddenParts;
    return p.skeleton.drawOrder.filter((s) => s.bone.active !== false && s.attachment && s.color.a > 0 &&
      !hidden.has(s.data.name) && (s.attachment instanceof rt.RegionAttachment || s.attachment instanceof rt.MeshAttachment))
      .map((s) => s.data.name).reverse();
  });
}

/** In: page, animation name. Out: animationParts result plus `ok` consistency flags.
 * Why: checks skeleton order and the moved rules without re-implementing timelines. */
function partsOf(page, name) {
  return page.evaluate((name) => {
    const p = window.__spineViewer.player, sk = p.skeleton;
    const parts = p.animationParts(name);
    if (!parts) return { parts };
    const ordered = (names, all) => names.every((n, i) => i === 0 || all.indexOf(names[i - 1]) < all.indexOf(n));
    const boneMoved = new Set(parts.bones.moved), slotKeyed = new Set(parts.slots.keyed);
    const descendantsOk = sk.bones.every((b) => !b.parent || !boneMoved.has(b.parent.data.name) || boneMoved.has(b.data.name));
    const slotsOk = sk.slots.every((s) => parts.slots.moved.includes(s.data.name) ===
      (slotKeyed.has(s.data.name) || boneMoved.has(s.bone.data.name)));
    const keyedInMoved = parts.bones.keyed.every((n) => boneMoved.has(n));
    const inOrder = ordered(parts.bones.keyed, p.boneNames) && ordered(parts.bones.moved, p.boneNames) &&
      ordered(parts.slots.keyed, p.partNames) && ordered(parts.slots.moved, p.partNames);
    return { parts, ok: { descendantsOk, slotsOk, keyedInMoved, inOrder } };
  }, name);
}

const HEADISH = /head|goggles|eye|mouth|hair/;
const ALL_OK = { descendantsOk: true, slotsOk: true, keyedInMoved: true, inOrder: true };

test("slotsAtPoint finds the head topmost-first and nothing off the model", async ({ page }) => {
  await bootEditor(page);
  await loadFixture(page, "hero40");
  const head = await headPoint(page);
  const r = await page.evaluate(({ x, y, w, h }) => {
    const p = window.__spineViewer.player;
    return { names: p.slotsAtPoint(x, y, w, h), hit: p.hitTest(x, y, w, h), off: p.slotsAtPoint(-500, -500, w, h) };
  }, head);
  expect(r.names[0]).toMatch(HEADISH);
  expect(r.names).toContain("head");
  expect(r.hit).toBe(true);
  expect(r.off).toEqual([]);
  const order = await page.evaluate(() => window.__spineViewer.player.skeleton.drawOrder.map((s) => s.data.name));
  const drawIdx = r.names.map((n) => order.indexOf(n));
  expect(drawIdx).toEqual([...drawIdx].sort((a, b) => b - a));
});

test("slotBone names the bone a slot is attached to", async ({ page }) => {
  await bootEditor(page);
  await loadFixture(page, "hero40");
  const r = await page.evaluate(() => {
    const p = window.__spineViewer.player;
    return { head: p.slotBone("head"), expected: p.skeleton.findSlot("head").bone.data.name, unknown: p.slotBone("no-such-slot") };
  });
  expect(r.head).toBe("head");
  expect(r.head).toBe(r.expected);
  expect(r.unknown).toBeNull();
});

test("slotsInRect returns a top-first subset for part of the model and every visible slot for all of it", async ({ page }) => {
  await bootEditor(page);
  await loadFixture(page, "hero40");
  const expected = await visibleTopFirst(page);
  const r = await page.evaluate(() => {
    const { player: p, activeCanvas: c } = window.__spineViewer;
    const w = c.clientWidth, h = c.clientHeight, m = p.modelRect(w, h);
    const quarter = (m.bottom - m.top) / 4;
    return {
      all: p.slotsInRect(-1e4, -1e4, 1e4, 1e4, w, h),
      upper: p.slotsInRect(m.left, m.top, m.right, m.top + quarter, w, h),
      lower: p.slotsInRect(m.right, m.bottom, m.left, m.bottom - quarter, w, h), // edges in any order
      empty: p.slotsInRect(-600, -600, -500, -500, w, h),
    };
  });
  expect(r.all).toEqual(expected);
  expect(r.all.length).toBeGreaterThan(10);
  for (const part of [r.upper, r.lower]) {
    expect(part.length).toBeGreaterThan(0);
    expect(part.length).toBeLessThan(r.all.length);
    expect(part).toEqual(r.all.filter((n) => part.includes(n)));
  }
  expect(r.upper).toContain("head");
  expect(r.lower).not.toContain("head");
  expect(r.empty).toEqual([]);
});

test("a hidden slot is excluded from both queries", async ({ page }) => {
  await bootEditor(page);
  await loadFixture(page, "hero40");
  const head = await headPoint(page);
  const query = () => page.evaluate(({ x, y, w, h }) => {
    const p = window.__spineViewer.player;
    return { at: p.slotsAtPoint(x, y, w, h), all: p.slotsInRect(-1e4, -1e4, 1e4, 1e4, w, h) };
  }, head);
  const setHidden = (on) => evalIn(page, `window.__spineViewer.elements.setPartHidden(window.__spineViewer.activeId, "head", ${on})`);
  await setHidden(true);
  const hidden = await query();
  expect(hidden.at).not.toContain("head");
  expect(hidden.all).not.toContain("head");
  expect(hidden.all).toEqual(await visibleTopFirst(page));
  await setHidden(false);
  expect((await query()).at).toContain("head");
});

test("rotation and mirror still find the head at its moved stage point", async ({ page }) => {
  await bootEditor(page);
  await loadFixture(page, "hero40");
  const before = await headPoint(page);
  for (const step of ["rotate", "mirror"]) {
    await page.evaluate((step) => {
      const v = window.__spineViewer;
      if (step === "rotate") v.elements.setRotation(v.activeId, 90);
      else v.player.setMirror(true);
    }, step);
    const r = await page.evaluate(({ wx, wy, x, y, w, h }) => {
      const p = window.__spineViewer.player, s = p.worldToScreen(wx, wy, w, h);
      return {
        moved: Math.hypot(s.x - x, s.y - y),
        at: p.slotsAtPoint(s.x, s.y, w, h),
        old: p.slotsAtPoint(x, y, w, h),
        box: p.slotsInRect(s.x - 3, s.y - 3, s.x + 3, s.y + 3, w, h),
        rotation: p.rotation, mirror: p.mirror,
      };
    }, before);
    expect(r.rotation).toBe(90);
    expect(r.moved, step).toBeGreaterThan(20);
    expect(r.at, step).toContain("head");
    // Mirroring a turned model can move the head less than its own width.
    if (step === "rotate") expect(r.old, step).not.toContain("head");
    expect(r.box, step).toContain("head");
    if (step === "mirror") expect(r.mirror).toBe(true);
    Object.assign(before, await headPoint(page)); // the next step starts from the current stage point
  }
});

test("animationParts lists keyed and moved parts per animation (4.0, 4.2)", async ({ page }) => {
  await bootEditor(page);
  for (const id of ["hero40", "hero42"]) {
    if (id !== "hero40") await loadFixture(page, id);
    const walk = await partsOf(page, "walk"), shoot = await partsOf(page, "shoot"), aim = await partsOf(page, "aim");
    for (const r of [walk, shoot, aim]) expect(r.ok, id).toEqual(ALL_OK);
    expect(walk.parts.bones.keyed.some((n) => /thigh|shin|foot|leg/.test(n)), id).toBe(true);
    expect(shoot.parts.slots.keyed, id).toContain("muzzle");
    expect(walk.parts.bones.keyed, id).not.toEqual(shoot.parts.bones.keyed);
    expect(walk.parts.slots.moved, id).not.toEqual(shoot.parts.slots.moved);
    // aim drives transform constraints; their bones count as moved.
    const constrained = await page.evaluate(() => [...new Set(window.__spineViewer.player.skeleton.transformConstraints
      .filter((c) => /aim/.test(c.data.name)).flatMap((c) => c.bones.map((b) => b.data.name)))]);
    expect(constrained.length, id).toBeGreaterThan(0);
    for (const bone of constrained) expect(aim.parts.bones.moved, `${id} ${bone}`).toContain(bone);
    expect((await partsOf(page, "no-such-animation")).parts).toBeNull();
    expect(await evalIn(page, `window.__spineViewer.player.animationParts(undefined)`)).toBeNull();
  }
});

test("Spine 3.8 and 3.7: head hit test, part queries and animationParts", async ({ page }) => {
  await bootEditor(page);
  for (const id of ["boy38", "boy37"]) {
    await loadFixture(page, id);
    const head = await headPoint(page);
    const r = await page.evaluate(({ x, y, w, h }) => {
      const p = window.__spineViewer.player;
      return { at: p.slotsAtPoint(x, y, w, h), hit: p.hitTest(x, y, w, h), all: p.slotsInRect(-1e4, -1e4, 1e4, 1e4, w, h) };
    }, head);
    expect(r.hit, id).toBe(true);
    expect(r.at[0], id).toMatch(HEADISH);
    expect(r.at, id).toContain("head");
    expect(r.all, id).toEqual(await visibleTopFirst(page));
    const walk = await partsOf(page, "walk"), shoot = await partsOf(page, "shoot");
    for (const a of [walk, shoot]) expect(a.ok, id).toEqual(ALL_OK);
    expect(walk.parts.bones.keyed.some((n) => /thigh|shin|foot|leg/.test(n)), id).toBe(true);
    expect(walk.parts.bones.keyed, id).not.toEqual(shoot.parts.bones.keyed);
    expect((await partsOf(page, "no-such-animation")).parts).toBeNull();
  }
});
