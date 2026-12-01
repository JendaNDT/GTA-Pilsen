import assert from 'node:assert/strict';
import test from 'node:test';
import { WEBGPU_REQUIRED, hasWebGPU } from '../src/game/renderer-setup.js';

test('hra pozná prohlížeč bez WebGPU a nepřejde na WebGL 2', () => {
  assert.equal(hasWebGPU(undefined), false);
  assert.equal(hasWebGPU({}), false);
  assert.equal(hasWebGPU({ gpu: undefined }), false);
  assert.equal(hasWebGPU({ gpu: {} }), false);
  assert.equal(hasWebGPU({ gpu: { requestAdapter: async () => null } }), true);
  assert.match(WEBGPU_REQUIRED, /WebGPU/);
  assert.doesNotMatch(WEBGPU_REQUIRED, /WebGL/);
});
