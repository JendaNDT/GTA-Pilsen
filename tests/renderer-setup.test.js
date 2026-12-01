import assert from 'node:assert/strict';
import test from 'node:test';
import { WEBGPU_REQUIRED, hasWebGPU, ignoreDroppedErrorScope } from '../src/game/renderer-setup.js';

test('hra pozná prohlížeč bez WebGPU a nepřejde na WebGL 2', () => {
  assert.equal(hasWebGPU(undefined), false);
  assert.equal(hasWebGPU({}), false);
  assert.equal(hasWebGPU({ gpu: undefined }), false);
  assert.equal(hasWebGPU({ gpu: {} }), false);
  assert.equal(hasWebGPU({ gpu: { requestAdapter: async () => null } }), true);
  assert.match(WEBGPU_REQUIRED, /WebGPU/);
  assert.doesNotMatch(WEBGPU_REQUIRED, /WebGL/);
});

test('popErrorScope při zahození instance vrátí null, ale ostatní chyby propustí', async () => {
  const outcomes = [
    () => Promise.resolve(null),
    () => Promise.resolve({ message: 'chyba shaderu' }),
    () => Promise.reject(new DOMException('Instance dropped in popErrorScope', 'OperationError')),
    () => Promise.reject(new Error('jiná chyba')),
  ];
  const device = { popErrorScope: () => outcomes.shift()() };
  ignoreDroppedErrorScope(device);
  assert.equal(await device.popErrorScope(), null);
  assert.deepEqual(await device.popErrorScope(), { message: 'chyba shaderu' });
  assert.equal(await device.popErrorScope(), null);
  await assert.rejects(() => device.popErrorScope(), /jiná chyba/);
});
