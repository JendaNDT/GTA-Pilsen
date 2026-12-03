import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CAMERA_LOOK, cameraLookDelta, readCameraLook } from '../src/game/camera-look.js';
import { parseSave } from '../src/game/save-data.js';

test('výchozí citlivost zachovává původní pohyb myší i prstem', () => {
  assert.deepEqual(readCameraLook(), DEFAULT_CAMERA_LOOK);
  assert.deepEqual(cameraLookDelta(10, -5, 'mouse', DEFAULT_CAMERA_LOOK), { dx: 10, dy: -5 });
  assert.deepEqual(cameraLookDelta(10, -5, 'touch', DEFAULT_CAMERA_LOOK), { dx: 16, dy: -8 });
});

test('citlivost se řídí zařízením a obrátí se jen svislá osa', () => {
  const look = readCameraLook({ mouse: 150, touch: 50, invertY: true });
  assert.deepEqual(cameraLookDelta(10, -5, 'mouse', look), { dx: 15, dy: 7.5 });
  assert.deepEqual(cameraLookDelta(10, -5, 'touch', look), { dx: 8, dy: 4 });
});

test('uložené hry v1 i v2 zachovají platné volby a omezí neplatné hodnoty', () => {
  for (const v of [1, 2]) {
    assert.equal(parseSave(JSON.stringify({ v })).cameraLook, undefined);
    assert.deepEqual(parseSave(JSON.stringify({ v, cameraLook: null })).cameraLook, DEFAULT_CAMERA_LOOK);
    const saved = { v, cameraLook: { mouse: 5, touch: 241, invertY: 'true' } };
    assert.deepEqual(parseSave(JSON.stringify(saved)).cameraLook, { mouse: 25, touch: 200, invertY: false });
  }
  assert.deepEqual(readCameraLook({ mouse: '150', touch: 147, invertY: true }), {
    mouse: 100,
    touch: 145,
    invertY: true,
  });
});
