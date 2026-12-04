import assert from 'node:assert/strict';
import test from 'node:test';
import { computeRoutePreview, estimateTravelSeconds, polylineLength } from '../src/game/map-route-preview.js';

function fakeRoadWorld() {
  return {
    rpx: [0, 100, 100, 300],
    rpz: [0, 0, 100, 100],
    eA: [0, 1, 2],
    eB: [1, 2, 3],
    nearestNode(x, z) {
      if (x > 900) return -1;
      if (Math.hypot(x, z) < 50) return 0;
      if (Math.hypot(x - 300, z - 100) < 60) return 3;
      return 1;
    },
    findPath(start, end) {
      if (start === 0 && end === 3) return [0, 1, 2];
      return null;
    },
  };
}

test('výpočet délky lomené čáry a odhadu času pro jednotlivé druhy dopravy', () => {
  assert.equal(polylineLength([0, 0, 30, 40, 30, 140]), 150);
  assert.equal(polylineLength([0, 0]), 0);
  assert.ok(estimateTravelSeconds(1000, 'foot') > estimateTravelSeconds(1000, 'bike'));
  assert.ok(estimateTravelSeconds(1000, 'bike') > estimateTravelSeconds(1000, 'car'));
  assert.ok(estimateTravelSeconds(1000, 'car') > estimateTravelSeconds(1000, 'heli'));
});

test('náhled trasy spočítá trasu po silnici, vrtulník letí přímo a nepřístupný bod vrátí found: false', () => {
  const world = fakeRoadWorld();
  const road = computeRoutePreview(world, { x: 0, z: 0 }, { x: 300, z: 100 }, 'car');
  assert.equal(road.found, true);
  assert.equal(road.distance, 400);
  assert.ok(road.points.length >= 8);
  assert.ok(road.seconds > 25 && road.seconds < 40);

  const heli = computeRoutePreview(world, { x: 0, z: 0 }, { x: 300, z: 400 }, 'heli');
  assert.equal(heli.found, true);
  assert.deepEqual(heli.points, [0, 0, 300, 400]);
  assert.equal(heli.distance, 500);

  const unreachable = computeRoutePreview(world, { x: 0, z: 0 }, { x: 1200, z: 0 }, 'car');
  assert.equal(unreachable.found, false);
  assert.equal(unreachable.points, null);
  assert.equal(unreachable.airDistance, 1200);
});

test('krátká vzdálenost a pěší příchod k cíli dávají plynulou lomenou čáru', () => {
  const world = fakeRoadWorld();
  const short = computeRoutePreview(world, { x: 0, z: 0 }, { x: 20, z: 0 }, 'foot');
  assert.equal(short.found, true);
  assert.equal(short.distance, 20);

  const withWalk = computeRoutePreview(world, { x: 0, z: 0 }, { x: 320, z: 120, walk: [300, 100, 320, 120] }, 'foot');
  assert.equal(withWalk.found, true);
  assert.ok(withWalk.distance > 420);
  assert.deepEqual(withWalk.points.slice(-2), [320, 120]);
});
