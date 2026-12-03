import { expect, test } from '@playwright/test';
import { gameUrl } from './game-url.js';

async function play(page, touch = false) {
  await page.goto(gameUrl('/?debug&quality=low&adapt=0&seed=1729&date=2026-11-17&hour=10'));
  await page.waitForFunction(() => window.__ready);
  const start = page.getByRole('button', { name: /^(Hrát|Pokračovat)$/ });
  if (touch) await start.tap();
  else await start.click();
  await page.evaluate(() => window.__freeze(true));
}

async function go(page, x, z, above = false, drive = false) {
  return page.evaluate(
    async ({ x, z, above, drive }) => {
      const g = window.__game,
        w = g.world;
      const y = above ? w.deckAt(x, z, Infinity, 0) : w.heightAt(x, z);
      if (drive) {
        const car = g.car ?? g.player.lastCar;
        car.place(x, z, Math.PI, y);
        if (g.mode !== 'car') g._enterCar(car);
      } else {
        g.player.place(x, z, y);
      }
      const deadline = performance.now() + 7000;
      do {
        g.chunks.update(x, z, g.camera.far / 1.35, 40, y);
        if (!g.chunks.pending && !g.chunks.heritage.fetching) break;
        await new Promise((resolve) => setTimeout(resolve, 16));
      } while (performance.now() < deadline);
      for (let i = 0; i < 45; i++) g._updateCamera(1 / 60);
      g.env.update(g.camera);
      g.render();
      return { overhead: g.camInfo.heading !== undefined, ids: [...g.chunks.cameraFades.active.keys()], y };
    },
    { x, z, above, drive },
  );
}

test('na nízké kvalitě ustoupí jen zasažený dům a po přepnutí se obnoví', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (entry) => {
    if (entry.type() === 'error' && /shader|WGSL|WebGPU/i.test(entry.text())) errors.push(entry.text());
  });
  await play(page);
  await page.keyboard.press('c');
  await page.evaluate(() => window.__step(1 / 60));
  const result = await go(page, -92, 35);
  expect(result.overhead).toBe(true);
  expect(result.ids).toEqual(['b:86004']);
  const isolated = await page.evaluate(() => {
    const f = window.__game.chunks.cameraFades;
    return [...f.targets.get('b:86004')].every(
      ({ mesh, ranges }) =>
        mesh.geometry.groups
          .filter((group) => group.materialIndex > 0)
          .every((group) =>
            ranges.some(({ id, start, count }) => id === 'b:86004' && start === group.start && count === group.count),
          ) && mesh.material[0].alphaTestNode === null,
    );
  });
  expect(isolated).toBe(true);
  await page.keyboard.press('c');
  await page.evaluate(() => window.__step(1 / 60));
  await expect.poll(() => page.evaluate(() => window.__game.chunks.cameraFades.active.size)).toBe(0);
  expect(errors).toEqual([]);
});

test('z auta je vidět pod Pattonovým mostem i pod Rondelem, nájezd shora zůstane plný', async ({ page }) => {
  await play(page);
  await page.evaluate(() => {
    const g = window.__game;
    g.cameraViews.car = 'overhead';
  });
  const below = await go(page, -187.01, -455.98, false, true);
  expect(below.overhead).toBe(true);
  expect(below.ids.some((id) => id.startsWith('r:'))).toBe(true);
  const above = await go(page, -187.01, -455.98, true, true);
  expect(above.overhead).toBe(true);
  expect(above.y - below.y).toBeGreaterThan(4);
  expect(above.ids).toEqual([]);
  const rondel = await go(page, -137, -741, false, true);
  expect(rondel.overhead).toBe(true);
  expect(rondel.ids.some((id) => id.startsWith('r:'))).toBe(true);
  const tunnel = await page.evaluate(() => {
    const g = window.__game;
    const tube = g.world.tunnels.find(({ approach }) => approach > 0);
    const { x, y, z } = tube.points[Math.floor(tube.points.length / 2)];
    g.car.place(x, z, Math.PI, y);
    g._updateCamera(1 / 60);
    return {
      overhead: g.camInfo.heading !== undefined,
      active: g.chunks.cameraFades.active.size,
      saved: g.cameraViews.car,
    };
  });
  expect(tunnel).toEqual({ overhead: false, active: 0, saved: 'overhead' });
});

test('změna kvality uvolní materiál a znovu zprůhlední jen zasažený dům', async ({ page }) => {
  await play(page);
  await page.keyboard.press('c');
  await page.evaluate(() => window.__step(1 / 60));
  expect((await go(page, -92, 35)).ids).toEqual(['b:86004']);
  const changed = await page.evaluate(async () => {
    const g = window.__game;
    const record = [...g.chunks.cameraFades.targets.get('b:86004')][0];
    const variant = record.variants.get('b:86004');
    let disposed = false;
    variant.addEventListener('dispose', () => {
      disposed = true;
    });
    const applied = await g.setGraphicsChoice('medium');
    return { applied, disposed };
  });
  expect(changed).toEqual({ applied: true, disposed: true });
  const result = await go(page, -92, 35);
  expect(result.overhead).toBe(true);
  expect(result.ids).toEqual(['b:86004']);
});

test.describe('dotykový telefon', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 844, height: 390 } });

  test('volba zprůhlednění se dá vypnout v pauze a přežije otevření nové stránky', async ({ page }) => {
    await play(page, true);
    await page.getByRole('button', { name: 'Kamera', exact: true }).tap();
    await page.evaluate(() => window.__step(1 / 60));
    expect((await go(page, -92, 35)).ids).toEqual(['b:86004']);
    await page.getByRole('button', { name: 'Otevřít pauzu' }).tap();
    await page.getByRole('button', { name: 'Nastavení', exact: true }).tap();
    const setting = page.getByRole('checkbox', { name: 'Zprůhlednit překážky v pohledu shora' });
    await expect(setting).toBeChecked();
    await setting.tap();
    await expect(setting).not.toBeChecked();
    const paused = await page.evaluate(() => ({
      active: window.__game.chunks.cameraFades.active.size,
      overhead: window.__game.camInfo.heading !== undefined,
      saved: JSON.parse(localStorage.getItem('plzen-naplno-v1')).cameraOcclusionEnabled,
    }));
    expect(paused).toEqual({ active: 0, overhead: false, saved: false });
    await play(page, true);
    const result = await go(page, -92, 35);
    expect(result.overhead).toBe(false);
    expect(result.ids).toEqual([]);
  });
});
