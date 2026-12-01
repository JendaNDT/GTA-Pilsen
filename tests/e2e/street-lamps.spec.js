import { test, expect } from '@playwright/test';
import { gameUrl } from './game-url.js';

for (const mapped of [true, false]) {
  test(
    'U Prodejny má volný označník ' + (mapped ? 's mapovanými sloupy' : 'i bez mapovaných sloupů'),
    async ({ page }) => {
      if (!mapped) await page.route('**/data/lamp-survey.json', (route) => route.abort());
      await page.goto(gameUrl('/?debug&quality=low&view=300&hour=22'));
      await page.waitForFunction(() => window.__ready);
      const result = await page.evaluate(() => {
        const w = __game.world,
          s = w.transitStops.signs.find((stop) => stop.code === '53220/2');
        const ci = w.chunkIndex(s.x, s.z),
          lamps = [];
        for (let row = -1; row <= 1; row++)
          for (let col = -1; col <= 1; col++) {
            lamps.push(...w.lampsInTile(ci + row * w.cols + col));
          }
        const tile = __game.chunks.chunks.get(w.chunkIndex(0, 0));
        const batch = tile?.lamps?.poles?.children?.[0];
        const armVec = batch?.geometry?.getAttribute('aArmVec');
        let westFacing = 0,
          eastFacing = 0,
          mismatches = 0;
        if (armVec && tile?.lamps?.entries) {
          for (let i = 0; i < tile.lamps.entries.length; i++) {
            const l = tile.lamps.entries[i];
            const ax = armVec.getX(i),
              az = armVec.getY(i);
            if (Math.hypot(ax - (l.lightX - l.x), az - (l.lightZ - l.z)) > 1e-3) mismatches++;
            if (ax < -0.5) westFacing++;
            if (ax > 0.5) eastFacing++;
          }
        }
        return {
          imported: w.lampSurvey.size > 0,
          plzenMappedOnly: !w.lampSurveyPlzen || lamps.every((l) => l.id.includes('osm-')),
          distance: Math.min(...lamps.map((l) => Math.hypot(l.x - s.x, l.z - s.z))),
          inRoad: lamps.some((l) => w.insideOtherCarriageway(-1, l.x, l.z, 0)),
          westFacing,
          eastFacing,
          mismatches,
        };
      });
      expect(result.imported).toBe(mapped);
      expect(result.plzenMappedOnly).toBe(true);
      expect(result.distance).toBeGreaterThanOrEqual(1.5);
      expect(result.distance).toBeLessThan(100);
      expect(result.inRoad).toBe(false);
      expect(result.mismatches).toBe(0);
      expect(result.westFacing).toBeGreaterThan(0);
      expect(result.eastFacing).toBeGreaterThan(0);
    },
  );
}

test('pod mosty zůstanou zaměřené lampy celé pod deskou', async ({ page }) => {
  await page.goto(gameUrl('/?debug&quality=low&view=300&hour=22'));
  await page.waitForFunction(() => window.__ready);
  const lamps = await page.evaluate(() => {
    const g = window.__game,
      w = g.world;
    const pole = (x, z) => {
      const tile = w.chunkIndex(x, z);
      const found = w.lampsInTile(tile).find((l) => Math.hypot(x - l.x, z - l.z) < 0.25);
      if (!found) return null;
      const { height, y, lightX, lightZ } = found;
      const level = Math.min(w.deckAt(x, z, Infinity, 0), w.deckAt(lightX, lightZ, Infinity, 0));
      g.colliders.update(x, z);
      while (g.lampBodies.pending.size) g.lampBodies.step(g.clock.now);
      const body = g.lampBodies.bodies.get(found.id);
      return {
        height,
        gap: level - 0.94 - (y + height + (0.14 * height) / 6.2),
        collisionHeight: body && 2 * (body.GetPosition().GetY() - y),
      };
    };
    // Skutečné zaměřené sloupy pod severním koncem mostu Generála Pattona a pod mostem Milénia.
    return [pole(-187.01, -455.98), pole(360.86, 688.38)];
  });
  for (const lamp of lamps) {
    expect(lamp).not.toBeNull();
    expect(lamp.height).toBeGreaterThanOrEqual(4.5);
    expect(lamp.gap).toBeGreaterThan(0.08);
    expect(lamp.collisionHeight).toBeCloseTo(lamp.height, 4);
  }
});
