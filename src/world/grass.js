import { inParkFountain, onSadyWalk, sadyObstacles } from './sady-layout.js';
import { segmentBoxDistance2 } from '../util/math.js';
import { TRODDEN_EDGE } from './path-field.js';
import { GREEN_COVER_LAND, grassGreenness } from './ground-cover.js';
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, mix, positionGeometry, smoothstep, vec3 } from 'three/tsl';
import { CHUNK, COLL_CELL, LC } from '../config.js';
import { hash } from './hash.js';
import { snowDepth } from './weather-surfaces.js';
import { env, makeSurfaceMaterial } from './materials.js';
import { SURFACE } from './material-table.js';

const CELL = 16,
  SIDE = 7;
const density = new Map([
  [LC.MEADOW, 1],
  [LC.GRASS, 0.74],
  [LC.PARK, 0.48],
]);
const pixels = new WeakMap();
/** Hustota trávy v zástavbě na plné zeleni (E112), násobí se maskou zeleně. */
export const URBAN_DENSITY = 0.35;

/**
 * Prstence trávy (E111). Vzdálený (dnešní) má 7 × 7 míst na buňku 16 m, blízký 24 × 24 míst
 * s hustotou podle plochy (louka 1, tráva 0,8, park 0,6). salt odliší náhodná čísla prstenců.
 */
export const GRASS_RINGS = Object.freeze({
  far: Object.freeze({ side: SIDE, salt: 0, density, urban: URBAN_DENSITY }),
  near: Object.freeze({
    side: 24,
    salt: 10,
    density: new Map([
      [LC.MEADOW, 1],
      [LC.GRASS, 0.8],
      [LC.PARK, 0.6],
    ]),
    urban: 0.5,
  }),
});

function thumbnail(bitmap) {
  if (pixels.has(bitmap)) return pixels.get(bitmap);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, 128, 128);
  const image = ctx.getImageData(0, 0, 128, 128).data;
  pixels.set(bitmap, image);
  return image;
}
// Zelenost bodu ortofota sdílí tráva s maskou zeleně ve městě (E112).
export { grassGreenness };

/** Odstup, ve kterém část buňky nesmí mít budovu, vodu, cestu ani silnici, aby šla rychlou cestou (E111). */
export const OPEN_MARGIN = 1;
/** Strana čtverce, po kterých se buňka posuzuje (4 × 4 čtverce po 4 m). */
export const OPEN_BLOCK = 4;

/**
 * Překážky trávy v buňce [x0, x0 + size]² rozšířené o margin (E111): okraje travnatých ploch,
 * obdélníky budov, rohů křižovatek, nádrží a bodů vodní masky a úseky silnic a cest s dosahem.
 * Vrátí null, když buňka přesahuje okraj světa. Metoda area(ax, az, bx, bz) posoudí obdélník
 * uvnitř buňky: když v něm není žádná překážka a leží celý v jedné travnaté ploše (stejná plocha
 * by vyšla v každém bodě), vrátí číslo plochy, jinak undefined a body se kontrolují jednotlivě.
 * Úsudek je opatrný: obdélník, ve kterém by mohl být kterýkoli bod vyloučen, rychlý není.
 */
