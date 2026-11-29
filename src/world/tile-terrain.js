import * as THREE from 'three/webgpu';
import { waterLevelAt } from './water-profile.js';
import { localGradeIndices } from './terrain-indices.js';
import { terrainGridStep } from '../physics/terrain.js';
import { CHUNK, QUALITY } from '../config.js';
import { SURF } from './world.js';
import { ORIGINAL_IMAGE } from './image-quality.js';
import { limitRoadEdges, roadVisualClearance, sharedRoadEdgeHeight } from './road-edge-terrain.js';

// ---------------------------------------------------------------- terén ----
const terrainIndices = new Map();

/**
 * Sníží uzly sítě terénu za okrajem vozovky, kde by terén na hraně trojúhelníku vystoupil nad asfalt.
 * Vzdálenost od okraje se počítá jen u uzlů pod vozovkou a jejich sousedů (ostatní nic nemění).
 */
function lowerRoadEdges(world, pos, clampY, n1, G) {
  const count = n1 * n1,
    y = new Float64Array(count),
    edge = new Float64Array(count).fill(NaN);
  const asphalt = new Float64Array(count).fill(NaN),
    wanted = new Uint8Array(count);
  for (let k = 0; k < count; k++) {
    y[k] = pos[k * 3 + 1];
    if (clampY[k] !== clampY[k]) continue;
    const i = k % n1,
      j = (k - i) / n1;
    for (let dj = -1; dj <= 1; dj++)
      for (let di = -1; di <= 1; di++) {
        if (i + di >= 0 && i + di < n1 && j + dj >= 0 && j + dj < n1) wanted[(j + dj) * n1 + i + di] = 1;
      }
  }
  for (let k = 0; k < count; k++) {
    if (!wanted[k]) continue;
    edge[k] = world.roadEdgeDistance(pos[k * 3], pos[k * 3 + 2], 1.5 * G);
    if (edge[k] < 0 && clampY[k] === clampY[k]) asphalt[k] = clampY[k] + SURF;
  }
  limitRoadEdges(n1, y, edge, asphalt);
  for (let j = 1; j < n1 - 1; j++)
    for (let i = 1; i < n1 - 1; i++) {
      const k = j * n1 + i;
      if (!wanted[k]) continue;
      const x = pos[k * 3],
        z = pos[k * 3 + 2];
      const road = Number.isFinite(clampY[k]) ? clampY[k] : world.carriagewayProfileAt(x, z, NaN, G);
      const original = pos[k * 3 + 1],
        drop = roadVisualClearance(original, road);
      if (original - drop < y[k] && !world.keepsTerrain(x, z) && !world.inWaterArea(x, z)) y[k] = original - drop;
    }
  for (let k = 0; k < count; k++) pos[k * 3 + 1] = y[k];
}

/** Na hranici potřebují stejný posun i sousedé bez vlastního profilu vozovky. */
function lowerSharedRoadEdges(world, ci, pos, n1) {
  const tileX = ci % world.cols,
    tileZ = Math.floor(ci / world.cols);
  let nearRoad = false;
  for (let row = Math.max(0, tileZ - 1); row <= Math.min(world.rows - 1, tileZ + 1) && !nearRoad; row++) {
    for (let col = Math.max(0, tileX - 1); col <= Math.min(world.cols - 1, tileX + 1) && !nearRoad; col++) {
      const pieces = world.rPieces[row * world.cols + col];
      nearRoad = pieces?.some((road, i) => i % 3 === 0 && world.roadGrade.start[road] >= 0);
    }
  }
  if (!nearRoad) return;
  const bank = world.bankTerrainTile;
  const bankX = bank >= 0 ? world.minX + ((bank % world.cols) + 0.5) * CHUNK : Infinity;
  const bankZ = bank >= 0 ? world.minZ + (Math.floor(bank / world.cols) + 0.5) * CHUNK : Infinity;
  const shared = world.tG,
    memo = new Map();
  const sample = (x, z) => {
    const key = (x - world.minX) * (world.maxZ - world.minZ + 1) + z - world.minZ;
    const cached = memo.get(key);
    if (cached) return cached;
    // Měřený břeh se tady nesnižuje, včetně jeho společných hran.
    const touchesBank = Math.abs(x - bankX) <= CHUNK / 2 && Math.abs(z - bankZ) <= CHUNK / 2;
    const ground = world.heightAt(x, z),
      clamp = world.roadClampAt(x, z, ground);
    const road = Number.isFinite(clamp) ? clamp : world.carriagewayProfileAt(x, z, NaN, shared);
    const base = Number.isFinite(clamp) ? Math.min(ground, clamp) : ground;
    let drop = roadVisualClearance(base, road);
    if (drop && (touchesBank || world.keepsTerrain(x, z) || world.inWaterArea(x, z))) drop = 0;
    const point = { height: base - drop, drop };
    memo.set(key, point);
    return point;
  };
  const lower = (index, horizontal) => {
    const k = 3 * index,
      x = pos[k],
      z = pos[k + 2];
    const height = horizontal
      ? sharedRoadEdgeHeight(x, shared, (p) => sample(p, z))
      : sharedRoadEdgeHeight(z, shared, (p) => sample(x, p));
    if (Number.isFinite(height)) pos[k + 1] = height;
  };
  for (let i = 0; i < n1; i++) {
    lower(i, true);
    lower((n1 - 1) * n1 + i, true);
  }
  for (let j = 1; j < n1 - 1; j++) {
    lower(j * n1, false);
    lower(j * n1 + n1 - 1, false);
  }
}

