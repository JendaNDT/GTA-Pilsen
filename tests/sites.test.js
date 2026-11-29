import assert from 'node:assert/strict';
import test from 'node:test';
import { SiteRegistry } from '../src/world/sites.js';

test('rejstřík vybere dlaždici, aplikuje kontakty postupně a vybere nejbližší zásah', () => {
  const sites = new SiteRegistry();
  const calls = [];
  function place(id, min, tile) {
    return {
      id,
      bounds: { min: { x: min, z: 0 }, max: { x: min + 2, z: 2 } },
      tiles: [tile],
      contact(hit) {
        calls.push(id);
        hit.x++;
        return true;
      },
      ray() {
        return 0.5 / id;
      },
      surface() {
        return id;
      },
      build(ci) {
        calls.push(ci);
      },
    };
  }
  sites.register(place(1, 0, 7));
  sites.register(place(2, 2, 9));
  const hit = { x: 1, z: 0.5 };
  assert.ok(sites.contact(hit, 0.1, 0, 2));
  assert.deepEqual(calls, [1, 2]);
  assert.equal(sites.ray(0, 0, 4, 0, 1), 0.25);
  assert.equal(sites.surface(3, 1, 10), 2);
  assert.equal(sites.surface(10, 1, 10), -Infinity);
  sites.build(9, {}, {});
  assert.deepEqual(calls, [1, 2, 9]);
});

test('dlaždice uvolní vlastní prostředky míst a odpojí každou připojenou část jednou', () => {
  const registry = new SiteRegistry();
  const released = [];
  registry.register({
    id: 'zkouska',
    tiles: [8],
    bounds: { min: { x: 0, z: 0 }, max: { x: 2, z: 2 } },
    dispose(chunk) {
      released.push(chunk.ci);
    },
  });
  const chunk = { ci: 8, siteParts: ['lavice', 'zabradli'] };
  registry.dispose(chunk, {
    world: { breakables: { detach: (part) => released.push(part) } },
  });
  assert.deepEqual(released, [8, 'lavice', 'zabradli']);
  assert.deepEqual(chunk.siteParts, []);
});