export function cellObstacles(manager, x0, z0, size = CELL, margin = OPEN_MARGIN) {
  const w = manager.world,
    ax = x0 - margin,
    az = z0 - margin,
    bx = x0 + size + margin,
    bz = z0 + size + margin;
  // Zkušební svět bez prostorových indexů jde plnou kontrolou.
  if (!w.segCellStart || !w.mask) return null;
  const hits = (x0, z0, x1, z1) => x1 >= ax && x0 <= bx && z1 >= az && z0 <= bz;
  // Dlaždice, do kterých buňka zasahuje (nejvýš čtyři).
  const tiles = new Set();
  for (const x of [ax, bx])
    for (const z of [az, bz]) {
      const ci = w.chunkIndex(x, z);
      if (ci < 0) return null;
      tiles.add(ci);
    }
  const boxes = [],
    segments = [];
  // Travnaté plochy seřazené podle čísla. Body berou poslední plochu, která je obsahuje (findLast).
  const L = w.l,
    ids = new Set();
  for (const ci of tiles) for (const id of manager.landIndex.polys[ci] ?? []) if (density.has(L.cls[id])) ids.add(id);
  const areas = [];
  for (const id of [...ids].sort((p, q) => p - q)) {
    const edges = [];
    for (let rg = L.pRing[id], r1 = L.pRing[id + 1]; rg < r1; rg++) {
      const v0 = L.ringStart[rg],
        v1 = L.ringStart[rg + 1];
      for (let v = v0, j = v1 - 1; v < v1; j = v++) {
        const px = L.vx[j] * 0.1,
          pz = L.vz[j] * 0.1,
          qx = L.vx[v] * 0.1,
          qz = L.vz[v] * 0.1;
        if (!segmentBoxDistance2(px, pz, qx, qz, ax, az, bx, bz)) edges.push(px, pz, qx, qz);
      }
    }
    // Plocha bez okraje v buňce ji obsahuje celou, nebo vůbec.
    areas.push({ id, edges, inside: edges.length ? null : w.landContains(id, (ax + bx) / 2, (az + bz) / 2) });
  }
  // Budovy podle obdélníků v mřížce kolizí.
  const first = w.cellIndex(ax, az),
    last = w.cellIndex(bx, bz);
  for (let row = Math.floor(first / w.gcols); row <= Math.floor(last / w.gcols); row++)
    for (let col = first % w.gcols; col <= last % w.gcols; col++) {
      const c = row * w.gcols + col;
      for (let k = w.bCellStart[c]; k < w.bCellStart[c + 1]; k++) {
        const i = w.bCellItems[k];
        if (hits(w.bMinX[i], w.bMinZ[i], w.bMaxX[i], w.bMaxZ[i]))
          boxes.push(w.bMinX[i], w.bMinZ[i], w.bMaxX[i], w.bMaxZ[i]);
      }
    }
  // Voda: isWater() vylučuje body přes hrubou masku včetně sousedních bodů masky.
  const sx = 1 / w.maskSX,
    sz = 1 / w.maskSZ;
  for (
    let mz = Math.max(0, Math.floor((az - w.minZ) * w.maskSZ) - 1);
    mz <= Math.min(w.maskS - 1, Math.floor((bz - w.minZ) * w.maskSZ) + 1);
    mz++
  )
    for (
      let mx = Math.max(0, Math.floor((ax - w.minX) * w.maskSX) - 1);
      mx <= Math.min(w.maskS - 1, Math.floor((bx - w.minX) * w.maskSX) + 1);
      mx++
    )
      if (w.mask[mz * w.maskS + mx] & 4) {
        const px = w.minX + mx * sx,
          pz = w.minZ + mz * sz;
        boxes.push(px - sx, pz - sz, px + 2 * sx, pz + 2 * sz);
      }
  // Zaoblené rohy křižovatek podle jejich obdélníků.
  for (let gz = Math.floor((az - 1) / 32); gz <= Math.floor((bz + 1) / 32); gz++)
    for (let gx = Math.floor((ax - 1) / 32); gx <= Math.floor((bx + 1) / 32); gx++)
      for (const corner of w._cornerCells?.get(gx * 131072 + gz) ?? []) {
        const [cx0, cz0, cx1, cz1] = corner.box;
        if (hits(cx0 - 1, cz0 - 1, cx1 + 1, cz1 + 1)) boxes.push(cx0 - 1, cz0 - 1, cx1 + 1, cz1 + 1);
      }
  // Silnice a cesty všech tříd v libovolné výšce (i mosty) se šířkou jako v onCarriageway().
  const widths = manager.pathWidths ?? w.r.w;
  const range = Math.max(w.maxRoadHalfWidth, manager.pathWidths?.maxHalf ?? 0) + TRODDEN_EDGE;
  const minCol = Math.max(0, Math.floor((ax - range - w.minX) / COLL_CELL)),
    maxCol = Math.min(w.gcols - 1, Math.floor((bx + range - w.minX) / COLL_CELL)),
    minRow = Math.max(0, Math.floor((az - range - w.minZ) / COLL_CELL)),
    maxRow = Math.min(w.grows - 1, Math.floor((bz + range - w.minZ) / COLL_CELL));
  for (let row = minRow; row <= maxRow; row++)
    for (let col = minCol; col <= maxCol; col++) {
      const cell = row * w.gcols + col;
      for (let j = w.segCellStart[cell]; j < w.segCellStart[cell + 1]; j++) {
        const k = w.segCellItems[j],
          road = w.roadOfPt[k];
        if (w.r.cls[road] > 99) continue;
        segments.push(w.rpx[k], w.rpz[k], w.rpx[k + 1], w.rpz[k + 1], widths[road] / 2 + TRODDEN_EDGE);
      }
    }
  // Nádrže a vycházkové cesty Smetanových sadů.
  if (w.sady) {
    const park = (sadyCache ??= sadyObstacles(TRODDEN_EDGE));
    for (const box of park.boxes) if (hits(...box)) boxes.push(...box);
    for (const segment of park.segments) segments.push(...segment);
  }
  // Jen úseky v dosahu buňky.
  const near = [];
  for (let k = 0; k < segments.length; k += 5) {
    const reach = segments[k + 4];
    if (
      segmentBoxDistance2(segments[k], segments[k + 1], segments[k + 2], segments[k + 3], ax, az, bx, bz) <=
      reach * reach
    )
      near.push(segments[k], segments[k + 1], segments[k + 2], segments[k + 3], reach * reach);
  }
  return {
    area(x0, z0, x1, z1) {
      x0 -= margin;
      z0 -= margin;
      x1 += margin;
      z1 += margin;
      for (let k = 0; k < boxes.length; k += 4)
        if (boxes[k + 2] >= x0 && boxes[k] <= x1 && boxes[k + 3] >= z0 && boxes[k + 1] <= z1) return undefined;
      for (let k = 0; k < near.length; k += 5)
        if (segmentBoxDistance2(near[k], near[k + 1], near[k + 2], near[k + 3], x0, z0, x1, z1) <= near[k + 4])
          return undefined;
      let found;
      for (const { id, edges, inside } of areas) {
        for (let k = 0; k < edges.length; k += 4)
          if (!segmentBoxDistance2(edges[k], edges[k + 1], edges[k + 2], edges[k + 3], x0, z0, x1, z1))
            return undefined;
        if (inside ?? w.landContains(id, (x0 + x1) / 2, (z0 + z1) / 2)) found = id;
      }
      return found;
    },
  };
}
let sadyCache;

