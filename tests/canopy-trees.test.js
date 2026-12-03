import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canopyEnabled,
  canopyIndex,
  canopyLeaf,
  MODEL_HEIGHT,
  treeScale,
  validCanopy,
} from '../src/world/canopy-trees.js';
import { PROFILES } from '../src/game/graphics-quality.js';

// Mřížka 2 × 1 dlaždic po 256 m od počátku (0, 0), stromy [x, z, výška, poloměr].
const pack = (rows, osm = [0, 60]) => {
  const cell = ([x]) => (x < 256 ? 0 : 1);
  const inside = rows.filter(([x, z]) => x >= 0 && x < 512 && z >= 0 && z < 256).sort((a, b) => cell(a) - cell(b));
  const start = Uint32Array.from([0, inside.filter((r) => cell(r) === 0).length, inside.length]);
  return {
    header: { count: inside.length, levelMeters: 0.2, origin: [0, 0], tile: 256, cols: 2, rows: 1, localSteps: 256 },
    start,
    lx: Uint16Array.from(inside.map((r) => Math.floor((r[0] - cell(r) * 256) * 256))),
    lz: Uint16Array.from(inside.map((r) => Math.floor(r[1] * 256))),
    height: Uint8Array.from(inside.map((r) => Math.round(r[2] / 0.2))),
    crown: Uint8Array.from(inside.map((r) => Math.round(r[3] * 10))),
    osmHeight: Uint8Array.from(osm),
  };
};

test('vrstva stromů se ověří a rozdělí do dlaždic (E113)', () => {
  const layer = pack([
    [10.25, 10, 12, 4],
    [300, 20.5, 5, 2],
    [200, 30, 9, 3],
  ]);
  assert.ok(validCanopy(layer, 2));
  assert.ok(!validCanopy(layer, 3), 'jiný počet stromů v OSM');
  assert.ok(!validCanopy({ ...layer, height: new Uint16Array(3) }));
  assert.ok(!validCanopy({ ...layer, start: Uint32Array.from([0, 3, 2]) }), 'začátky dlaždic klesají');
  assert.ok(!validCanopy({ header: { count: -1 } }));
  // Hra má dlaždice od x = −256; strom v nulté dlaždici souboru leží v její druhé dlaždici.
  const chunk = (x) => (x > 280 ? -1 : Math.floor((x + 256) / 256));
  const index = canopyIndex(layer, chunk, 4);
  assert.deepEqual(index.chunks[1], [0, 1]);
  assert.equal(index.kept, 2, 'strom mimo svět hry se vynechá');
  assert.ok(Math.abs(index.x[0] - 10.25) < 0.004 && Math.abs(index.z[2] - 20.5) < 0.004);
  assert.ok(Math.abs(index.height[0] - 12) < 1e-5);
  assert.ok(Math.abs(index.crown[2] - 2) < 1e-6);
  assert.deepEqual([...index.osmHeight], [0, 12]);
  assert.equal(canopyIndex(layer, chunk, 4, 10).kept, 1, 'nejnižší výška');
});

test('velikost stromu podle výšky a koruny, jehličnan podle tvaru (E113)', () => {
  // Strom vysoký jako model a s korunou modelu má měřítko 1.
  const same = treeScale(0, MODEL_HEIGHT[0], 2.6);
  assert.ok(Math.abs(same.size - 1) < 1e-9 && Math.abs(same.sy - 1) < 1e-9);
  const tall = treeScale(0, 22, 6);
  assert.ok(Math.abs(tall.sy * MODEL_HEIGHT[0] - 22) < 1e-9, 'výška odpovídá měření');
  assert.ok(tall.size > 2);
  // Bez koruny se šířka řídí výškou; poměr tvaru zůstává v mezích.
  assert.equal(treeScale(0, 15).size, treeScale(0, 15).sy);
  const thin = treeScale(0, 20, 1);
  assert.ok(thin.sy / thin.size <= 2.2 + 1e-9);
  assert.ok(treeScale(0, 100).sy <= 4 && treeScale(0, 0.5).sy >= 0.3);
  assert.equal(canopyLeaf(20, 4), 2, 'úzká vysoká koruna');
  assert.equal(canopyLeaf(14, 4), 1, 'široká koruna');
  assert.equal(canopyLeaf(8, 1), 1, 'nízký strom listnatý');
});

test('předvolby omezují stromy podle výšky a přepínač vrací původní stromy (E113)', () => {
  assert.deepEqual(
    ['ultra', 'high', 'medium', 'low'].map((name) => PROFILES[name].canopyMinHeight),
    [0, 0, 4, 8],
  );
  assert.equal(PROFILES.low.canopyPerChunk, 0, 'nízká předvolba beze změny');
  assert.ok(PROFILES.medium.canopyPerChunk < PROFILES.high.canopyPerChunk);
  assert.equal(canopyEnabled(), true);
  assert.equal(canopyEnabled('puvodni'), false);
  assert.equal(canopyEnabled(null, true), false);
});

test('distribuovaná vrstva sedí na data hry a pokrývá Lochotín (E113)', async () => {
  const { worldFixture } = await import('./helpers/world-fixture.js');
  const world = await worldFixture();
  assert.ok(world.canopy, 'vrstva prošla kontrolou otisku');
  assert.ok(world.canopy.kept > 300_000, `stromů ${world.canopy.kept}`);
  assert.equal(world.canopy.osmHeight.length, world.trees.header.count);
  // Sídliště Lochotín: dlaždice kolem bodu (−910, −2425) má desítky stromů do 40 m výšky.
  const list = world.canopy.chunks[world.chunkIndex(-910, -2425)];
  assert.ok(list.length > 40, `stromů v dlaždici ${list.length}`);
  for (const i of list) {
    assert.ok(world.canopy.height[i] >= 2.4 && world.canopy.height[i] <= 51);
    assert.ok(world.buildingAt(world.canopy.x[i], world.canopy.z[i]) < 0, 'strom nestojí v budově');
  }
});
