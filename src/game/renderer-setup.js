import * as THREE from 'three/webgpu';
import { DEBUG, IS_MOBILE, PARAMS, QUALITY } from '../config.js';
import { profilePixelRatio } from '../world/image-quality.js';

export const WEBGPU_REQUIRED =
  'Hra vyžaduje prohlížeč s podporou WebGPU. Použij aktuální Chrome nebo Edge, ' +
  'na Androidu Chrome 121 a novější, Safari 26 nebo Firefox 141 a novější. ' +
  'Pokud prohlížeč WebGPU podporuje, zkontroluj, že nemá vypnutou hardwarovou akceleraci.';

/** Hra běží jen přes WebGPU; záložní WebGL 2 se nepoužívá. */
export function hasWebGPU(nav = globalThis.navigator) {
  return Boolean(nav?.gpu && typeof nav.gpu.requestAdapter === 'function');
}

export async function setupRenderer(canvas, hasFailed) {
  if (!hasWebGPU()) throw new Error(WEBGPU_REQUIRED);
  const renderer = new THREE.WebGPURenderer({
    canvas,
    antialias: !IS_MOBILE,
    powerPreference: 'high-performance',
    trackTimestamp: DEBUG || PARAMS.get('adapt') !== '0',
  });
  // three.js by při selhání WebGPU sám přešel na WebGL 2. To hra nechce.
  renderer._getFallback = null;
  try {
    await renderer.init();
  } catch (e) {
    throw new Error(WEBGPU_REQUIRED, { cause: e });
  }
  if (!renderer.backend.isWebGPUBackend) throw new Error(WEBGPU_REQUIRED);
  if (hasFailed()) return;
  renderer.info.autoReset = false;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, profilePixelRatio(QUALITY.pixelRatio, IS_MOBILE)));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = QUALITY.shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  return { renderer, rendering: 'WebGPU' };
}
