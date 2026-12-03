import { buildingOccluder } from '../game/camera-occlusion.js';
import { buildingLayers } from './facade-surfaces.js';
import * as THREE from 'three/webgpu';
import { hash } from './hash.js';
import { Earcut } from 'three/src/extras/Earcut.js';
import { BK, BF, QUALITY } from '../config.js';
import { SURFACE } from './material-table.js';
import { FORGE } from './mill.js';

export const _c = new THREE.Color();

export function lin(hex) {
  _c.setHex(hex);
  return [_c.r, _c.g, _c.b];
}

export function pick(arr, r) {
  return arr[Math.min(arr.length - 1, Math.floor(r * arr.length))];
}

// ---------------------------------------------------------------- barvy ----
const PAL = {
  house: [0xe8dcc0, 0xf0e6cf, 0xe6d3a8, 0xd9c7a3, 0xe9cfb5, 0xdfe3d0, 0xf2efe6, 0xd6dbe0, 0xe7c9a9, 0xcfd8c2].map(lin),
  houseRoof: [0x9c4a36, 0x8a3f2f, 0xa5553c, 0x6f4a3c, 0x55504e, 0x7c3b30, 0x4a4a4f].map(lin),
  tenement: [
    0xe3cf9b, 0xd9b98a, 0xe6d9b8, 0xcfd6c0, 0xe4c4a8, 0xd8c9b0, 0xc9d0d6, 0xe8dfc8, 0xd3b89c, 0xbfc9b3, 0xe0b9a0,
  ].map(lin),
  historic: [0xf0d98a, 0xe9b98f, 0xcfe0b8, 0xf2e3b5, 0xe8c9c0, 0xd9e2e8, 0xf0c780, 0xe6d5a9, 0xd4c2a1, 0xb9d0c0].map(
    lin,
  ),
  panel: [0xd9d6cc, 0xe3dcc5, 0xd0d8dc, 0xe6d6b8, 0xcfd9c4, 0xe2c9b3, 0xc8ccd0, 0xead9a8, 0xd8e0e6].map(lin),
  commercial: [0xdfe3e6, 0xcbd3d9, 0xe9e6de, 0xb9c6d1, 0xd9d2c4].map(lin),
  industrial: [0xa9b0b5, 0x9aa3a8, 0xb9b4a6, 0x8f9aa3, 0xc2c5c2, 0xa39d90].map(lin),
  civic: [0xe6d8b5, 0xddcfae, 0xe9e0c9, 0xd6c6a3, 0xe3d3bd].map(lin),
  garage: [0xb8b2a5, 0xa9a59c, 0xc4bdb0, 0x9d978c, 0xb0a48f].map(lin),
  flatRoof: [0x5d6166, 0x6a6e73, 0x54585c, 0x73777a, 0x676260].map(lin),
  lightRoof: [0xa7acb0, 0xb7bbbd, 0x9aa0a4, 0xc0c2bf].map(lin),
  stone: [0xb9ad98, 0xc4b8a2, 0xaaa08e].map(lin),
  copper: lin(0x5f8f7b),
};

const PLZEN = {
  // Obvod × druh zástavby. Zachovává barvy, které jsou uvedené přímo u budovy v OSM.
  stucco: [
    [0xcfc8b3, 0xe1d9c8, 0xd2c2a7, 0xd9d6cb], // sever
    [0xe0caaf, 0xd7c7a6, 0xdfd3bd, 0xd2c5b6], // Slovany
    [0xe5d4b5, 0xd4bca2, 0xdbd3bf, 0xd3cbbb], // střed a západ
    [0xddd0b6, 0xcaad94, 0xd5c6b5, 0xd5d6c7], // Doubravka
    [0xe4d4b5, 0xded5c4, 0xd8c5a8, 0xd0cbbb], // okrajové obvody
  ].map((zone) => zone.map(lin)),
  estates: [0xd0cfbf, 0xc7c6b4, 0xdad2bf, 0xd3c7b1, 0xc4c7c2, 0xd6d1c7].map(lin),
  brick: [0x9b6452, 0xaa7f67, 0xa06f63, 0x987764].map(lin),
  metal: [0x818985, 0x899497, 0x9fa39d, 0x8f8e86].map(lin),
  tiles: [0x804f43, 0x8c4e3a, 0x98624c, 0x685754, 0x9b6754, 0x6d5551].map(lin),
};

