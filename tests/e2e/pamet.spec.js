import { expect, test } from '@playwright/test';
import { gameUrl } from './game-url.js';
import { waitForGame } from './ready.js';

const stops = [
  ['Lochotín', -800, -1533],
  ['Bory', -1215, 2771],
  ['Doubravka', 3274, -1374],
  ['Rokycany', 15701, 461],
  ['Hrádek', 19932, 4150],
  ['Dobřív', 22660, 3104],
  ['náměstí Republiky', 0, 0],
];

test('E93 – tři cesty do Dobříva a zpět uvolní prostředky všech dlaždic @dlouhy', async ({ page }, info) => {
  await page.goto(gameUrl('/?debug&seed=1729&quality=low&adapt=0&date=2026-11-09&hour=10'));
  await waitForGame(page);
  await page.getByRole('button', { name: 'Hrát', exact: true }).click();
  await page.evaluate(() => window.__freeze(true));
  const samples = [];
  for (let round = 1; round <= 3; round++) {
    for (const [name, x, z] of stops) {
      await test.step('Kolo ' + round + ' · ' + name, async () => {
        await page.evaluate(
          ([x, z]) => {
            const g = window.__game;
            g.player.place(x, z, g.world.groundY(x, z));
            g.focus.x = x;
            g.focus.z = z;
          },
          [x, z],
        );
        await page.waitForFunction(
          ([x, z]) => {
            const g = window.__game,
              y = g.world.groundY(x, z);
            g.chunks.update(x, z, 430, 100, y);
            g.colliders.update(x, z);
            const count = g.colliders.tiles.size;
            g.colliders.update(x, z);
            g.lampBodies.step(g.clock.now, 100);
            const { chunks } = g;
            return (
              count === g.colliders.tiles.size &&
              !chunks.pending &&
              !chunks.heritage.fetching &&
              !g.world.structures?.loading &&
              !chunks.orthophoto?.requests &&
              [...chunks.chunks.values()].every((ch) => !ch.cityData)
            );
          },
          [x, z],
          { polling: 25 },
        );
        await page.evaluate(
          ([x, z]) => {
            const g = window.__game,
              y = g.world.heightAt(x, z);
            window.__view(x - 60, y + 60, z + 60, x, y + 10, z);
          },
          [x, z],
        );
      });
    }
    samples.push(
      await page.evaluate(() => {
        const { renderer, world, chunks, physics } = window.__game;
        let obstacles = 0;
        for (const cell of world.obstacles.values()) obstacles += cell.length / 3;
        return {
          geometry: renderer.info.memory.geometries,
          textures: renderer.info.memory.textures,
          bodies: physics.system.GetNumBodies(),
          tiles: chunks.chunks.size,
          obstacles,
          parts: world.breakables.visuals.size,
        };
      }),
    );
  }
  await info.attach('paměť po návratech', { body: JSON.stringify(samples, null, 2), contentType: 'application/json' });
  for (const [name, baseline] of Object.entries(samples[0])) {
    expect(Number.isFinite(baseline), name).toBe(true);
    expect(baseline, name).toBeGreaterThan(0);
    for (const [i, round] of samples.slice(1).entries())
      expect(
        Math.abs(round[name] - baseline),
        name + ' po kole ' + (i + 2) + ' · ' + JSON.stringify(samples),
      ).toBeLessThanOrEqual(baseline * 0.02);
  }
});
