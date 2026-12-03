import { expect, test } from '@playwright/test';
import { gameUrl } from './game-url.js';

async function play(page) {
  await page.goto(gameUrl('/?debug&quality=low&adapt=0&seed=1729&date=2026-11-17&hour=10'));
  await page.waitForFunction(() => window.__ready);
  await page.getByRole('button', { name: /^(Hrát|Pokračovat)$/ }).click();
  await page.evaluate(() => window.__freeze(true));
}

const step = (page) => page.evaluate(() => window.__step(1 / 60));
const view = (page) => page.evaluate(() => window.__game.camInfo.heading !== undefined);
const zoom = (page) => page.evaluate(() => window.__game.overheadZoom);

test('pohled je samostatný pro chůzi a auto a uloží se i po zavření stránky', async ({ page }) => {
  await play(page);
  await step(page);
  expect(await view(page)).toBe(false);
  await page.keyboard.press('c');
  await step(page);
  expect(await view(page)).toBe(true);

  const before = await page.evaluate(() => window.__game.player.z);
  await page.keyboard.down('ArrowUp');
  await page.evaluate(() => window.__step(1 / 60, 35));
  await page.keyboard.up('ArrowUp');
  expect(await page.evaluate(() => window.__game.player.z)).toBeLessThan(before - 0.5);

  const previous = await zoom(page);
  await page.mouse.move(450, 300);
  await page.mouse.wheel(0, -100);
  await expect
    .poll(async () => {
      await step(page);
      return zoom(page);
    })
    .toBeLessThan(previous);

  await page.evaluate(() => window.__game._enterCar(window.__game.player.lastCar));
  await step(page);
  expect(await view(page)).toBe(false);
  await page.keyboard.press('c');
  await step(page);
  expect(await view(page)).toBe(true);
  await page.evaluate(() => window.__game._exitCar());
  await step(page);
  expect(await view(page)).toBe(true);
  await page.keyboard.press('c');
  await step(page);
  expect(await view(page)).toBe(false);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('plzen-naplno-v1')).cameraViews)).toEqual({
    foot: 'behind',
    car: 'overhead',
  });
  await play(page);
  await step(page);
  expect(await view(page)).toBe(false);
  expect(await page.evaluate(() => window.__game.cameraViews.car)).toBe('overhead');
});

test('s vypnutým zprůhledněním pohled shora ustoupí pod mostem i v tunelu a potom se obnoví', async ({ page }) => {
  await play(page);
  await page.keyboard.press('c');
  await step(page);
  const result = await page.evaluate(() => {
    const g = window.__game;
    const w = g.world;
    g.cameraOcclusionEnabled = false;
    const x = -137;
    let z = -707;
    while (z > -895 && w.deckAt(x, z, Infinity, 0) - w.heightAt(x, z) < 4.5) z--;
    const deck = w.deckAt(x, z, Infinity, 0);
    const ground = w.heightAt(x, z);
    g.player.place(x, z, ground);
    g._updateCamera(1 / 60);
    const below = { overhead: g.camInfo.heading !== undefined, cameraY: g.camera.position.y, deck };
    g.player.place(x, z, deck);
    for (let i = 0; i < 30; i++) g._updateCamera(1 / 60);
    const above = { overhead: g.camInfo.heading !== undefined, cameraY: g.camera.position.y };
    const tunnel = w.tunnels.find((tube) => tube.approach > 0);
    const point = tunnel.points[Math.floor(tunnel.points.length / 2)];
    g.player.place(point.x, point.z, point.y);
    g._updateCamera(1 / 60);
    const inside = {
      overhead: g.camInfo.heading !== undefined,
      cameraY: g.camera.position.y,
      ceiling: w.tunnelAt(point.x, point.z, point.y).floor + 5.4,
      savedView: g.cameraViews.foot,
    };
    return { below, above, inside, deck, ground };
  });
  expect(result.deck - result.ground).toBeGreaterThanOrEqual(4.5);
  expect(result.below.overhead).toBe(false);
  expect(result.below.cameraY).toBeLessThan(result.deck);
  expect(result.above.overhead).toBe(true);
  expect(result.above.cameraY).toBeGreaterThan(result.deck + 6);
  expect(result.inside.overhead).toBe(false);
  expect(result.inside.cameraY).toBeLessThan(result.inside.ceiling);
  expect(result.inside.savedView).toBe('overhead');
});

test.describe('dotyková kamera', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 844, height: 390 } });
  test('tlačítko a přiblížení fungují odděleně od páčky i po zrušeném gestu', async ({ page }) => {
    await play(page);
    await step(page);
    const camera = page.getByRole('button', { name: 'Kamera', exact: true });
    await camera.tap();
    await step(page);
    await expect(camera).toHaveAttribute('aria-pressed', 'true');
    expect(await view(page)).toBe(true);
    const report = await page.evaluate(() => {
      const { overheadZoom: before } = window.__game;
      const canvas = document.getElementById('game');
      const stick = document.getElementById('stick');
      const fire = (target, type, points) => {
        const changedTouches = points.map(
          ([identifier, clientX, clientY]) => new Touch({ target, identifier, clientX, clientY }),
        );
        target.dispatchEvent(new TouchEvent(type, { changedTouches, cancelable: true }));
      };
      const bounds = stick.getBoundingClientRect();
      const stickPoint = [3, bounds.x + bounds.width / 2, bounds.y + bounds.height / 3];
      fire(stick, 'touchstart', [stickPoint]);
      fire(canvas, 'touchstart', [[1, 320, 190]]);
      fire(canvas, 'touchmove', [[1, 312, 190]]);
      window.__step(1 / 60);
      const oneFinger = window.__game.overheadZoom;
      fire(canvas, 'touchstart', [[2, 400, 190]]);
      fire(canvas, 'touchmove', [
        [1, 290, 190],
        [2, 425, 190],
      ]);
      window.__step(1 / 60);
      const pinch = window.__game.overheadZoom;
      fire(canvas, 'touchcancel', [[2, 425, 190]]);
      fire(canvas, 'touchmove', [[1, 222, 190]]);
      fire(stick, 'touchend', [stickPoint]);
      window.__step(1 / 60);
      return {
        before,
        oneFinger,
        pinch,
        cancelled: window.__game.overheadZoom,
        heading: window.__game.camInfo.heading,
      };
    });
    expect(report.oneFinger).toBe(report.before);
    expect(report.pinch).toBeLessThan(report.before);
    expect(report.cancelled).toBe(report.pinch);
    expect(report.heading).toBe(Math.PI);
    await page.setViewportSize({ width: 390, height: 844 });
    await camera.tap();
    await step(page);
    await expect(camera).toHaveAttribute('aria-pressed', 'false');
    expect(await view(page)).toBe(false);
  });
});
