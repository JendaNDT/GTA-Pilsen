import assert from 'node:assert/strict';
import test from 'node:test';
import { worldFixture } from './helpers/world-fixture.js';
import { World } from '../src/world/world.js';

test('příprava ze souborů hry sdílí skutečný svět se šesti druhy míst', async () => {
  const [world, same] = await Promise.all([worldFixture(), worldFixture()]);
  assert.ok(world instanceof World);
  assert.equal(world, same);
  assert.equal(world.mask.length, 2048 ** 2);
  assert.ok(world.structures.tiles.size);
  assert.ok(world.fountainTiles.size);
  assert.ok(world.sady.groups.length);
  assert.ok(world.pavilion && world.plagueColumn && world.bory && world.heritage.breweryGate);
});