/** Zda celá buňka 16 m jde rychlou cestou: číslo travnaté plochy, nebo undefined. */
export function openCellArea(manager, x0, z0, size = CELL) {
  return cellObstacles(manager, x0, z0, size)?.area(x0, z0, x0 + size, z0 + size);
}

/**
 * Trsy jedné buňky 16 m: pole x, y, z, měřítko po čtveřicích. options.fast = false vynutí
 * kontrolu každého bodu (zkouška shody s rychlou cestou).
 */
export function grassPatch(manager, cx, cz, bitmap, { fast = true, ring = GRASS_RINGS.far } = {}) {
  const { side, salt } = ring;
  const w = manager.world,
    x0 = cx * CELL,
    z0 = cz * CELL,
    result = [];
  // Rychlá cesta po čtvercích OPEN_BLOCK: číslo plochy nebo undefined (plná kontrola bodů).
  const obstacles = fast ? cellObstacles(manager, x0, z0) : null,
    blocks = CELL / OPEN_BLOCK,
    open = new Array(blocks * blocks);
  if (obstacles)
    for (let b = 0; b < blocks; b++)
      for (let a = 0; a < blocks; a++) {
        const bx = x0 + a * OPEN_BLOCK,
          bz = z0 + b * OPEN_BLOCK;
        open[b * blocks + a] = obstacles.area(bx, bz, bx + OPEN_BLOCK, bz + OPEN_BLOCK);
      }
  // Dlaždice mají počátek nezávislý na mřížce porostu. Buňka může přesahovat na sousední.
  const vegetation = new Map(),
    urban = new Map();
  for (let j = 0; j < side; j++)
    for (let i = 0; i < side; i++) {
      const key = (cx * side + i) * 8191 + cz * side + j;
      const x = x0 + ((i + 0.15 + 0.7 * hash(key, salt + 1)) * CELL) / side,
        z = z0 + ((j + 0.15 + 0.7 * hash(key, salt + 2)) * CELL) / side;
      const ci = w.chunkIndex(x, z);
      const fastArea = open[Math.floor((z - z0) / OPEN_BLOCK) * blocks + Math.floor((x - x0) / OPEN_BLOCK)];
      let area = fastArea,
        cover = 1;
      if (fastArea === undefined) {
        if (ci < 0 || (w.sady && inParkFountain(x, z))) continue;
        if (!vegetation.has(ci))
          vegetation.set(
            ci,
            (manager.landIndex.polys[ci] ?? []).filter((id) => density.has(w.l.cls[id])),
          );
        area = vegetation.get(ci).findLast((id) => w.landContains(id, x, z));
        // E112: v zástavbě se trsy sázejí jen na zeleni podle ortofota (park nebo louka v ní mají přednost).
        if (area === undefined && manager.greenery && manager.orthophotoEnabled) {
          if (!urban.has(ci))
            urban.set(
              ci,
              (manager.landIndex.polys[ci] ?? []).filter((id) => GREEN_COVER_LAND.has(w.l.cls[id])),
            );
          area = urban.get(ci).findLast((id) => w.landContains(id, x, z));
          cover = area === undefined ? 0 : manager.groundCover(x, z) / 255;
          if (!cover) continue;
        }
        if (area === undefined || w.isWater(x, z) || w.buildingAt(x, z) >= 0) continue;
      }
      let green = 1;
      // V zástavbě už zeleň určila maska; náhled ortofota ji nenásobí podruhé.
      const block = density.has(w.l.cls[area]) ? bitmap(x, z, ci) : null;
      if (block) {
        const bx = Math.floor((x - w.minX) / (4 * CHUNK)),
          bz = Math.floor((z - w.minZ) / (4 * CHUNK));
        const px = Math.floor((x - w.minX - bx * 4 * CHUNK) / 8),
          pz = Math.floor((z - w.minZ - bz * 4 * CHUNK) / 8);
        const offset = (pz * 128 + px) * 4,
          rgb = thumbnail(block);
        green = grassGreenness(rgb[offset], rgb[offset + 1], rgb[offset + 2]);
      }
      if (hash(key, salt + 3) > (ring.density.get(w.l.cls[area]) ?? ring.urban * cover) * green) continue;
      const y = w.heightAt(x, z);
      if (fastArea === undefined) {
        // S ostrými pěšinami (E109) platí jejich šířka podle mapy a trs stojí aspoň za sešlapaným okrajem.
        if (w.onCarriageway(x, z, y, TRODDEN_EDGE, 99, undefined, manager.pathWidths)) continue;
        if (manager.pathWidths && w.sady && onSadyWalk(x, z, TRODDEN_EDGE)) continue;
      }
      result.push(x, y, z, 0.68 + 0.58 * hash(key, salt + 4));
    }
  return result;
}

