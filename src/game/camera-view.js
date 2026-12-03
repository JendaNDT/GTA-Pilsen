import { clamp } from '../util/math.js';
import { Sphere, Vector3 } from 'three/webgpu';

export const BEHIND = 'behind';
export const OVERHEAD = 'overhead';
export const NORTH = Math.PI;
export const BEHIND_PITCH = 0.3;
export const OVERHEAD_PITCH = (70 * Math.PI) / 180;
const candidate = new Sphere(new Vector3());

export function readCameraViews(value) {
  return {
    foot: value?.foot === OVERHEAD ? OVERHEAD : BEHIND,
    car: value?.car === OVERHEAD ? OVERHEAD : BEHIND,
  };
}

export function zoomCamera(value, change, overhead, legacy = false) {
  return clamp(value * Math.exp(change), overhead ? 0.72 : 0.55, overhead ? 1.65 : legacy ? 3.2 : 6.08);
}

/** Při couvání se posune kompozice, ale obraz se neotočí o půl otáčky. */
export function overheadFraming(speed, zoom, car) {
  return {
    distance: (car ? 23 + Math.min(20, Math.abs(speed) * 0.56) : 14) * zoom,
    lead: car ? clamp(speed * 0.26, -6, 12) : 0,
  };
}

export function overheadBlocked(world, focus, eyeY, x, y, z) {
  const steps = Math.max(2, Math.ceil(Math.hypot(x - focus.x, z - focus.z) / 1.6));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const px = focus.x + (x - focus.x) * t;
    const pz = focus.z + (z - focus.z) * t;
    const py = eyeY + (y - eyeY) * t;
    const deck = world.deckAt(px, pz, y + 0.3);
    if (deck > eyeY && deck - 0.75 >= py) return true;
    if (world.roofAt(px, pz) > py + 0.2) return true;
  }
  return false;
}

/** Objekt zůstane mimo výskyt či úklid už kousek před okrajem záběru. */
export function visibleFromOverhead(cam, x, y, z, radius) {
  if (!cam?.frustum) return false;
  candidate.center.set(x, y, z);
  candidate.radius = radius + 2;
  return cam.frustum.intersectsSphere(candidate);
}
