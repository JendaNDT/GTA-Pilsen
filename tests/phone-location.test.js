import test from 'node:test';
import assert from 'node:assert/strict';
import { phoneDirection, arrowOnEdge, phoneFootSpot } from '../src/game/phone-location.js';
import { MapView } from '../src/game/map-view.js';

const bounds = { minX: -200, maxX: 200, minZ: -100, maxZ: 100 };

test('šipka na Brno míří z Plzně doprava a trochu dolů i po změně měřítka', () => {
  const d = phoneDirection({ lat: 49.748, lon: 13.378 }, 49.195, 16.607);
  assert.ok(d.x > 0.9 && d.z > 0 && d.z < 0.4);
  const view = new MapView(bounds, 800, 400, 0, 0);
  view.overview();
  const wide = arrowOnEdge(view, d);
  assert.equal(wide.x, view.screen(bounds.maxX, 0)[0] - 15);
  assert.ok(wide.y > 200 && wide.y < 380);
  view.zoom(10);
  assert.equal(arrowOnEdge(view, d).x, 785);
  for (const [direction, coordinate, expected] of [
    [{ x: 0, z: -1 }, 'y', 15],
    [{ x: 0, z: 1 }, 'y', 385],
    [{ x: -1, z: 0 }, 'x', 15],
  ])
    assert.equal(arrowOnEdge(view, direction)[coordinate], expected);
});

test('poloha v překážce nebo na vozovce hledá volný bod uvnitř hranice', () => {
  const world = { groundY: () => 0, heightAt: () => 0, onCarriageway: (x) => x > 197 };
  const game = { world, _platformClear: ({ z }) => z >= 1 };
  const point = phoneFootSpot(game, { x: 200, z: 0 }, bounds);
  assert.ok(point.x <= 197 && point.z >= 1 && Math.hypot(point.x - 200, point.z) < 10);
  assert.deepEqual(phoneFootSpot(game, { x: 0, z: 4 }, bounds), { x: 0, z: 4 });
  game._platformClear = () => false;
  assert.equal(phoneFootSpot(game, { x: 0, z: 4 }, bounds), null);
});
