import test from 'node:test';
import assert from 'node:assert/strict';
import { worldFixture } from './helpers/world-fixture.js';
import { boryGeometry, createBorySite } from '../src/world/bory.js';

test('Bory rozliší historickou hvězdu, nástupní průčelí a kupoli ve skutečných mapových datech', async () => {
  const w = await worldFixture(),
    site = w.bory;
  assert.equal(createBorySite({ buildingAt: () => -1 }), null);
  assert.equal(site.wings.size, 7);
  assert.deepEqual(
    site.historic,
    new Set([site.gate, site.left, site.right, site.hall, site.chapel, site.drum, ...site.wings]),
  );
  assert.equal(site.tile, w.chunkIndex(site.cx, site.cz));
  const low = boryGeometry(w, site, false),
    high = boryGeometry(w, site, true);
  for (const geo of [low, high]) {
    assert.ok(geo.attributes.position.array.every(Number.isFinite));
    assert.ok(geo.attributes.uv.array.every((n) => n >= 0 && n <= 1));
    assert.ok(geo.boundingSphere.radius > 80 && geo.boundingSphere.radius < 210);
  }
  assert.ok(high.attributes.position.count > low.attributes.position.count);
  assert.ok(high.attributes.position.count / 3 < 4500);
  assert.ok(site.roofs.heightAt(site.cx, site.cz) > w.bWall[site.drum] + 5);
  assert.equal(site.roofs.heightAt(0, 0), -Infinity);
  assert.ok(
    [...site.collision.values()]
      .flat()
      .every(([a, b, c]) => (b[2] - a[2]) * (c[0] - a[0]) > (b[0] - a[0]) * (c[2] - a[2])),
  );
  low.dispose();
  high.dispose();
});
