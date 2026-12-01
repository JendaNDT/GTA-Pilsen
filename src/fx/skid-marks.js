// Stopy pneumatik po smyku, prudkém brzdění a v zimním sněhu v jediném kruhovém zásobníku.
// Bez alokací v herní smyčce, ve výchozím klidovém stavu skryté (0 vykreslovacích volání).
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  MeshBasicNodeMaterial,
} from 'three/webgpu';
import { attribute, smoothstep, uniform, vertexColor } from 'three/tsl';
import { clamp01 } from '../util/math.js';

const MAX_SEGMENTS = 360;
const HALF_WIDTH = 0.14;
const LIFETIME = 26;
const FADE_START = 16;
const RANGE_SQ = 80 * 80;

/** Určuje, zda jsou stopy pneumatik povolené z adresy hry (vypne ?efekty=0 nebo ?stopy=0). */
export function skidMarksAllowed(params) {
  return params?.get?.('efekty') !== '0' && params?.get?.('stopy') !== '0';
}

/**
 * Čistý výpočet druhu a síly stopy pneumatik podle rychlosti, bočního skluzu, brzdění a sněhu.
 */
export function tireTrackIntensity(speed, skid, braking, snow = 0, air = false) {
  if (air) return { kind: null, alpha: 0, allWheels: false };
  const absSpeed = Math.abs(speed || 0);
  if (snow >= 0.25 && absSpeed > 0.7) {
    return { kind: 'snow', alpha: clamp01(0.32 + 0.26 * clamp01(snow)), allWheels: true };
  }
  const skidAlpha = absSpeed > 2.0 && skid > 0.16 ? clamp01((skid - 0.16) / 0.55) * 0.74 : 0;
  const brakeAlpha = braking && absSpeed > 4.2 ? clamp01((absSpeed - 4.2) / 10) * 0.58 : 0;
  const alpha = Math.max(skidAlpha, brakeAlpha);
  if (alpha > 0.05) {
    return { kind: 'skid', alpha, allWheels: Boolean(braking && brakeAlpha >= skidAlpha) };
  }
  return { kind: null, alpha: 0, allWheels: false };
}