/** Síť terénu jedné dlaždice (sdílí uzly se sousedy, takže na sebe navazuje beze spár). */
export function buildTerrain(world, ci, cx0, cz0, pilot) {
  const grade = world.gradeTerrain.has(ci);
  // Pod silnicemi je terén srovnaný do jejich profilu, výšky proto čteme přes heightAt.
  const roads = !!world.roadTerrain && world.hasRoadTerrain(ci);
  // Kde svah těsně u vozovky stoupá nad silnici, je síť jemnější (4 m), aby do ní nezasahoval.
  const finer = pilot || (roads && QUALITY.terrainDetail && world.roadSteepTiles.has(ci));
  const step = terrainGridStep(world, ci),
    G = finer ? Math.min(4, step) : step;
  const detail = world.terrainDetail.has(ci) || grade || roads || G !== world.tG;
  const N = CHUNK / G,
    n1 = N + 1;
  const pos = new Float32Array(n1 * n1 * 3),
    nor = new Float32Array(n1 * n1 * 3),
    uv = new Float32Array(n1 * n1 * 2);
  const gi0 = Math.round((cx0 - world.tX0) / G),
    gj0 = Math.round((cz0 - world.tZ0) / G);
  const th = world.th,
    tc = world.tCols,
    tr = world.tRows;
  const H = (i, j) => th[Math.min(tr - 1, Math.max(0, j)) * tc + Math.min(tc - 1, Math.max(0, i))];
  // terén za okrajem vozovky nesmí na hraně trojúhelníku prorůst asfaltem (road-edge-terrain.js)
  const edges = roads && !ORIGINAL_IMAGE && ci !== world.bankTerrainTile;
  const clampY = edges ? new Float64Array(n1 * n1).fill(NaN) : null;
  let o = 0,
    u = 0;
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      const gi = gi0 + i,
        gj = gj0 + j;
      const x = cx0 + i * G,
        z = cz0 + j * G;
      const ground = detail ? world.heightAt(x, z) : H(gi, gj);
      let y = pilot && world.inWaterArea(x, z) ? waterLevelAt(world, x, z, ground) : ground;
      const level = y !== ground;
      // pod vozovkou leží terén vždy pod pásem silnice, aby jím neprorůstal
      if (roads) {
        const road = world.roadClampAt(x, z, y);
        if (road < y) y = road;
        if (edges) clampY[o / 3] = road;
      }
      pos[o] = x;
      pos[o + 1] = y;
      pos[o + 2] = z;
      let hx, hz;
      if (level) {
        hx = 0;
        hz = 0;
      } else if (detail || (world.terrainDetail.size && (i === 0 || i === N || j === 0 || j === N))) {
        const step = grade ? world.gradeStep : (world.tDetailG ?? 4);
        hx = (world.heightAt(x + step, z) - world.heightAt(x - step, z)) / (2 * step);
        hz = (world.heightAt(x, z + step) - world.heightAt(x, z - step)) / (2 * step);
      } else {
        hx = (H(gi + 1, gj) - H(gi - 1, gj)) / (2 * G);
        hz = (H(gi, gj + 1) - H(gi, gj - 1)) / (2 * G);
      }
      const l = Math.hypot(hx, 1, hz);
      nor[o] = -hx / l;
      nor[o + 1] = 1 / l;
      nor[o + 2] = -hz / l;
      uv[u] = i / N;
      uv[u + 1] = j / N;
      o += 3;
      u += 2;
    }
  }
  if (edges) lowerRoadEdges(world, pos, clampY, n1, G);
  if (world.roadGrade && world.roadTerrain && !ORIGINAL_IMAGE) lowerSharedRoadEdges(world, ci, pos, n1);
  if (!terrainIndices.has(N)) {
    const idx = [];
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const v00 = j * n1 + i,
          v10 = v00 + 1,
          v01 = v00 + n1,
          v11 = v01 + 1;
        idx.push(v00, v01, v10, v10, v01, v11); // úhlopříčka 10–01, stejně jako world.heightAt
      }
    terrainIndices.set(N, new Uint16Array(idx));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  // Dlaždice sdílejí čísla vrcholů v paměti. Každá ale uvolňuje vlastní atribut ve vykreslovači.
  const coarseStep = (world.terrainDetail.has(ci) ? world.tDetailG : world.tG) / G;
  const indices =
    (ci === world.bankTerrainTile || world.underpassTiles?.has(ci)) &&
    grade &&
    coarseStep >= 2 &&
    coarseStep % 2 === 0 &&
    N % coarseStep === 0
      ? localGradeIndices(N, coarseStep, world.gradeTerrain.get(ci))
      : terrainIndices.get(N);
  g.setIndex(new THREE.BufferAttribute(indices, 1));
  g.computeBoundingSphere();
  return g;
}