/** Vzhled budovy: barva zdi a střechy, styl oken, rozteč oken a výška patra. */
function styleFor(world, i, district) {
  const B = world.b;
  const kind = B.kind[i];
  // výška zdí (bez šikmé střechy) – podle ní se pozná panelák od činžáku
  const h = world.bWall[i] - world.bGround[i];
  const r = hash(i),
    r2 = hash(i, 1),
    r3 = hash(i, 2);
  const cx = (world.bMinX[i] + world.bMaxX[i]) / 2,
    cz = (world.bMinZ[i] + world.bMaxZ[i]) / 2;
  const footprint = (world.bMaxX[i] - world.bMinX[i]) * (world.bMaxZ[i] - world.bMinZ[i]);
  const dist = Math.hypot(cx, cz);
  let wall,
    roof,
    style = 1,
    bay = 3.0,
    floorH = 3.0;
  switch (kind) {
    case BK.GARAGE:
      wall = pick(PAL.garage, r);
      roof = pick(PAL.flatRoof, r2);
      style = 0;
      break;
    case BK.ROOF:
      wall = pick(PAL.lightRoof, r);
      roof = pick(PAL.lightRoof, r2);
      style = 0;
      break;
    case BK.INDUSTRIAL:
    case BK.FARM:
      wall = pick(PAL.industrial, r);
      roof = pick(PAL.lightRoof, r2);
      style = h > 5 ? 5 : 0;
      bay = 5.5;
      floorH = Math.max(4, h);
      break;
    case BK.COMMERCIAL:
    case BK.TRANSPORT:
      wall = pick(PAL.commercial, r);
      roof = pick(PAL.flatRoof, r2);
      style = 4;
      bay = 4;
      floorH = 3.6;
      break;
    case BK.CIVIC:
      wall = pick(PAL.civic, r);
      roof = h < 22 && r3 < 0.5 ? pick(PAL.houseRoof, r2) : pick(PAL.flatRoof, r2);
      style = 3;
      bay = 3.2;
      floorH = 3.8;
      break;
    case BK.RELIGIOUS:
      wall = pick(PAL.stone, r);
      roof = r2 < 0.4 ? PAL.copper : pick(PAL.houseRoof, r2);
      style = 6;
      bay = 5.5;
      floorH = Math.max(7, Math.min(h, 18));
      break;
    case BK.TOWER:
      wall = pick(PAL.stone, r);
      roof = pick(PAL.flatRoof, r2);
      style = 0;
      break;
    default: {
      const low = h < 11.5 && footprint < 700;
      if (kind === BK.HOUSE || (kind === BK.GENERIC && low)) {
        if (footprint < 45 && h < 4.2) {
          wall = pick(PAL.garage, r);
          roof = pick(PAL.flatRoof, r2);
          style = 0;
          break;
        }
        wall = pick(PAL.house, r);
        roof = pick(PAL.houseRoof, r2);
        style = 1;
        bay = 3.4;
        floorH = 2.9;
      } else if (h >= 21 || (kind === BK.APARTMENTS && h >= 15)) {
        wall = pick(PAL.panel, r);
        roof = pick(PAL.flatRoof, r2);
        style = 2;
        bay = 3.0;
        floorH = 2.8;
      } else if (dist < 430) {
        wall = pick(PAL.historic, r);
        roof = pick(PAL.houseRoof, r2 * 0.6);
        style = 3;
        bay = 2.5;
        floorH = 3.6;
      } else {
        wall = pick(PAL.tenement, r);
        roof = dist < 2300 && r3 < 0.7 ? pick(PAL.houseRoof, r2) : pick(PAL.flatRoof, r2);
        style = dist < 2300 ? 3 : 1;
        bay = 2.7;
        floorH = 3.3;
      }
    }
  }
  if (Math.hypot(cx - (FORGE.x - 39.5), cz - (FORGE.z + 13.3)) < 105 && (kind === BK.HOUSE || kind === BK.GENERIC)) {
    wall = pick(PAL.house, r * 0.6);
    roof = pick(PAL.houseRoof, 0.27 + r2 * 0.72);
    if (h < 4.5 && footprint < 85) {
      wall = lin(0x82705e);
      style = 0;
    }
  }
  if (district) {
    const historic = dist < 1800 || (district === 2 && dist < 2900);
    if (kind === BK.INDUSTRIAL || kind === BK.FARM) {
      wall = pick(r < 0.36 ? PLZEN.brick : PLZEN.metal, r2);
      roof = pick(PLZEN.metal, r3);
    } else if (style === 2) {
      wall = pick(PLZEN.estates, r);
    } else if (style === 1 || style === 3) {
      wall = pick(PLZEN.stucco[Math.min(district, 5) - 1], r);
      if (B.flags[i] & (BF.GABLE | BF.RIDGE | BF.INSET | BF.PYRAMID)) roof = pick(PLZEN.tiles, r2);
      else if (dist >= 430) roof = pick(PAL.flatRoof, r2);
      if (style === 3 && !historic && kind !== BK.CIVIC) {
        style = 1;
        floorH = 3.05;
      }
    }
  }
  let wallSurface = SURFACE.plaster;
  if (style === 2) wallSurface = SURFACE.panel;
  else if (kind === BK.RELIGIOUS || kind === BK.TOWER) wallSurface = SURFACE.stone;
  else if (PLZEN.brick.includes(wall)) wallSurface = SURFACE.brick;
  else if (PLZEN.metal.includes(wall)) wallSurface = SURFACE.sheet;
  else if (kind === BK.INDUSTRIAL || kind === BK.FARM || kind === BK.GARAGE) wallSurface = SURFACE.concrete;
  let roofSurface = SURFACE.tile;
  if (roof === PAL.copper) roofSurface = SURFACE.copper;
  else if (PAL.flatRoof.includes(roof)) roofSurface = SURFACE.felt;
  else if (PAL.lightRoof.includes(roof) || PLZEN.metal.includes(roof)) roofSurface = SURFACE.sheet;
  const col = B.colour[i];
  if (col) {
    _c.setHex(col & 0xffffff);
    wall = [_c.r, _c.g, _c.b];
  }
  const rcol = B.roofColour ? B.roofColour[i] : 0;
  if (rcol) {
    _c.setHex(rcol & 0xffffff);
    roof = [_c.r, _c.g, _c.b];
  }
  if (world.bory?.historic.has(i)) {
    const lightDrum = i === world.bory.drum || i === world.bory.chapel;
    wall = lin(lightDrum ? 0xe8d4ab : 0xe3ab60);
    roof = lin(i === world.bory.gate || i === world.bory.chapel ? 0x536d60 : 0x535652);
    roofSurface = SURFACE.sheet;
    wallSurface = SURFACE.plaster;
    style = 3;
    bay = 3.65;
    floorH = 4.6;
  }
  // jemná odchylka jasu, ať nejsou sousední domy stejné
  const k = 0.9 + r3 * 0.18;
  const layers = buildingLayers(style, district, wallSurface, roofSurface, rcol, world.buildingMaterials?.get(i));
  return {
    ...layers,
    wall: [wall[0] * k, wall[1] * k, wall[2] * k],
    roof,
    wallSurface,
    roofSurface,
    style,
    bay,
    floorH,
  };
}

