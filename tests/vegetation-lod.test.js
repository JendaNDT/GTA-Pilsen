import test from 'node:test';
import assert from 'node:assert/strict';
import { NEAR_TREE, nearTree, TREE_LOD_HEIGHT } from '../src/world/vegetation.js';

test('plný model stromu podle prostorové vzdálenosti od kamery (E114)', () => {
  assert.equal(NEAR_TREE, 150);
  assert.equal(TREE_LOD_HEIGHT, true, 'bez ?lodStromu=0 platí výška kamery');
  // Ze země (kamera 2 m nad stromem) beze změny proti vodorovné vzdálenosti.
  assert.ok(nearTree(149, 0, 2));
  assert.ok(!nearTree(151, 0, 2));
  // Z vrtulníku ve 120 m nad stromem jen vodorovně do 90 m.
  assert.ok(nearTree(89, 0, 120));
  assert.ok(!nearTree(91, 0, 120));
  // Ze 300 m žádný plný model ani přímo pod kamerou.
  assert.ok(!nearTree(0, 0, 300));
  // Kamera pod stromem (strom na kopci) se počítá jako ve stejné výšce.
  assert.ok(nearTree(140, 0, -80));
});

test('bez výšky kamery nebo s ?lodStromu=0 platí vodorovná vzdálenost (E114)', () => {
  assert.ok(nearTree(149, 0));
  assert.ok(nearTree(10, 0, 300, false), 'výška se nezapočítá');
  assert.ok(!nearTree(151, 0, 0, false));
});
