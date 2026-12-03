import test from 'node:test';
import assert from 'node:assert/strict';
import { Frustum, Matrix4, PerspectiveCamera, WebGPUCoordinateSystem } from 'three/webgpu';
import { overheadBlocked, overheadFraming, visibleFromOverhead, zoomCamera } from '../src/game/camera-view.js';
import { parseSave } from '../src/game/save-data.js';

test('uložené pohledy se kontrolují nezávisle pro chůzi a auto', () => {
  for (const v of [1, 2]) {
    const saved = parseSave(JSON.stringify({ v, cameraViews: { foot: 'overhead', car: 1 } }));
    assert.deepEqual(saved.cameraViews, { foot: 'overhead', car: 'behind' });
    assert.deepEqual(parseSave(JSON.stringify({ v, cameraViews: null })).cameraViews, {
      foot: 'behind',
      car: 'behind',
    });
    assert.equal(parseSave(JSON.stringify({ v })).cameraViews, undefined);
  }
});

test('odstup za hráčem pokrývá dřívější vzdálený pohled a shora má vlastní meze', () => {
  assert.equal(zoomCamera(1, Math.log(2), false), 2);
  assert.equal(zoomCamera(1, Math.log(0.5), false), 0.55);
  assert.equal(zoomCamera(3.2, Math.log(2), false), 6.08);
  assert.equal(zoomCamera(3.2, Math.log(2), false, true), 3.2);
  assert.equal(zoomCamera(1, Math.log(2), true), 1.65);
  assert.equal(zoomCamera(1, Math.log(0.5), true), 0.72);
});

test('rychlé auto má větší výhled a při couvání se posune střed obrazu dozadu', () => {
  assert.ok(overheadFraming(24, 1, true).distance > overheadFraming(0, 1, true).distance);
  assert.ok(overheadFraming(24, 1, true).lead > 5);
  assert.ok(overheadFraming(-10, 1, true).lead < -2);
  assert.equal(overheadFraming(0, 1, false).lead, 0);
});

test('mostovka zakrývá hráče pod sebou, pohled z mostovky zůstane volný', () => {
  const world = {
    deckAt: (x, z) => (Math.abs(x) < 3 && Math.abs(z) < 3 ? 6 : -1e9),
    roofAt: () => -1e9,
  };
  assert.equal(overheadBlocked(world, { x: 0, z: 0 }, 1.1, 2, 20, -3), true);
  assert.equal(overheadBlocked(world, { x: 0, z: 0 }, 7.1, 2, 26, -3), false);
  assert.equal(overheadBlocked(world, { x: 10, z: 0 }, 1.1, 12, 20, -3), false);
  assert.equal(overheadBlocked({ ...world, roofAt: () => 10 }, { x: 10, z: 0 }, 1.1, 12, 20, -3), true);
});

test('kontrola provozu respektuje natočení, výšku i okraj skutečného záběru', () => {
  const camera = new PerspectiveCamera(60, 2, 0.4, 200);
  camera.coordinateSystem = WebGPUCoordinateSystem;
  camera.updateProjectionMatrix();
  camera.position.set(0, 20, 6);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const clip = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const cam = { frustum: new Frustum().setFromProjectionMatrix(clip, camera.coordinateSystem) };
  assert.equal(visibleFromOverhead(cam, 0, 1, 0, 1), true);
  assert.equal(visibleFromOverhead(cam, 25, 1, 0, 2), true);
  assert.equal(visibleFromOverhead(cam, 35, 1, 0, 2), false);
  assert.equal(visibleFromOverhead(cam, 0, 40, 0, 1), false);
  assert.equal(visibleFromOverhead({}, 0, 1, 0, 1), false);
});