export class SkidMarks {
  constructor(scene, maxSegments = MAX_SEGMENTS) {
    this.enabled = true;
    this.maxSegments = maxSegments;
    this.cursor = 0;
    this.count = 0;
    this.lastExpire = -Infinity;
    this.clock = uniform(0);
    this.trails = new WeakMap();

    const verts = maxSegments * 4;
    const indices = new Uint16Array(maxSegments * 6);
    for (let s = 0; s < maxSegments; s++) {
      const v = s * 4;
      const i = s * 6;
      indices[i] = v;
      indices[i + 1] = v + 1;
      indices[i + 2] = v + 2;
      indices[i + 3] = v + 1;
      indices[i + 4] = v + 3;
      indices[i + 5] = v + 2;
    }

    this.positions = new Float32Array(verts * 3);
    this.colors = new Float32Array(verts * 3);
    this.tracks = new Float32Array(verts * 3);

    const geom = new BufferGeometry();
    geom.setIndex(new BufferAttribute(indices, 1));
    this.posAttr = new BufferAttribute(this.positions, 3).setUsage(DynamicDrawUsage);
    this.colAttr = new BufferAttribute(this.colors, 3).setUsage(DynamicDrawUsage);
    this.trackAttr = new BufferAttribute(this.tracks, 3).setUsage(DynamicDrawUsage);
    geom.setAttribute('position', this.posAttr);
    geom.setAttribute('color', this.colAttr);
    geom.setAttribute('aTrack', this.trackAttr);
    geom.setDrawRange(0, 0);

    const track = attribute('aTrack', 'vec3');
    const age = this.clock.sub(track.y).max(0);
    const fade = smoothstep(LIFETIME, FADE_START, age);
    // Měkké okraje gumového pásu a jemný podélný náznak drážek běhounu.
    const across = track.z;
    const edge = smoothstep(0.0, 0.22, across).mul(smoothstep(1.0, 0.78, across));
    const ribs = across
      .mul(Math.PI * 5)
      .sin()
      .abs()
      .mul(0.24)
      .add(0.76);
    const mat = new MeshBasicNodeMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -8,
    });
    mat.colorNode = vertexColor();
    mat.opacityNode = track.x.mul(fade, edge, ribs);

    this.mesh = new Mesh(geom, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 18;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }

  clear() {
    this.cursor = 0;
    this.count = 0;
    this.lastExpire = -Infinity;
    this.trails = new WeakMap();
    this.mesh.geometry.setDrawRange(0, 0);
    this.mesh.visible = false;
  }

  _writeSegment(prev, wx, wy, wz, rx, rz, alpha, time, kind) {
    const slot = this.cursor++ % this.maxSegments;
    const base = slot * 4;
    const p = this.positions;
    const c = this.colors;
    const tr = this.tracks;

    const r = kind === 'snow' ? 0.36 : 0.06;
    const g = kind === 'snow' ? 0.42 : 0.06;
    const b = kind === 'snow' ? 0.48 : 0.07;

    const v0 = base * 3;
    p[v0] = prev.x - prev.rx;
    p[v0 + 1] = prev.y;
    p[v0 + 2] = prev.z - prev.rz;
    p[v0 + 3] = prev.x + prev.rx;
    p[v0 + 4] = prev.y;
    p[v0 + 5] = prev.z + prev.rz;
    p[v0 + 6] = wx - rx;
    p[v0 + 7] = wy;
    p[v0 + 8] = wz - rz;
    p[v0 + 9] = wx + rx;
    p[v0 + 10] = wy;
    p[v0 + 11] = wz + rz;

    for (let k = 0; k < 4; k++) {
      const ci = (base + k) * 3;
      c[ci] = r;
      c[ci + 1] = g;
      c[ci + 2] = b;
      const ti = (base + k) * 3;
      tr[ti] = k < 2 ? prev.alpha : alpha;
      tr[ti + 1] = time;
      tr[ti + 2] = k % 2;
    }

    this.count = Math.min(this.maxSegments, this.count + 1);
    this.lastExpire = Math.max(this.lastExpire, time + LIFETIME);
    this.posAttr.needsUpdate = true;
    this.colAttr.needsUpdate = true;
    this.trackAttr.needsUpdate = true;
    this.mesh.geometry.setDrawRange(0, this.count * 6);
    this.mesh.visible = this.enabled;
  }

  recordCar(car, time, snow = 0) {
    if (!this.enabled) return;
    const info = tireTrackIntensity(car.speed, car.skid || 0, Boolean(car.brakeLights), snow, Boolean(car.air));
    let state = this.trails.get(car);
    if (!info.kind) {
      if (state) for (let i = 0; i < 4; i++) state[i] = null;
      return;
    }
    if (!state) {
      state = [null, null, null, null];
      this.trails.set(car, state);
    }
    const fx = Math.sin(car.yaw);
    const fz = Math.cos(car.yaw);
    const rightX = fz;
    const rightZ = -fx;
    const halfTrack = car.type.wid * 0.41;
    const halfWheelbase = car.type.len * 0.32;
    const wy = car.y + 0.035;
    // Zadní kola (index 0, 1) kreslí vždy; přední (2, 3) při brzdění nebo jízdě ve sněhu.
    const wheelCount = info.allWheels ? 4 : 2;
    if (!info.allWheels) {
      state[2] = null;
      state[3] = null;
    }
    for (let w = 0; w < wheelCount; w++) {
      const side = w % 2 === 0 ? -1 : 1;
      const longitudinal = w < 2 ? -halfWheelbase : halfWheelbase;
      const wx = car.x + fx * longitudinal + rightX * halfTrack * side;
      const wz = car.z + fz * longitudinal + rightZ * halfTrack * side;
      const prev = state[w];
      if (!prev) {
        state[w] = { x: wx, y: wy, z: wz, rx: rightX * HALF_WIDTH, rz: rightZ * HALF_WIDTH, alpha: info.alpha };
        continue;
      }
      const dx = wx - prev.x;
      const dz = wz - prev.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.28) continue;
      if (dist > 3.6) {
        prev.x = wx;
        prev.y = wy;
        prev.z = wz;
        prev.rx = rightX * HALF_WIDTH;
        prev.rz = rightZ * HALF_WIDTH;
        prev.alpha = info.alpha;
        continue;
      }
      const rx = (-dz / dist) * HALF_WIDTH;
      const rz = (dx / dist) * HALF_WIDTH;
      this._writeSegment(prev, wx, wy, wz, rx, rz, info.alpha, time, info.kind);
      prev.x = wx;
      prev.y = wy;
      prev.z = wz;
      prev.rx = rx;
      prev.rz = rz;
      prev.alpha = info.alpha;
    }
  }

  update(cars, focus, time, snow = 0, allowQuality = true) {
    this.clock.value = time;
    if (!this.enabled || !allowQuality) {
      this.mesh.visible = false;
      return;
    }
    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      if (!car || car.mode === 'parked') continue;
      const dx = car.x - focus.x;
      const dz = car.z - focus.z;
      if (dx * dx + dz * dz > RANGE_SQ) {
        const state = this.trails.get(car);
        if (state) for (let k = 0; k < 4; k++) state[k] = null;
        continue;
      }
      this.recordCar(car, time, snow);
    }
    if (this.count > 0 && time > this.lastExpire) {
      this.clear();
    } else {
      this.mesh.visible = this.count > 0;
    }
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
