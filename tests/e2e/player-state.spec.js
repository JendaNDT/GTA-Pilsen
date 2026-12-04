import { test, expect } from '@playwright/test';
import { ACTIVITY_SITES } from '../../src/game/activity-sites.js';
import { gameUrl } from './game-url.js';
import { waitForGame } from './ready.js';

const games = [
  ['chůze', 'foot'],
  ['auto', 'car'],
  ['vrtulník', 'heli'],
  ['kabina MHD', 'cabin'],
  ['směna MHD', 'shift'],
  ['bowling', 'bowling'],
  ['terče', 'targets'],
  ['minigolf', 'golf'],
];

for (const [label, activity] of games) {
  test('E92 – klávesy pro mapu, foto, menu a čas při činnosti ' + label, async ({ page }) => {
    await page.goto(gameUrl('/?debug&quality=low&adapt=0&date=2026-11-09&hour=10'));
    await waitForGame(page);
    await page.getByRole('button', { name: 'Hrát', exact: true }).click();
    const actual = await page.evaluate(
      ({ activity, sites }) => {
        const g = window.__game;
        if (activity === 'car') g._enterCar(g.player.lastCar);
        if (activity === 'heli') g._enterHeli(g.helis[0]);
        if (activity === 'cabin') g.startCabinRide();
        if (activity === 'shift') {
          const offer = g.shifts.offers()[0];
          if (!offer) throw Error('Chybí nabídka směny.');
          const error = g.shifts.start(offer.id);
          if (error) throw Error(error);
        }
        if (['bowling', 'targets', 'golf'].includes(activity)) {
          const kind = activity === 'golf' ? 'minigolf' : activity;
          const site = sites.find((s) => s[activity]);
          const point = activity === 'golf' ? site.golf : site;
          g.player.place(point.x, point.z, g.world.groundY(point.x, point.z));
          g.activities.act({ kind, site });
        }
        return g.activities.playingGolf
          ? 'golf'
          : (g.activities.active?.kind ?? (g.shifts.active ? 'shift' : g.cabin ? 'cabin' : g.mode));
      },
      { activity, sites: ACTIVITY_SITES },
    );
    expect(actual).toBe(activity);
    const press = async (key) => {
      await page.keyboard.press(key);
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
    };
    const indoor = activity === 'bowling' || activity === 'targets';
    await press('m');
    expect(await page.evaluate(() => window.__game.mapOpen)).toBe(!indoor);
    if (!indoor) await press('m');
    const before = await page.evaluate(() => window.__game.clock.now);
    await press('n');
    const jump = await page.evaluate((t) => window.__game.clock.now - t, before);
    if (indoor || activity === 'shift') expect(jump).toBeLessThan(3600);
    else expect(jump).toBeGreaterThanOrEqual(10800);
    await press('o');
    if (indoor) await expect(page.locator('#photo-controls')).toBeHidden();
    else {
      await expect(page.locator('#photo-controls')).toBeVisible();
      await page.locator('#photo-exit').click();
    }
    await press('p');
    await expect(page.locator('#menu')).toBeVisible();
    if (indoor) {
      await expect(page.locator('#btn-map')).toBeDisabled();
      await expect(page.locator('#btn-jobs')).toBeDisabled();
      await expect(page.locator('#btn-here-now')).toBeDisabled();
      await expect(page.locator('#btn-photo')).toBeDisabled();
    }
    await page.getByRole('button', { name: 'Zpět do hry', exact: true }).click();
    if (activity === 'targets') {
      await expect(page.locator('#targets')).toBeVisible();
      expect(await page.evaluate(() => window.__game.activities.playingTargets)).toBe(true);
    }
    await press('Escape');
    await expect(page.locator('#menu')).toBeVisible();
  });
}
