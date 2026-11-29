import * as THREE from 'three/webgpu';
import { DEBUG, IS_MOBILE, PARAMS, QUALITY } from '../config.js';
import { profilePixelRatio } from '../world/image-quality.js';

export async function setupRenderer(canvas, hasFailed) {
  const renderer = new THREE.WebGPURenderer({
    canvas,
    antialias: !IS_MOBILE,
    powerPreference: 'high-performance',
    forceWebGL: PARAMS.get('renderer') === 'webgl',
    trackTimestamp: DEBUG || PARAMS.get('adapt') !== '0',
  });
  try {
    await renderer.init();
  } catch (e) {
    throw new Error('Vykreslování hry vyžaduje prohlížeč s podporou WebGPU nebo WebGL 2.', { cause: e });
  }
  if (hasFailed()) return;
  const rendering = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
  renderer.info.autoReset = false;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, profilePixelRatio(QUALITY.pixelRatio, IS_MOBILE)));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = QUALITY.shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  return { renderer, rendering };
}
