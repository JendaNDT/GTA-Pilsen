import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MapExploration,
  decodeBits,
  encodeBits,
  formatExploredPercent,
  nearestUnfoundLandmark,
  pickSurpriseTarget,
  readExplored,
} from '../src/game/map-exploration.js';

const testWorld = {
  minX: -1024,
  minZ: -1024,
  cols: 10,
  rows: 8,
  playMinX: -768,
  playMaxX: 1024,
  playMinZ: -768,
  playMaxZ: 768,
};

test('bitová mřížka označuje okruh, počítá procenta a šetrně se ukládá v base64', () => {
  const exp = new MapExploration(testWorld, 256);
  assert.equal(exp.stats().visited, 0);
  assert.equal(exp.markCircle(0, 0, 260), true);
  assert.equal(exp.isPointExplored(0, 0), true);
  assert.ok(exp.stats().visited >= 4);
  const rev = exp.revision;
  // Opakovaný záznam ve stejném okruhu nezmění revizi.
  assert.equal(exp.markCircle(0, 0, 260), false);
  assert.equal(exp.revision, rev);

  const snap = exp.snapshot();
  assert.ok(readExplored(snap));
  assert.ok(snap.bits.length < 30);

  const restored = new MapExploration(testWorld, 256);
  restored.load(snap);
  assert.equal(restored.stats().visited, exp.stats().visited);
  assert.equal(restored.isPointExplored(0, 0), true);
  assert.equal(restored.isPointExplored(900, 600), false);
});

test('starší nebo poškozené uložení se bezpečně převede z polohy hráče a nalezených památek', () => {
  assert.equal(readExplored(null), null);
  assert.equal(readExplored({ cols: 10, rows: 8, bits: '!!!' }), null);
  assert.equal(decodeBits('AAAA', 2), null);
  assert.deepEqual(decodeBits(encodeBits(new Uint8Array([1, 2, 3])), 3), new Uint8Array([1, 2, 3]));

  const exp = new MapExploration(testWorld, 256);
  exp.load(null, {
    focus: { x: 0, z: 0 },
    landmarks: [
      { x: 600, z: 400, name: 'Nalezená', found: true },
      { x: -600, z: -600, name: 'Nenalezená', found: false },
    ],
  });
  assert.equal(exp.isPointExplored(0, 0), true);
  assert.equal(exp.isPointExplored(600, 400), true);
  assert.equal(exp.isPointExplored(-600, -600), false);
});

test('postup po obcích a formátování procenta', () => {
  const exp = new MapExploration(testWorld, 256);
  exp.markCircle(0, 0, 260);
  const places = [
    [10, 10, 'Plzeň', 'city'],
    [700, 500, 'Rokycany', 'town'],
    [10, 10, 'Ignorovaná', 'hamlet'],
  ];
  assert.deepEqual(exp.placeProgress(places), { visited: 1, total: 2 });
  assert.equal(formatExploredPercent(0, 100), '0 %');
  assert.equal(formatExploredPercent(1, 200), '0,5 %');
  assert.equal(formatExploredPercent(25, 100), '25 %');
});

test('nejbližší neobjevená památka a Překvap mě neopakují poslední cíl a přejdou na obce', () => {
  const landmarks = [
    { x: 100, z: 0, name: 'A', found: true },
    { x: 500, z: 0, name: 'B', found: false },
    { x: 200, z: 0, name: 'C', found: false },
  ];
  assert.equal(nearestUnfoundLandmark(landmarks, { x: 0, z: 0 })?.name, 'C');
  assert.equal(
    nearestUnfoundLandmark(
      landmarks.map((l) => ({ ...l, found: true })),
      { x: 0, z: 0 },
    ),
    null,
  );

  // Když vybereme B, další volání s random=0 nesmí znovu vrátit B.
  const first = pickSurpriseTarget({ landmarks, random: () => 0 });
  assert.equal(first.name, 'B');
  const second = pickSurpriseTarget({ landmarks, lastName: first.name, random: () => 0 });
  assert.equal(second.name, 'C');

  // Když jsou všechny památky objevené, přejde Překvap mě na nenavštívenou obec.
  const exp = new MapExploration(testWorld, 256);
  exp.markCircle(0, 0, 260);
  const allFound = landmarks.map((l) => ({ ...l, found: true }));
  const places = [
    [0, 0, 'Plzeň', 'city'],
    [700, 500, 'Rokycany', 'town'],
  ];
  const townPick = pickSurpriseTarget({ landmarks: allFound, places, exploration: exp, random: () => 0.4 });
  assert.equal(townPick.name, 'Rokycany');
});