// ------------------------------------------------------------ pomocníci ----
class Buf {
  constructor() {
    this.p = [];
    this.n = [];
    this.c = [];
    this.w = [];
    this.s = [];
    this.layers = [];
    this.i = [];
    this.vc = 0;
  }
  v(x, y, z, nx, ny, nz, col, k, wu, wv, ws) {
    this.p.push(x, y, z);
    this.n.push(nx * 127, ny * 127, nz * 127);
    this.c.push(col[0] * k * 255, col[1] * k * 255, col[2] * k * 255);
    this.w.push(wu, wv, ws);
    if (QUALITY.heritageDetail) this.layers.push(this.layer);
    this.s.push(Math.round(this.surface.roughness * 255), Math.round(this.surface.metalness * 255));
    return this.vc++;
  }
  tri(a, b, c) {
    this.i.push(a, b, c);
  }
  /** Trojúhelník s automatickou orientací podle očekávané normály. */
  face(ax, ay, az, bx, by, bz, cx, cy, cz, ex, ey, ez, col, k) {
    let nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
    let ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
    let nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l;
    ny /= l;
    nz /= l;
    const flip = nx * ex + ny * ey + nz * ez < 0;
    if (flip) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    const a = this.v(ax, ay, az, nx, ny, nz, col, k, 0, 0, 0);
    const b = this.v(bx, by, bz, nx, ny, nz, col, k, 0, 0, 0);
    const c = this.v(cx, cy, cz, nx, ny, nz, col, k, 0, 0, 0);
    if (flip) this.tri(a, c, b);
    else this.tri(a, b, c);
  }
  geometry() {
    if (!this.vc) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(this.n), 3, true));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.c.map((v) => Math.min(255, v))), 3, true));
    g.setAttribute('aWin', new THREE.BufferAttribute(new Float32Array(this.w), 3));
    g.setAttribute('aSurface', new THREE.BufferAttribute(new Uint8Array(this.s), 2, true));
    if (this.layers.length) {
      const layers = new THREE.Uint8BufferAttribute(this.layers, 1);
      layers.gpuType = THREE.IntType;
      g.setAttribute('buildingLayer', layers);
    }
    g.setIndex(
      this.vc > 65535
        ? new THREE.BufferAttribute(new Uint32Array(this.i), 1)
        : new THREE.BufferAttribute(new Uint16Array(this.i), 1),
    );
    g.computeBoundingSphere();
    return g;
  }
}

