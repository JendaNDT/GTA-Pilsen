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

const pack = (rows, osm = [0, 60]) => ({
  header: { count: rows.length, levelMeters: 0.2 },
  x: Int32Array.from(rows.map((r) => Math.round(r[0] * 10))),
  z: Int32Array.from(rows.map((r) => Math.round(r[1] * 10))),
  height: Uint8Array.from(rows.map((r) => Math.round(r[2] / 0.2))),
  crown: Uint8Array.from(rows.map((r) => Math.round(r[3] * 10))),
  osmHeight: Uint8Array.from(osm),
});

test('vrstva stromů se ověří a rozdělí do dlaždic (E113)', () => {
  const layer = pack([
    [10, 10, 12, 4],
    [300, 10, 5, 2],
    [-50, 10, 9, 3],
  ]);
  assert.ok(validCanopy(layer, 2));
  assert.ok(!validCanopy(layer, 3), 'jiný počet stromů v OSM');
  assert.ok(!validCanopy({ ...layer, height: new Uint16Array(3) }));
  assert.ok(!validCanopy({ header: { count: -1 } }));
  const chunk = (x) => (x < 0 ? -1 : Math.floor(x / 256));
  const index = canopyIndex(layer, chunk, 4);
  assert.deepEqual(index.chunks[0], [0]);
  assert.deepEqual(index.chunks[1], [1]);
  assert.equal(index.kept, 2, 'strom mimo svět se vynechá');
  assert.ok(Math.abs(index.height[0] - 12) < 1e-5);
  assert.ok(Math.abs(index.crown[1] - 2) < 1e-6);
  assert.deepEqual([...index.osmHeight], [0, 12]);
  assert.equal(canopyIndex(layer, chunk, 4, 8).kept, 1, 'nejnižší výška');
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
    [0, 0, 4, 6],
  );
  assert.ok(PROFILES.low.canopyPerChunk < PROFILES.medium.canopyPerChunk);
  assert.ok(PROFILES.medium.canopyPerChunk < PROFILES.high.canopyPerChunk);
  assert.equal(canopyEnabled(), true);
  assert.equal(canopyEnabled('puvodni'), false);
  assert.equal(canopyEnabled(null, true), false);
});
