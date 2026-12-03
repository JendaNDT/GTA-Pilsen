import { Vector3 } from 'three/webgpu';
import { mix, positionWorld, screenCoordinate, smoothstep, uniform } from 'three/tsl';
import { advanceOccluder } from '../game/camera-occlusion.js';

const pixel = screenCoordinate.floor();
// Stejný vzor pro beton, asfalt i značení, aby se odkryly stejné pixely.
const threshold = pixel.x.mul(0.06711056).add(pixel.y.mul(0.00583715)).fract().mul(52.9829189).fract();

function fadeMaterial(base, state) {
  const material = base.clone();
  const centre = state.centre;
  const opacity = centre
    ? mix(
        1,
        state.opacity,
        smoothstep(7, 11, positionWorld.xz.sub(centre.xz).length())
          .oneMinus()
          .mul(smoothstep(1.35, 2.2, positionWorld.y.sub(centre.y).abs()).oneMinus()),
      )
    : state.opacity;
  material.opacityNode = base.opacityNode ? base.opacityNode.mul(opacity) : opacity;
  material.alphaTestNode = threshold;
  return material;
}

export class CameraFades {
  constructor() {
    this.meshes = new WeakMap();
    this.targets = new Map();
    this.active = new Map();
    this.dirty = new Set();
  }

  register(mesh) {
    const ranges = mesh.geometry.userData.cameraOcclusion;
    if (!ranges?.length) return;
    const ids = new Set(ranges.map(({ id }) => id));
    const record = { mesh, ranges, ids, base: mesh.material, variants: new Map() };
    this.meshes.set(mesh, record);
    for (const id of ids) {
      if (!this.targets.has(id)) this.targets.set(id, new Set());
      this.targets.get(id).add(record);
      if (this.active.has(id)) this.dirty.add(record);
    }
    const remove = () => {
      mesh.geometry.removeEventListener('dispose', remove);
      for (const id of ids) {
        const records = this.targets.get(id);
        records.delete(record);
        if (!records.size) {
          this.targets.delete(id);
          this.active.delete(id);
        }
      }
      this.dirty.delete(record);
      this.meshes.delete(mesh);
      this.restore(record);
    };
    mesh.geometry.addEventListener('dispose', remove);
  }

  setBaseMaterial(mesh, material) {
    const record = this.meshes.get(mesh);
    if (!record) {
      mesh.material = material;
    } else if (record.base !== material) {
      record.base = material;
      this.restore(record);
      this.apply(record);
    }
  }

  canFade(hits) {
    for (const id of hits.keys()) if (!this.targets.has(id)) return false;
    return true;
  }

  update(hits, dt) {
    for (const [id, point] of hits) {
      if (!this.active.has(id)) {
        this.active.set(id, {
          amount: 0,
          hold: 0,
          opacity: uniform(1),
          centre: point ? uniform(new Vector3(point.x, point.y, point.z)) : null,
        });
        this.mark(id);
      }
    }

    for (const [id, state] of this.active) {
      const current = hits.has(id);
      advanceOccluder(state, current, dt);
      if (!state.amount && !current) {
        this.active.delete(id);
        this.mark(id);
        continue;
      }
      state.opacity.value = 1 - 0.94 * state.amount;
      const point = hits.get(id);
      if (point) state.centre.value.set(point.x, point.y, point.z);
    }
    for (const record of this.dirty) this.apply(record);
    this.dirty.clear();
  }

  mark(id) {
    for (const record of this.targets.get(id)) this.dirty.add(record);
  }

  clear() {
    for (const id of this.active.keys()) this.mark(id);
    this.active.clear();
    for (const record of this.dirty) this.restore(record);
    this.dirty.clear();
  }

  restore({ mesh, base, variants }) {
    mesh.geometry.clearGroups();
    mesh.material = base;
    mesh.userData.setSurfaceTrimming?.(true);
    for (const material of variants.values()) material.dispose();
    variants.clear();
  }

  apply(record) {
    const { mesh, base, variants, ranges } = record;
    for (const [id, material] of variants) {
      if (this.active.has(id)) continue;
      material.dispose();
      variants.delete(id);
    }
    const materials = [base];
    const slots = new Map();
    const geometry = mesh.geometry;
    const groups = [];
    let cursor = 0;
    for (const { id, start, count } of ranges) {
      const state = this.active.get(id);
      if (!state) continue;
      if (!slots.has(id)) {
        if (!variants.has(id)) variants.set(id, fadeMaterial(base, state));
        slots.set(id, materials.push(variants.get(id)) - 1);
      }
      if (cursor < start) groups.push([cursor, start - cursor, 0]);
      const slot = slots.get(id);
      const last = groups.at(-1);
      if (last?.[2] === slot && last[0] + last[1] === start) last[1] += count;
      else groups.push([start, count, slot]);
      cursor = start + count;
    }
    if (!groups.length) {
      this.restore(record);
      return;
    }

    mesh.userData.setSurfaceTrimming?.(false);
    geometry.clearGroups();
    const count = geometry.index?.count ?? geometry.attributes.position.count;
    if (cursor < count) groups.push([cursor, count - cursor, 0]);
    for (const group of groups) geometry.addGroup(...group);
    mesh.material = materials;
  }
}