export class DecalBuf {
  constructor() {
    this.p = [];
    this.c = [];
    this.i = [];
    this.vc = 0;
  }
  v(x, y, z, col) {
    this.p.push(x, y, z);
    this.c.push(col[0] * 255, col[1] * 255, col[2] * 255);
    return this.vc++;
  }
  quad(a, b, c, d) {
    this.i.push(a, b, c, a, c, d);
  }
  /** Kruhová výplň (spoje a konce pásů); yFn(x, z) vrací výšku bodu. */
  disc(x, z, r, col, yFn, seg = 8, road, along = 0, nx = 0, nz = 0) {
    const c0 = this.v(x, yFn(x, z), z, col, along, 0, road);
    let first = -1,
      prev = -1;
    for (let s = 0; s < seg; s++) {
      const a = (s / seg) * Math.PI * 2;
      const vx = x + Math.cos(a) * r,
        vz = z + Math.sin(a) * r;
      const dx = vx - x,
        dz = vz - z;
      const v = this.v(vx, yFn(vx, vz), vz, col, along + dx * nz - dz * nx, dx * nx + dz * nz, road);
      if (s === 0) first = v;
      else this.i.push(c0, v, prev);
      prev = v;
    }
    this.i.push(c0, first, prev);
  }
  geometry() {
    if (!this.vc) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(this.c), 3, true));
    g.setIndex(
      this.vc > 65535
        ? new THREE.BufferAttribute(new Uint32Array(this.i), 1)
        : new THREE.BufferAttribute(new Uint16Array(this.i), 1),
    );
    g.computeBoundingSphere();
    return g;
  }
}

