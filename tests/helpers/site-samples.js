import { createHash } from 'node:crypto';
import { Box3, Vector3 } from 'three/webgpu';
import { columnCollision } from '../../src/world/plague-column-site.js';
import { pavilionCollision } from '../../src/world/pavilion-site.js';

function triangleBounds(site, emitTriangles) {
  const box = new Box3();
  const vertex = new Vector3();
  emitTriangles(site, (...triangle) => {
    for (const point of triangle) box.expandByPoint(vertex.fromArray(point));
  });
  return box;
}

export function sampleBounds(world) {
  const fountains = new Box3();
  for (const sites of world.fountainTiles.values()) for (const { tree } of sites) fountains.union(tree.bounds);
  const bory = new Box3();
  const vertex = new Vector3();
  for (const triangles of world.bory.collision.values()) {
    for (const triangle of triangles) for (const point of triangle) bory.expandByPoint(vertex.fromArray(point));
  }
  return {
    kasny: fountains,
    sady: world.sady.bounds,
    pavilonek: triangleBounds(world.pavilion, pavilionCollision),
    sloup: triangleBounds(world.plagueColumn, columnCollision),
    bory,
    brana: world.heritage.breweryGate.surfaces[0].tree.bounds,
  };
}

const radii = [0.3, 0.6, 1.5];
const levels = [0, 1.8, 8];
const mix = (hash, value) => Math.imul(hash ^ Math.round(value * 10000), 16777619);

function samplePoint(world, x, z) {
  const ground = world.heightAt(x, z);
  let hash = mix(2166136261, world.roofAt(x, z));
  for (const level of levels) {
    const y = ground + level;
    hash = mix(hash, world.roofAt(x, z, y));
    for (const radius of radii) {
      if (!world.collideCircle(x, z, radius, y, y + 1.7)) {
        hash = mix(hash, 0);
        continue;
      }
      const hit = world.hit;
      hash = mix(hash, 1);
      hash = mix(hash, hit.building);
      hash = mix(hash, hit.x - x);
      hash = mix(hash, hit.z - z);
      hash = mix(hash, hit.nx);
      hash = mix(hash, hit.nz);
      hash = mix(hash, hit.depth);
    }
  }
  return hash >>> 0;
}

export function sampleSite(world, bounds) {
  const xmin = Math.floor(bounds.min.x * 2) / 2 - 5;
  const zmin = Math.floor(bounds.min.z * 2) / 2 - 5;
  const xmax = Math.ceil(bounds.max.x * 2) / 2 + 5;
  const zmax = Math.ceil(bounds.max.z * 2) / 2 + 5;
  const columns = (xmax - xmin) * 2 + 1;
  const rows = (zmax - zmin) * 2 + 1;
  const points = Buffer.alloc(columns * rows * 4);
  let offset = 0;
  for (let z = zmin; z <= zmax; z += 0.5) {
    for (let x = xmin; x <= xmax; x += 0.5) {
      points.writeUInt32LE(samplePoint(world, x, z), offset);
      offset += 4;
    }
  }
  const rays = [];
  const ymid = (bounds.min.y + bounds.max.y) / 2;
  for (const y of [bounds.min.y + 0.25, ymid, bounds.max.y - 0.25]) {
    for (let i = 0; i <= 32; i++) {
      const x = xmin + ((xmax - xmin) * i) / 32;
      const z = zmin + ((zmax - zmin) * i) / 32;
      for (const [x0, z0, x1, z1] of [
        [xmin, z, xmax, z],
        [x, zmin, x, zmax],
        [xmin, z, x, zmax],
      ]) {
        for (const [a, b, c, d] of [
          [x0, z0, x1, z1],
          [x1, z1, x0, z0],
        ]) {
          const t = world.raycast(a, b, c, d, y);
          rays.push(Math.round(t * Math.hypot(c - a, d - b) * 10000));
        }
      }
    }
  }
  const digest = createHash('sha256').update(points).update(JSON.stringify(rays)).digest('hex');
  return {
    xmin,
    zmin,
    columns,
    rows,
    count: columns * rows * (1 + levels.length * (1 + radii.length)) + rays.length,
    digest,
    points,
    rays,
  };
}
