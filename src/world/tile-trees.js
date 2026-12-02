import { inSady } from './sady-layout.js';
import * as THREE from 'three/webgpu';
import { hash } from './hash.js';
import { vegetationBatch } from './vegetation.js';
import { treeType } from './tree-models.js';
import { canopyLeaf, MODEL_HEIGHT, treeScale } from './canopy-trees.js';
import { CHUNK, QUALITY, LC, DRIVABLE_MAX } from '../config.js';
import { makeSurfaceMaterial } from './materials.js';
import { SURFACE } from './material-table.js';
import { lin, _c } from './tile-buildings.js';

// --------------------------------------------------------------- stromy ----
let treeGeoA = null,
  treeGeoB = null,
  treeMat = null;

function treeAssets() {
  if (treeGeoA) return;
  // crowns = seznam [geometrie, x, y, z]; koruna je nahoře světlejší
  const mk = (crowns, trunkH, trunkR, trunkCol, crownCol) => {
    const trunk = new THREE.CylinderGeometry(trunkR * 0.65, trunkR, trunkH + 0.6, 6, 1, true);
    trunk.translate(0, trunkH / 2 - 0.3, 0);
    const pos = [],
      nor = [],
      col = [];
    let y0 = 1e9,
      y1 = -1e9;
    for (const c of crowns) {
      c[0].translate(c[1], c[2], c[3]);
      c[0].computeBoundingBox();
      y0 = Math.min(y0, c[0].boundingBox.min.y);
      y1 = Math.max(y1, c[0].boundingBox.max.y);
    }
    const add = (g, c, crown) => {
      const gi = g.index ? g.toNonIndexed() : g;
      if (crown) gi.computeVertexNormals();
      const p = gi.attributes.position,
        n = gi.attributes.normal;
      for (let k = 0; k < p.count; k += 3) {
        // jedna barva na plošku: podle výšky a natočení
        const my = (p.getY(k) + p.getY(k + 1) + p.getY(k + 2)) / 3;
        const shade = crown ? 0.66 + (0.42 * (my - y0)) / (y1 - y0) + 0.08 * Math.sin(k * 12.9898) : 1;
        for (let q = 0; q < 3; q++) {
          pos.push(p.getX(k + q), p.getY(k + q), p.getZ(k + q));
          nor.push(n.getX(k + q), n.getY(k + q), n.getZ(k + q));
          col.push(c[0] * shade, c[1] * shade, c[2] * shade);
        }
      }
    };
    add(trunk, trunkCol, false);
    for (const c of crowns) add(c[0], crownCol, true);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return geo;
  };
  treeGeoA = mk(
    [
      [new THREE.IcosahedronGeometry(2.1, 0), 0, 4.6, 0],
      [new THREE.IcosahedronGeometry(1.6, 0), 1.1, 5.6, 0.4],
      [new THREE.IcosahedronGeometry(1.5, 0), -0.9, 5.2, -0.8],
      [new THREE.IcosahedronGeometry(1.3, 0), -0.2, 6.4, 0.7],
    ],
    3.4,
    0.24,
    lin(0x5b4a3a),
    lin(0x5f9146),
  );
  treeGeoB = mk(
    [
      [new THREE.ConeGeometry(1.9, 3.4, 7), 0, 3.6, 0],
      [new THREE.ConeGeometry(1.5, 3.0, 7), 0, 5.4, 0],
      [new THREE.ConeGeometry(1.0, 2.6, 7), 0, 7.1, 0],
    ],
    2.4,
    0.2,
    lin(0x4f4034),
    lin(0x3d6c44),
  );
  treeMat = makeSurfaceMaterial(SURFACE.grass, { vertexColors: true });
}

const _m = new THREE.Matrix4(),
  _q = new THREE.Quaternion(),
  _s = new THREE.Vector3(),
  _p = new THREE.Vector3();

const _up = new THREE.Vector3(0, 1, 0);