// Stejné trojúhelníky jako běžný povrch. Metrické souřadnice přidává pouze podrobná předvolba.
export class RoadBuf extends DecalBuf {
  constructor() {
    super();
    this.meters = [];
    this.layout = [];
  }
  v(x, y, z, col, along = 0, across = 0, road) {
    this.meters.push(along, across);
    this.layout.push(road?.lane ?? 1, road?.width ?? 0, road?.wear ?? 0);
    return super.v(x, y, z, col);
  }
  geometry() {
    const geometry = super.geometry();
    if (geometry) {
      geometry.setAttribute('roadMeters', new THREE.Float32BufferAttribute(this.meters, 2));
      geometry.setAttribute('roadLayout', new THREE.Float32BufferAttribute(this.layout, 3));
    }
    return geometry;
  }
}

// --------------------------------------------------------------- budovy ----
/** Obrys odsazený dovnitř o d metrů (pro šikmé střechy). Vrací pole [x, z, …], nebo null, když to nejde. */
function insetRing(vx, vz, s, n, d) {
  for (let attempt = 0; attempt < 3; attempt++, d *= 0.6) {
    if (d < 0.7) break;
    const out = new Array(n * 2);
    for (let i = 0; i < n; i++) {
      const p = s + ((i + n - 1) % n),
        c = s + i,
        q = s + ((i + 1) % n);
      let e0x = vx[c] - vx[p],
        e0z = vz[c] - vz[p];
      let e1x = vx[q] - vx[c],
        e1z = vz[q] - vz[c];
      const l0 = Math.hypot(e0x, e0z) || 1,
        l1 = Math.hypot(e1x, e1z) || 1;
      e0x /= l0;
      e0z /= l0;
      e1x /= l1;
      e1z /= l1;
      // normály dovnitř (obrys má kladnou orientaci, ven míří (ez, -ex))
      let mx = -e0z - e1z,
        mz = e0x + e1x;
      const ml = Math.hypot(mx, mz);
      if (ml < 1e-3) {
        mx = -e1z;
        mz = e1x;
      } else {
        mx /= ml;
        mz /= ml;
      }
      const len = d / Math.max(0.42, mx * -e1z + mz * e1x);
      out[i * 2] = vx[c] + mx * len;
      out[i * 2 + 1] = vz[c] + mz * len;
    }
    let ok = true,
      area = 0;
    for (let i = 0; i < n && ok; i++) {
      const j = (i + 1) % n;
      const ox = vx[s + j] - vx[s + i],
        oz = vz[s + j] - vz[s + i];
      const ix = out[j * 2] - out[i * 2],
        iz = out[j * 2 + 1] - out[i * 2 + 1];
      if (ox * ix + oz * iz < -1e-4) ok = false; // hrana se převrátila
      area += out[i * 2] * out[j * 2 + 1] - out[j * 2] * out[i * 2 + 1];
      // odsazený bod musí zůstat uvnitř půdorysu
      const x = out[i * 2],
        z = out[i * 2 + 1];
      let inside = false;
      for (let a = 0, b = n - 1; a < n; b = a++) {
        const z1 = vz[s + b],
          z2 = vz[s + a];
        if (z1 > z !== z2 > z && x < ((vx[s + a] - vx[s + b]) * (z - z1)) / (z2 - z1) + vx[s + b]) inside = !inside;
      }
      if (!inside) ok = false;
    }
    if (ok && area > 3) return out;
  }
  return null;
}

