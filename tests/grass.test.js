import test from 'node:test';
import assert from 'node:assert/strict';
import { grassPatch, grassGreenness } from '../src/world/grass.js';
import { LC } from '../src/config.js';

test('trsy se při návratu nemění a vynechají okraj louky, cestu, vodu i dům', () => {
  const w = {
    l: { cls: [LC.MEADOW] },
    chunkIndex: () => 0,
    landContains: (i, x, z) => x < 15,
    buildingAt: (x, z) => (z > 13 ? 1 : -1),
    isWater: (x, z) => x < 3,
    heightAt: () => 5,
    onCarriageway: (x, z, y, pad, maxClass) => {
      assert.equal(maxClass, 99);
      return z < 3;
    },
  };
  const manager = { world: w, landIndex: { polys: [[0]] } };
  const sample = () => grassPatch(manager, 0, 0, () => null);
  const rows = sample();
  assert.deepEqual(rows, sample());
  assert.ok(rows.length > 40);
  for (let k = 0; k < rows.length; k += 4) {
    assert.ok(rows[k] >= 3 && rows[k] < 15 && rows[k + 2] >= 3 && rows[k + 2] <= 13);
    assert.equal(rows[k + 1], 5);
  }
  assert.ok(grassGreenness(48, 130, 45) > grassGreenness(142, 110, 87));
});

test('trs nestojí do 0,3 m od okraje pěšiny a šířka z mapy má přednost (E109)', async () => {
  const { worldFixture } = await import('./helpers/world-fixture.js');
  const { pathWidths, TRODDEN_EDGE } = await import('../src/world/path-field.js');
  const world = await worldFixture();
  const widths = pathWidths(world);
  assert.equal(TRODDEN_EDGE, 0.3);
  // Pěšina 13277 má ve hře šířku 1 m, podle mapy 0,3 m.
  const road = 13277,
    p = world.rOff[road];
  assert.equal(widths[road], Math.fround(world.roadTaggedWidth(road)));
  const ax = world.rpx[p],
    az = world.rpz[p],
    dx = world.rpx[p + 1] - ax,
    dz = world.rpz[p + 1] - az,
    length = Math.hypot(dx, dz);
  const at = (offset) => {
    const x = ax + dx / 2 + (-dz / length) * offset,
      z = az + dz / 2 + (dx / length) * offset;
    return world.onCarriageway(x, z, world.heightAt(x, z), TRODDEN_EDGE, 99, undefined, widths);
  };
  assert.ok(at(0.4), '0,25 m od okraje podle mapy trs nestojí');
  assert.ok(!at(0.6), '0,45 m od okraje už ano');
  const x = ax + dx / 2 + (-dz / length) * 0.6,
    z = az + dz / 2 + (dx / length) * 0.6;
  assert.ok(world.onCarriageway(x, z, world.heightAt(x, z), TRODDEN_EDGE, 99), 'bez E109 platí šířka hry');
});

test('trsy předají šířky pěšin z mapy a odstup sešlapaného okraje', () => {
  const widths = Object.assign(new Float32Array(1), { maxHalf: 1 });
  const calls = [];
  const w = {
    l: { cls: [LC.MEADOW] },
    chunkIndex: () => 0,
    landContains: () => true,
    buildingAt: () => -1,
    isWater: () => false,
    heightAt: () => 5,
    onCarriageway: (...args) => calls.push(args) && false,
  };
  grassPatch({ world: w, landIndex: { polys: [[0]] }, pathWidths: widths }, 0, 0, () => null);
  assert.ok(calls.length > 0);
  for (const args of calls) {
    assert.equal(args[3], 0.3);
    assert.equal(args[6], widths);
  }
});
