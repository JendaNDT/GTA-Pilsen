import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLUSTER_CONFIG, lightEdgeFade, nearestLights, windowSchedule } from '../src/world/night-lights.js';

test('večer svítí domácnosti, pracovní doba a zavření obchodu ve 20 hodin mají vlastní průběh', () => {
  const noon = windowSchedule(12),
    evening = windowSchedule(21);
  assert.ok(evening[0] > noon[0]);
  assert.ok(noon[1] > evening[1]);
  assert.ok(windowSchedule(19.99)[2] > 0);
  assert.equal(windowSchedule(20)[2], 0);
  assert.deepEqual(windowSchedule(0), windowSchedule(24));
});

test('výběr světel respektuje vzdálenost v prostoru, limit, pozici svítidla a stav lampy', () => {
  const list = [
    { x: 0, z: 0, intact: false },
    { x: 1, z: 1 },
    { x: 5, z: 0 },
    { x: 2, z: 0, y: 40 },
    { x: 99, z: 0 },
  ];
  assert.deepEqual(nearestLights(list, { x: 0, z: 0, y: 0 }, 2, 35), [list[1], list[2]]);

  // Převěsné lampy mají kotvu na fasádě (x, z), ale svítidlo nad silnicí (lightX, lightZ).
  const spanLamp = { x: 25, z: 0, lightX: 2, lightZ: 0 };
  const poleLamp = { x: 8, z: 0, lightX: 8, lightZ: 0 };
  assert.deepEqual(nearestLights([poleLamp, spanLamp], { x: 0, z: 0, y: 0 }, 1, 50), [spanLamp]);
});

test('útlum na okraji fondu lamp je uvnitř plný, na okraji plynule klesá na nulu', () => {
  assert.equal(lightEdgeFade(50, Infinity), 1);
  assert.equal(lightEdgeFade(0, 100), 1);
  assert.equal(lightEdgeFade(72, 100), 1);
  const mid = lightEdgeFade(86, 100);
  assert.ok(mid > 0.45 && mid < 0.55, `střed přechodu čekal ~0,5, vyšlo ${mid}`);
  assert.ok(lightEdgeFade(80, 100) > mid && mid > lightEdgeFade(92, 100));
  assert.equal(lightEdgeFade(100, 100), 0);
  assert.equal(lightEdgeFade(120, 100), 0);
});

test('mřížka ClusteredLighting má kapacitu pro husté osvětlení centra', () => {
  assert.ok(CLUSTER_CONFIG.tileSize <= 48);
  assert.ok(CLUSTER_CONFIG.zSlices >= 20);
  assert.ok(CLUSTER_CONFIG.maxLightsPerCluster >= 48);
});