export function buildBuildings(world, list, replaced, district, facadeBuildings, exteriorBuildings) {
  const B = world.b,
    vx = world.bvx,
    vz = world.bvz;
  const buf = new Buf();
  const ranges = [];
  for (const i of list) {
    const flags = B.flags[i];
    if (
      flags & BF.HAS_PARTS ||
      i === world.plagueColumn?.building ||
      i === world.pavilion?.building ||
      replaced.has(i) ||
      facadeBuildings?.has(i) ||
      exteriorBuildings?.has(i)
    )
      continue;
    const start = buf.i.length;
    const st = styleFor(world, i, district);
    const kind = B.kind[i];
    const top = world.bTop[i];
    const gable = (flags & BF.GABLE) !== 0;
    const nOuter0 = B.ringStart[B.bRing[i] + 1] - B.ringStart[B.bRing[i]];
    const ridge =
      ((flags & BF.RIDGE) !== 0 || world.bory?.wings.has(i)) && B.bRing[i + 1] - B.bRing[i] === 1 && nOuter0 >= 3;
    const inset =
      flags & BF.INSET && B.roofInset && B.bRing[i + 1] - B.bRing[i] === 1 && nOuter0 >= 3
        ? insetRing(vx, vz, B.ringStart[B.bRing[i]], nOuter0, B.roofInset[i] * 0.1)
        : null;
    let wallTop = gable || ridge || inset ? world.bWall[i] : top;
    const base = world.bBase[i];
    const r0 = B.bRing[i],
      r1 = B.bRing[i + 1];
    // patra se počítají od průměrné výšky terénu; zeď pod ní (ve svahu) je sokl bez oken
    const ground = kind === BK.ROOF || B.hMin[i] > 0 ? base : world.bGround[i];
    const floors = Math.max(1, Math.round((wallTop - ground) / st.floorH));
    const vBase = ((base - ground) / Math.max(0.5, wallTop - ground)) * floors;
    // zdi
    buf.surface = st.wallSurface;
    buf.layer = st.wallLayer;
    for (let rg = r0; rg < r1; rg++) {
      const v0 = B.ringStart[rg],
        v1 = B.ringStart[rg + 1];
      let j = v1 - 1;
      for (let v = v0; v < v1; j = v++) {
        const x1 = vx[j],
          z1 = vz[j],
          x2 = vx[v],
          z2 = vz[v];
        const dx = x2 - x1,
          dz = z2 - z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.05) continue;
        const nx = dz / len,
          nz = -dx / len;
        let style = st.style,
          nb = 0,
          off = 0;
        if (style && len >= 1.8 && wallTop - ground > 2.2) {
          nb = Math.max(1, Math.round(len / st.bay));
          off = Math.floor(hash(v, 3) * 50) * 4;
          style += 8 * Math.min(floors, 60); // shader potřebuje znát počet pater (římsa pod střechou)
        } else style = 0;
        const a = buf.v(x1, base, z1, nx, 0, nz, st.wall, 0.78, off, vBase, style);
        const b = buf.v(x2, base, z2, nx, 0, nz, st.wall, 0.78, off + nb, vBase, style);
        const c = buf.v(x2, wallTop, z2, nx, 0, nz, st.wall, 1, off + nb, floors, style);
        const d = buf.v(x1, wallTop, z1, nx, 0, nz, st.wall, 1, off, floors, style);
        buf.tri(a, c, b);
        buf.tri(a, d, c);
      }
    }
    // Zaklenutí nad tamburem má vlastní obvodové prstence.
    if (i === world.bory?.drum) continue;
    // střecha
    buf.surface = st.roofSurface;
    buf.layer = st.roofLayer;
    const nOuter = B.ringStart[r0 + 1] - B.ringStart[r0];
    if (gable && nOuter === 4 && r1 - r0 === 1) {
      const s = B.ringStart[r0];
      const X = [vx[s], vx[s + 1], vx[s + 2], vx[s + 3]],
        Z = [vz[s], vz[s + 1], vz[s + 2], vz[s + 3]];
      const l0 = Math.hypot(X[1] - X[0], Z[1] - Z[0]),
        l1 = Math.hypot(X[2] - X[1], Z[2] - Z[1]);
      const o = l0 >= l1 ? 0 : 1; // hřeben rovnoběžně s delší stranou
      const A = o,
        Bq = (o + 1) % 4,
        Cq = (o + 2) % 4,
        D = (o + 3) % 4;
      const m1x = (X[Bq] + X[Cq]) / 2,
        m1z = (Z[Bq] + Z[Cq]) / 2;
      const m2x = (X[D] + X[A]) / 2,
        m2z = (Z[D] + Z[A]) / 2;
      const y = wallTop;
      // dvě střešní roviny
      buf.face(X[A], y, Z[A], X[Bq], y, Z[Bq], m1x, top, m1z, 0, 1, 0, st.roof, 1);
      buf.face(X[A], y, Z[A], m1x, top, m1z, m2x, top, m2z, 0, 1, 0, st.roof, 1);
      buf.face(X[Cq], y, Z[Cq], X[D], y, Z[D], m2x, top, m2z, 0, 1, 0, st.roof, 0.86);
      buf.face(X[Cq], y, Z[Cq], m2x, top, m2z, m1x, top, m1z, 0, 1, 0, st.roof, 0.86);
      // štíty
      buf.surface = st.wallSurface;
      buf.layer = st.wallLayer;
      const cxm = (X[0] + X[1] + X[2] + X[3]) / 4,
        czm = (Z[0] + Z[1] + Z[2] + Z[3]) / 4;
      buf.face(X[Bq], y, Z[Bq], X[Cq], y, Z[Cq], m1x, top, m1z, m1x - cxm, 0, m1z - czm, st.wall, 1);
      buf.face(X[D], y, Z[D], X[A], y, Z[A], m2x, top, m2z, m2x - cxm, 0, m2z - czm, st.wall, 1);
    } else if (ridge) {
      // hřebenová střecha: hřeben v delší ose nejmenšího opsaného obdélníku
      const s = B.ringStart[r0],
        n = nOuter;
      let bestA = 1e18,
        ux = 1,
        uz = 0,
        u0 = 0,
        u1 = 0,
        w0 = 0,
        w1 = 0;
      for (let a = 0; a < n; a++) {
        const b = (a + 1) % n;
        let dx = vx[s + b] - vx[s + a],
          dz = vz[s + b] - vz[s + a];
        const l = Math.hypot(dx, dz);
        if (l < 0.3) continue;
        dx /= l;
        dz /= l;
        let a0 = 1e9,
          a1 = -1e9,
          b0 = 1e9,
          b1 = -1e9;
        for (let q = 0; q < n; q++) {
          const u = vx[s + q] * dx + vz[s + q] * dz,
            w = -vx[s + q] * dz + vz[s + q] * dx;
          if (u < a0) a0 = u;
          if (u > a1) a1 = u;
          if (w < b0) b0 = w;
          if (w > b1) b1 = w;
        }
        const area = (a1 - a0) * (b1 - b0);
        if (area < bestA) {
          bestA = area;
          if (a1 - a0 >= b1 - b0) {
            ux = dx;
            uz = dz;
            u0 = a0;
            u1 = a1;
            w0 = b0;
            w1 = b1;
          } else {
            ux = -dz;
            uz = dx;
            u0 = b0;
            u1 = b1;
            w0 = -a1;
            w1 = -a0;
          }
        }
      }
      const len = u1 - u0,
        wid = w1 - w0;
      const hip = flags & BF.PYRAMID ? 1e9 : flags & BF.NO_HIP ? 0.02 : 0.5;
      const half = Math.max(0, len / 2 - Math.min(len / 2, wid * hip));
      const uc = (u0 + u1) / 2,
        wc = (w0 + w1) / 2;
      const proj = (x, z) => {
        let u = x * ux + z * uz;
        if (u < uc - half) u = uc - half;
        else if (u > uc + half) u = uc + half;
        // zpět do světových souřadnic: bod (u, wc)
        return [u * ux - wc * uz, u * uz + wc * ux];
      };
      const y = wallTop;
      const shade = (nx) => 0.86 + 0.14 * Math.max(0, nx);
      for (let a = 0; a < n; a++) {
        const b = (a + 1) % n;
        const ax = vx[s + a],
          az = vz[s + a],
          bx = vx[s + b],
          bz = vz[s + b];
        const ra = proj(ax, az),
          rb = proj(bx, bz);
        const ex = bz - az,
          ez = -(bx - ax);
        const el = Math.hypot(ex, ez) || 1;
        const k = shade((ex / el) * 0.6 + (ez / el) * 0.4);
        buf.face(ax, y, az, bx, y, bz, rb[0], top, rb[1], (ex / el) * 0.3, 1, (ez / el) * 0.3, st.roof, k);
        if (Math.hypot(ra[0] - rb[0], ra[1] - rb[1]) > 0.05) {
          buf.face(ax, y, az, rb[0], top, rb[1], ra[0], top, ra[1], (ex / el) * 0.3, 1, (ez / el) * 0.3, st.roof, k);
        }
      }
    } else if (inset) {
      // šikmá střecha: od okapu na obvodu stoupá k odsazenému obrysu ve výšce hřebene
      const s = B.ringStart[r0],
        n = nOuter;
      const y = wallTop;
      for (let a = 0; a < n; a++) {
        const b = (a + 1) % n;
        const ax = vx[s + a],
          az = vz[s + a],
          bx = vx[s + b],
          bz = vz[s + b];
        const ex = bz - az,
          ez = -(bx - ax);
        const el = Math.hypot(ex, ez) || 1;
        buf.face(
          ax,
          y,
          az,
          bx,
          y,
          bz,
          inset[b * 2],
          top,
          inset[b * 2 + 1],
          (ex / el) * 0.4,
          1,
          (ez / el) * 0.4,
          st.roof,
          1,
        );
        buf.face(
          ax,
          y,
          az,
          inset[b * 2],
          top,
          inset[b * 2 + 1],
          inset[a * 2],
          top,
          inset[a * 2 + 1],
          (ex / el) * 0.4,
          1,
          (ez / el) * 0.4,
          st.roof,
          1,
        );
      }
      const idx0 = buf.vc;
      for (let a = 0; a < n; a++) buf.v(inset[a * 2], top, inset[a * 2 + 1], 0, 1, 0, st.roof, 0.9, 0, 0, 0);
      const tris = Earcut.triangulate(inset, null, 2);
      for (let t = 0; t < tris.length; t += 3) {
        const a = tris[t],
          b = tris[t + 1],
          c = tris[t + 2];
        const ny =
          (inset[b * 2 + 1] - inset[a * 2 + 1]) * (inset[c * 2] - inset[a * 2]) -
          (inset[b * 2] - inset[a * 2]) * (inset[c * 2 + 1] - inset[a * 2 + 1]);
        if (ny >= 0) buf.tri(idx0 + a, idx0 + b, idx0 + c);
        else buf.tri(idx0 + a, idx0 + c, idx0 + b);
      }
    } else {
      const flat = [];
      const holes = [];
      const idx0 = buf.vc;
      for (let rg = r0; rg < r1; rg++) {
        if (rg > r0) holes.push(flat.length / 2);
        for (let v = B.ringStart[rg], ve = B.ringStart[rg + 1]; v < ve; v++) {
          flat.push(vx[v], vz[v]);
          buf.v(vx[v], top, vz[v], 0, 1, 0, st.roof, 1, 0, 0, 0);
        }
      }
      const tris = Earcut.triangulate(flat, holes, 2);
      for (let t = 0; t < tris.length; t += 3) {
        const a = tris[t],
          b = tris[t + 1],
          c = tris[t + 2];
        const ny =
          (flat[b * 2 + 1] - flat[a * 2 + 1]) * (flat[c * 2] - flat[a * 2]) -
          (flat[b * 2] - flat[a * 2]) * (flat[c * 2 + 1] - flat[a * 2 + 1]);
        if (ny >= 0) buf.tri(idx0 + a, idx0 + b, idx0 + c);
        else buf.tri(idx0 + a, idx0 + c, idx0 + b);
      }
    }
    if (buf.i.length > start) ranges.push({ id: buildingOccluder(i), start, count: buf.i.length - start });
  }
  const geometry = buf.geometry();
  if (geometry && ranges.length) geometry.userData.cameraOcclusion = ranges;
  return geometry;
}
