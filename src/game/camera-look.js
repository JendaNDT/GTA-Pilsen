import { clamp } from '../util/math.js';

export const CAMERA_SENSITIVITY = Object.freeze({ min: 25, max: 200, step: 5 });
export const DEFAULT_CAMERA_LOOK = Object.freeze({ mouse: 100, touch: 100, invertY: false });

function sensitivity(value) {
  const { min, max, step } = CAMERA_SENSITIVITY;
  return Number.isFinite(value) ? clamp(Math.round(value / step) * step, min, max) : 100;
}

export function readCameraLook(value) {
  return {
    mouse: sensitivity(value?.mouse),
    touch: sensitivity(value?.touch),
    invertY: value?.invertY === true,
  };
}

export function cameraLookDelta(dx, dy, device, preferences) {
  // Při 100 % má dotyk stejný převod jako v E115.
  const scale = (preferences[device] / 100) * (device === 'touch' ? 1.6 : 1);
  return { dx: dx * scale, dy: dy * scale * (preferences.invertY ? -1 : 1) };
}
