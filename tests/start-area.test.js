import { readFile } from 'node:fs/promises';
import { parsePack } from '../src/data.js';
import { LC } from '../src/config.js';
import { insidePolygon } from '../src/world/corners.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { inStartArea, onSquarePaving, SQUARE_PAVING } from '../src/world/start-area.js';

test('kilometr zasahuje až po skutečný okraj dlaždice ve všech směrech', () => {
  for (const sign of [-1, 1]) {
    assert.ok(inStartArea(-37, 80, -37 + sign * 1128, 80, 256));
    assert.ok(inStartArea(-37, 80, -37, 80 + sign * 1128, 256));
    assert.equal(inStartArea(-37, 80, -37 + sign * 1129, 80, 256), false);
  }
  assert.ok(inStartArea(0, 0, 928, 728, 256));
  assert.equal(inStartArea(0, 0, 929, 728, 256), false);
});

test('jízdní dlažba pokrývá střed náměstí a zachovává původní hranice přilnavosti', async () => {
  const bytes = await readFile(new URL('../public/data/land.bin', import.meta.url));
  const land = parsePack(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const { west, east, north, south } = SQUARE_PAVING;
  const axes = [
    [west + 1, 0],
    [east - 1, 0],
    [0, north + 1],
    [0, south - 1],
  ];
  let matches = 0;
  for (let i = 0; i < land.cls.length; i++) {
    if (land.cls[i] !== LC.PLAZA) continue;
    const ring = land.pRing[i],
      start = land.ringStart[ring],
      end = land.ringStart[ring + 1];
    const polygon = Array.from({ length: end - start }, (_, j) => [land.vx[start + j] / 10, land.vz[start + j] / 10]);
    if (insidePolygon(polygon, 0, 0) && axes.every(([x, z]) => insidePolygon(polygon, x, z))) matches++;
  }
  assert.equal(matches, 1, 'hlavní plocha náměstí v distribuovaných datech');
  assert.ok(axes.every(([x, z]) => onSquarePaving(x, z)));
  for (const [x, z] of [
    [-66, 0],
    [75, 0],
    [0, -60],
    [0, 68],
  ])
    assert.equal(onSquarePaving(x, z), false);
});