export function buildTrees(world, ci, cx0, cz0, forest, cover) {
  const detailed = QUALITY.treeDetail;
  if (!detailed) treeAssets();
  const rows = [];
  const A = [],
    Bc = [];
  const obstacles = [];
  const list = world.treeChunks[ci];
  const T = world.trees;
  const nearby = {};
  if (list) {
    for (const t of list) {
      const x = T.x[t] * 0.1,
        z = T.z[t] * 0.1;
      if (world.buildingAt(x, z) >= 0 || world.isWater(x, z)) continue;
      const road = world.nearestRoad(x, z, 12, DRIVABLE_MAX, 0, nearby);
      if (road && road.dist < world.r.w[road.road] / 2 - 0.2) continue;
      const rotation = hash(t, 6);
      // E113: strom z OSM se změřenou výškou dostane velikost podle ní.
      const measured = world.canopy?.osmHeight[t] ?? 0;
      let size = (0.8 + hash(t, 5) * 0.6) * (world.sady && inSady(x, z) ? (x > 129 ? 1.28 : 1.72) : 1),
        sy;
      if (detailed) {
        const polygon = cover.findLast((id) => world.landContains(id, x, z));
        const cls = world.l.cls[polygon];
        const area =
          cls === LC.SCRUB
            ? 'scrub'
            : cls === LC.GARDEN || cls === LC.ALLOTMENTS
              ? 'garden'
              : cls === LC.FOREST
                ? 'forest'
                : 'street';
        const type = treeType(world.treeTypes.get(t) ?? world.forestTypes.get(polygon), area, rotation);
        if (measured) ({ size, sy } = treeScale(type, measured));
        rows.push({ x, z, y: world.heightAt(x, z), size, sy, rotation, type });
      } else A.push(x, z, measured ? treeScale(0, measured).sy : size, rotation);
      obstacles.push(x, z, 0.28);
    }
  }
  // E113: stromy podle výšky nad zemí a ortofota, nejvyšší první až do limitu předvolby.
  const canopy = world.canopy,
    found = canopy?.chunks[ci];
  if (found) {
    const chosen = found
      .filter((i) => canopy.height[i] >= (QUALITY.canopyMinHeight ?? 0))
      .sort((a, b) => canopy.height[b] - canopy.height[a])
      .slice(0, QUALITY.canopyPerChunk ?? Infinity);
    for (const i of chosen) {
      const x = canopy.x[i],
        z = canopy.z[i],
        height = canopy.height[i],
        crown = canopy.crown[i];
      if (world.buildingAt(x, z) >= 0 || world.isWater(x, z)) continue;
      const road = world.nearestRoad(x, z, 12, DRIVABLE_MAX, 0, nearby);
      if (road && road.dist < world.r.w[road.road] / 2 - 0.2) continue;
      const rotation = hash(i + 1_000_003, 6),
        leaf = canopyLeaf(height, crown);
      if (detailed) {
        const polygon = cover.findLast((id) => world.landContains(id, x, z));
        const cls = world.l.cls[polygon];
        // Nízký strom v zahradě je ovocný, nízký porost v křovinách keř, ostatní podle tvaru koruny.
        const type =
          (cls === LC.GARDEN || cls === LC.ALLOTMENTS) && height < 7
            ? 3
            : cls === LC.SCRUB && height < 4
              ? 2
              : treeType(leaf, 'street', rotation);
        const { size, sy } = treeScale(type, height, crown);
        rows.push({ x, z, y: world.heightAt(x, z), size, sy, rotation, type });
      } else (leaf === 2 ? Bc : A).push(x, z, Math.min(4, Math.max(0.3, height / MODEL_HEIGHT[leaf - 1])), rotation);
      obstacles.push(x, z, height > 12 ? 0.4 : 0.28);
    }
  }
  // Rozptyl ve skutečných půdorysech lesa včetně děr a úzkých pásů.
  let seed = ci * 7919 + 13;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const N = QUALITY.treesPerForestChunk;
  if (forest.length) {
    const coniferShare = 0.33 + hash(ci, 61) * 0.47;
    for (let k = 0; k < N; k++) {
      const x = cx0 + rnd() * CHUNK,
        z = cz0 + rnd() * CHUNK;
      const s = 0.82 + rnd() * 1.15,
        r = rnd(),
        conifer = rnd() < coniferShare;
      const polygon = forest.find((poly) => world.landContains(poly, x, z));
      if (polygon === undefined) continue;
      if (world.buildingAt(x, z) >= 0 || world.isWater(x, z)) continue;
      const road = world.nearestRoad(x, z, 12, 99, 0, nearby);
      if (road && road.dist < world.r.w[road.road] / 2 + 1.5) continue;
      if (detailed) {
        const type = treeType(world.forestTypes.get(polygon), 'forest', conifer ? 0 : 1);
        rows.push({ x, z, y: world.heightAt(x, z), size: s, rotation: r, type });
      } else (conifer ? Bc : A).push(x, z, s, r);
      if (k % 2 === 0) obstacles.push(x, z, 0.3);
    }
  }
  if (detailed) {
    const batch = vegetationBatch(rows);
    return { batch, meshes: batch?.meshes ?? [], obstacles };
  }
  const meshes = [];
  for (const [arr, geo] of [
    [A, treeGeoA],
    [Bc, treeGeoB],
  ]) {
    const n = arr.length / 4;
    if (!n) continue;
    const mesh = new THREE.InstancedMesh(geo, treeMat, n);
    for (let k = 0; k < n; k++) {
      const s = arr[k * 4 + 2];
      _p.set(arr[k * 4], world.heightAt(arr[k * 4], arr[k * 4 + 1]), arr[k * 4 + 1]);
      _q.setFromAxisAngle(_up, arr[k * 4 + 3] * 6.283);
      _s.set(s, s * (0.9 + arr[k * 4 + 3] * 0.3), s);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(k, _m);
      const g = 0.82 + arr[k * 4 + 3] * 0.36;
      mesh.setColorAt(k, _c.setRGB(g * (0.9 + arr[k * 4 + 3] * 0.25), g, g * 0.85));
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.castShadow = true;
    meshes.push(mesh);
  }
  return { meshes, obstacles };
}
