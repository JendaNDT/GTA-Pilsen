import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import { CameraFades } from '../src/world/camera-fades.js';
import { trimSurfaceToCamera } from '../src/world/surface-visibility.js';

function mesh(ranges) {
  const geo = new BufferGeometry();
  geo.setAttribute('position', new Float32BufferAttribute(new Float32Array(36), 3));
  geo.setIndex(Array.from({ length: 300 }, (_, i) => i % 12));
  geo.userData.cameraOcclusion = ranges;
  return new Mesh(geo, new MeshBasicNodeMaterial());
}

test('jen zasažené stavební prvky dostanou vlastní materiál a po odjezdu se obnoví', () => {
  const fades = new CameraFades();
  const house = mesh([
    { id: 'b:0', start: 3, count: 6 },
    { id: 'b:1', start: 9, count: 9 },
  ]);
  const base = house.material;
  fades.register(house);
  const hits = new Map([['b:0', null]]);
  assert.ok(fades.canFade(hits));
  assert.equal(fades.canFade(new Map([[null, null]])), false);
  fades.update(hits, 0.1);
  assert.deepEqual(
    house.geometry.groups.map((g) => [g.start, g.count, g.materialIndex]),
    [
      [0, 3, 0],
      [3, 6, 1],
      [9, 291, 0],
    ],
  );
  assert.equal(house.material[0], base);
  assert.ok(house.material[1].alphaTestNode);
  assert.equal(base.alphaTestNode, null);
  const newBase = new MeshBasicNodeMaterial();
  fades.setBaseMaterial(house, newBase);
  assert.equal(house.material[0], newBase);
  fades.update(new Map(), 0.08);
  assert.equal(house.material.length, 2);
  fades.update(new Map(), 0.4);
  assert.equal(house.material, newBase);
  assert.equal(house.geometry.groups.length, 0);
});

test('zasažená vozovka používá původní rozsahy a po uvolnění dlaždice nezůstane aktivní', () => {
  const fades = new CameraFades();
  const road = mesh([{ id: 'r:7', start: 147, count: 12 }]);
  trimSurfaceToCamera(road);
  road.geometry.index.array.fill(0);
  road.geometry.setDrawRange(0, 0);
  fades.register(road);
  const hits = new Map([['r:7', { x: 1, y: 2, z: 3 }]]);
  const base = road.material;
  fades.update(hits, 0.2);
  assert.equal(road.geometry.drawRange.count, 300);
  assert.equal(road.geometry.index.array[148], 4);
  assert.equal(road.geometry.groups[1].start, 147);
  road.geometry.dispose();
  assert.equal(road.material, base);
  assert.equal(fades.active.size, 0);
  assert.equal(fades.canFade(hits), false);
});
