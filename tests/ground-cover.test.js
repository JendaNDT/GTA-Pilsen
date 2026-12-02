import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  coverAt,
  grassGreenness,
  greenCoverEnabled,
  stampGreenCover,
  vegetationIndex,
  vegetationMask,
} from '../src/world/ground-cover.js';
import { grassGreenness as grassFromGrass } from '../src/world/grass.js';

// Výřezy 5 × 5 bodů (10 × 10 m) z Ortofota ČR (ČÚZK, CC BY 4.0), RGBA: zahrada, dlážděný dvůr
// a červená střecha u Rokycan (z mozaiky před vyrovnáním listů), stín budovy na zpevněné ploše
// v průmyslovém areálu na západě Plzně (z bloku 6_11 hry).
const sample = (name) => readFileSync(new URL(`./golden/zelen-${name}.rgba`, import.meta.url));
const mean = (mask) => mask.reduce((sum, value) => sum + value, 0) / mask.length;

test('zelenost trávy zůstává sdílená a index zeleně odliší trávník od střechy i stínu', () => {
  assert.equal(grassFromGrass, grassGreenness);
  assert.ok(grassGreenness(48, 130, 45) > grassGreenness(142, 110, 87));
  // Tlumené barvy ortofota: trávník, šedá střecha, stín budovy.
  assert.ok(vegetationIndex(110, 125, 95) > 0.1);
  assert.ok(vegetationIndex(120, 125, 128) < 0.02);
  assert.ok(vegetationIndex(48, 49, 50) < 0.02);
});

test('zahrada je zelená, dvůr, střecha a stín ne', () => {
  const garden = vegetationMask(sample('zahrada'), 5, 5);
  assert.ok(mean(garden) > 150, `zahrada ${mean(garden)}`);
  for (const name of ['dvur', 'strecha', 'stin']) {
    const mask = vegetationMask(sample(name), 5, 5);
    assert.ok(mean(mask) < 20, `${name} ${mean(mask)}`);
  }
});

test('osamocený zelený bod zmizí, souvislý trávník zůstane a okraj je měkký', () => {
  const size = 12;
  const rgba = new Uint8Array(size * size * 4);
  const paint = (x, y, [r, g, b]) => rgba.set([r, g, b, 255], 4 * (y * size + x));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) paint(x, y, [150, 145, 130]); // dlažba
  paint(2, 2, [70, 120, 60]); // osamocený zelený bod
  for (let y = 4; y < size; y++) for (let x = 6; x < size; x++) paint(x, y, [70, 120, 60]); // trávník
  const mask = vegetationMask(rgba, size, size);
  assert.equal(mask[2 * size + 2], 0, 'osamocený bod');
  assert.equal(mask[9 * size + 9], 255, 'uvnitř trávníku');
  const edge = mask[8 * size + 6];
  assert.ok(edge > 0 && edge < 255, `okraj ${edge}`);
});

test('místa bez snímku (neutrální šedá) zeleň nemají a výpočet je opakovatelný', () => {
  const gray = new Uint8Array(16 * 4).fill(128);
  assert.ok(vegetationMask(gray, 4, 4).every((value) => value === 0));
  const garden = sample('zahrada');
  assert.deepEqual(vegetationMask(garden, 5, 5), vegetationMask(garden, 5, 5));
});

test('hodnota masky v bodě dlaždice a doplnění trávy jen do povolených míst', () => {
  // Blok 4 × 4 body, dlaždice zabírá pravou dolní čtvrtinu (2 × 2 body po 2 m).
  const block = Uint8Array.from([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 200, 10, 0, 0, 30, 255]);
  const tile = { left: 2, top: 2, pixels: 2 };
  assert.equal(coverAt(block, 4, tile, 1, 1), 200);
  assert.equal(coverAt(block, 4, tile, 3, 3), 255);
  assert.equal(coverAt(block, 4, tile, 9, -1), 10, 'mimo dlaždici se bere krajní bod');
  const mask = Uint8Array.from([0, 0, 6, 0]),
    eligible = Uint8Array.from([1, 0, 1, 1]);
  const count = stampGreenCover(mask, eligible, 2, (i, j) => (j ? 255 : 200));
  assert.deepEqual([...mask], [1, 0, 6, 1], 'park (6) a nepovolené místo zůstanou');
  assert.equal(count, 2);
});

test('zeleň potřebuje ortofoto a vypne ji ?zelen=0 i ?obraz=puvodni', () => {
  assert.equal(greenCoverEnabled({}), true);
  assert.equal(greenCoverEnabled(null), false);
  assert.equal(greenCoverEnabled({}, '0'), false);
  assert.equal(greenCoverEnabled({}, null, true), false);
});