export class Grass {
  constructor(manager, radius) {
    this.manager = manager;
    this.radius = radius;
    this.cells = new Map();
    this.queue = [];
    this.center = '';
    const geo = new THREE.InstancedBufferGeometry();
    // Čtyři stébla trsu se sklánějí různými směry. Pata zůstává v zemi.
    geo.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(
        [
          -0.15, 0, -0.05, -0.09, 0, -0.08, -0.23, 0.32, -0.13, 0.08, 0, 0.02, 0.14, 0, -0.01, 0.18, 0.26, 0.07, 0, 0,
          0.13, 0.05, 0, 0.14, 0.01, 0.38, 0.22, -0.02, 0, -0.14, 0.03, 0, -0.15, 0.05, 0.25, -0.23,
        ],
        3,
      ),
    );
    geo.computeVertexNormals();
    const capacity = (2 * Math.ceil(radius / CELL) + 3) ** 2 * SIDE ** 2;
    this.roots = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('grassRoot', this.roots);
    geo.instanceCount = 0;
    const root = attribute('grassRoot', 'vec4'),
      local = positionGeometry,
      tip = local.y;
    const fade = smoothstep(radius - 6, radius, cameraPosition.sub(root.xyz).length()).oneMinus();
    const angle = root.w.mul(9),
      cs = angle.cos(),
      sn = angle.sin();
    const pos = vec3(local.x.mul(cs).add(local.z.mul(sn)), tip, local.z.mul(cs).sub(local.x.mul(sn)));
    const wave = root.x.mul(0.45).add(root.z.mul(0.31), env.time.mul(1.8)).sin().mul(tip.pow2());
    const material = makeSurfaceMaterial(SURFACE.grass, {
      side: THREE.DoubleSide,
      positionNode: root.xyz.add(pos.add(vec3(wave, 0, wave.mul(0.27))).mul(root.w, fade)),
      colorNode: mix(
        mix(vec3(0.055, 0.103, 0.023), vec3(0.25, 0.38, 0.095), tip.mul(2.3).min(1)),
        vec3(0.76, 0.82, 0.87),
        snowDepth.mul(tip),
      ),
    });
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.receiveShadow = true;
    manager.scene.add(this.mesh);
  }
  update(x, z, y, budget) {
    const manager = this.manager,
      w = manager.world;
    if (y !== undefined && y - w.heightAt(x, z) > this.radius) {
      this.mesh.visible = false;
      return;
    }
    const cx = Math.floor(x / CELL),
      cz = Math.floor(z / CELL),
      range = Math.ceil(this.radius / CELL);
    const marker = [cx, cz, manager.orthophotoEnabled, manager.orthophoto?.revision].join('/');
    let changed = false;
    if (marker !== this.center) {
      this.center = marker;
      const wanted = new Set(),
        queue = [];
      for (let b = cz - range; b <= cz + range; b++)
        for (let a = cx - range; a <= cx + range; a++) {
          const dx = a - cx,
            dz = b - cz;
          if (Math.hypot(Math.max(0, Math.abs(dx) - 1) * CELL, Math.max(0, Math.abs(dz) - 1) * CELL) > this.radius)
            continue;
          const key = a + ',' + b;
          wanted.add(key);
          const photos = [];
          for (const px of [a * CELL, (a + 1) * CELL - 0.001])
            for (const pz of [b * CELL, (b + 1) * CELL - 0.001]) photos.push(this.photo(px, pz));
          const old = this.cells.get(key);
          if (!old || photos.some((p, i) => p !== old.photos[i]))
            queue.push({ a, b, key, photos, priority: dx * dx + dz * dz });
        }
      for (const key of this.cells.keys())
        if (!wanted.has(key)) {
          this.cells.delete(key);
          changed = true;
        }
      this.queue = queue.sort((a, b) => a.priority - b.priority);
    }
    for (let n = 0; n < Math.min(4, budget) && this.queue.length; n++) {
      const cell = this.queue.shift();
      this.cells.set(cell.key, {
        photos: cell.photos,
        data: grassPatch(manager, cell.a, cell.b, (px, pz) => this.photo(px, pz)),
      });
      changed = true;
    }
    if (changed) {
      let index = 0;
      for (const { data } of this.cells.values()) {
        this.roots.array.set(data, index);
        index += data.length;
      }
      this.roots.needsUpdate = true;
      this.mesh.geometry.instanceCount = index / 4;
    }
    this.mesh.visible = this.mesh.geometry.instanceCount > 0;
  }
  photo(x, z) {
    const m = this.manager,
      w = m.world;
    if (!m.orthophotoEnabled) return null;
    return (
      m.orthophoto?.cache.get(Math.floor((x - w.minX) / (4 * CHUNK)) + '_' + Math.floor((z - w.minZ) / (4 * CHUNK))) ??
      null
    );
  }
  dispose() {
    this.mesh.removeFromParent();
    this.mesh.material.dispose();
    this.mesh.geometry.dispose();
    this.cells.clear();
  }
}
