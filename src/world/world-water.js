import { museumWaterPolygon } from './sady-layout.js';
import { indexWaterCurrents } from './water-current.js';
import { isFountainPool } from './fountain-shapes.js';
import { LC } from '../config.js';
import { shoreLift, SHORE_BACK, SHORE_FADE, SHORE_PLATEAU, SHORE_REACH, SHORE_WATER } from './road-grade.js';

const SHORE_CELL = 32; // mřížka hran břehů pro hledání vody u silnic (m)

const shoreKey = (cx, cz) => (cx + 65536) * 131072 + cz + 65536;

export const waterMethods = {
  // ------------------------------------------------------------ plochy ----
  /** Vodní plochy pro přesný test a hrany jejich břehů po buňkách SHORE_CELL (bez plátna). */
  _initWater(L) {
    this.l = L;
    const n = L.header.count;
    this.lCount = n;
    const water = [],
      shore = new Map();
    for (let i = 0; i < n; i++) {
      if (L.cls[i] !== LC.WATER) continue;
      const r0 = L.pRing[i],
        r1 = L.pRing[i + 1];
      let x0 = 1e9,
        x1 = -1e9,
        z0 = 1e9,
        z1 = -1e9;
      for (let v = L.ringStart[r0], ve = L.ringStart[r0 + 1]; v < ve; v++) {
        const x = L.vx[v] * 0.1,
          z = L.vz[v] * 0.1;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
      if (this.gardenWaterLand && museumWaterPolygon(x0, z0, x1, z1)) {
        this.gardenWaterLand.add(i);
        continue;
      }
      if (this.fountainLand && isFountainPool(x0, z0, x1, z1)) {
        this.fountainLand.add(i);
        continue;
      }
      water.push({ i, x0, x1, z0, z1 });
      for (let r = r0; r < r1; r++) {
        const start = L.ringStart[r],
          end = L.ringStart[r + 1];
        for (let a = end - 1, b = start; b < end; a = b++) {
          const ax = L.vx[a] * 0.1,
            az = L.vz[a] * 0.1,
            bx = L.vx[b] * 0.1,
            bz = L.vz[b] * 0.1;
          for (
            let cz = Math.floor(Math.min(az, bz) / SHORE_CELL);
            cz <= Math.floor(Math.max(az, bz) / SHORE_CELL);
            cz++
          ) {
            for (
              let cx = Math.floor(Math.min(ax, bx) / SHORE_CELL);
              cx <= Math.floor(Math.max(ax, bx) / SHORE_CELL);
              cx++
            ) {
              const key = shoreKey(cx, cz);
              if (!shore.has(key)) shore.set(key, []);
              shore.get(key).push(ax, az, bx, bz, i);
            }
          }
        }
      }
    }
    this.water = water;
    this.shoreCells = shore;
    this.waterCurrents = this.improvedWater ? indexWaterCurrents(L) : null;
  },

  /** Nejbližší bod břehové čáry do vzdálenosti reach: [x, z, vzdálenost], nebo null. */
  nearestShore(x, z, reach, area = -1) {
    const cells = this.shoreCells;
    if (!cells?.size) return null;
    let best = reach * reach,
      bx = NaN,
      bz = NaN;
    for (let cz = Math.floor((z - reach) / SHORE_CELL); cz <= Math.floor((z + reach) / SHORE_CELL); cz++) {
      for (let cx = Math.floor((x - reach) / SHORE_CELL); cx <= Math.floor((x + reach) / SHORE_CELL); cx++) {
        const list = cells.get(shoreKey(cx, cz));
        if (!list) continue;
        for (let k = 0; k < list.length; k += 5) {
          if (area >= 0 && list[k + 4] !== area) continue;
          const ax = list[k],
            az = list[k + 1],
            ex = list[k + 2] - ax,
            ez = list[k + 3] - az,
            l2 = ex * ex + ez * ez;
          const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2)) : 0;
          const d2 = (ax + ex * t - x) ** 2 + (az + ez * t - z) ** 2;
          if (d2 < best) {
            best = d2;
            bx = ax + ex * t;
            bz = az + ez * t;
          }
        }
      }
    }
    return bx === bx ? [bx, bz, Math.sqrt(best)] : null;
  },

  /** Leží bod ve vodní ploše? Přesný test bez hrubé masky. */
  inWaterArea(x, z) {
    return this.waterAreaAt(x, z) >= 0;
  },

  waterAreaAt(x, z) {
    for (const w of this.water ?? []) {
      if (x < w.x0 || x > w.x1 || z < w.z0 || z > w.z1) continue;
      if (this.landContains(w.i, x, z)) return w.i;
    }
    return -1;
  },

  /**
   * O kolik zvednout profil silnice road v bodě (x, z) s normálou (nx, nz), když vede podél břehu
   * a výškový model do ní rozmazal nábřežní zeď (viz shoreLift). Voda musí ležet z boku silnice
   * nejvýš SHORE_WATER za okrajem vozovky, dál se zvednutí plynule ztrácí.
   */
  shoreLiftAt(road, x, z, nx, nz) {
    const hw = this.r.w[road] / 2,
      range = hw + SHORE_WATER + SHORE_FADE;
    // Většina silnic k vodě nevede: rychlé vyřazení celé silnice podle buněk s hranami břehu.
    const near = (this._shoreRoads ??= new Uint8Array(this.rCount));
    if (!near[road]) {
      near[road] = 1;
      for (let k = this.rOff[road]; k + 1 < this.rOff[road + 1] && near[road] === 1; k++) {
        const ax = this.rpx[k],
          az = this.rpz[k],
          bx = this.rpx[k + 1],
          bz = this.rpz[k + 1];
        for (
          let cz = Math.floor((Math.min(az, bz) - range) / SHORE_CELL);
          cz <= Math.floor((Math.max(az, bz) + range) / SHORE_CELL);
          cz++
        ) {
          for (
            let cx = Math.floor((Math.min(ax, bx) - range) / SHORE_CELL);
            cx <= Math.floor((Math.max(ax, bx) + range) / SHORE_CELL);
            cx++
          ) {
            if (this.shoreCells.has(shoreKey(cx, cz))) {
              near[road] = 2;
              break;
            }
          }
          if (near[road] === 2) break;
        }
      }
    }
    if (near[road] === 1) return 0;
    const shore = this.nearestShore(x, z, range);
    if (!shore || shore[2] < 0.1) return 0;
    const ux = (x - shore[0]) / shore[2],
      uz = (z - shore[1]) / shore[2];
    const side = ux * nx + uz * nz;
    const across = Math.abs(side);
    if (across <= 0.5) return 0;
    const reach = hw + SHORE_REACH,
      n = SHORE_BACK + Math.round(reach) + SHORE_PLATEAU;
    const land = (this._shoreLand ??= []);
    land.length = n + 1;
    const sx = Math.sign(side) * nx,
      sz = Math.sign(side) * nz;
    for (let i = 0; i <= n; i++) land[i] = this.terrainHeightAt(x + sx * (i - SHORE_BACK), z + sz * (i - SHORE_BACK));
    const lift = shoreLift(land, reach);
    if (!lift || this.inWaterArea(x, z)) return 0;
    const lateral = Math.min(1, (across - 0.5) / 0.2),
      far = Math.max(0, Math.min(1, (shore[2] - hw - SHORE_WATER) / SHORE_FADE));
    return lift * lateral * lateral * (3 - 2 * lateral) * (1 - far * far * (3 - 2 * far));
  },
};
