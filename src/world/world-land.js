import { LC } from '../config.js';

export const landMethods = {
  _initLand(L) {
    this._initWater(L);
    // Hrubá maska povrchů: les, měkký povrch a voda.
    this.maskS = 2048;
    this.maskSX = this.maskS / (this.maxX - this.minX);
    this.maskSZ = this.maskS / (this.maxZ - this.minZ);
    this.mask = this._rasterizeLand(L, this.maskS, this.maskSX, this.maskSZ);
  },

  _rasterizeLand(L, S, sx, sz) {
    const n = L.header.count;
    const cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#000';
    g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'lighter';
    const soft = new Set([
      LC.FARMLAND,
      LC.MEADOW,
      LC.GRASS,
      LC.ALLOTMENTS,
      LC.FOREST,
      LC.SCRUB,
      LC.PARK,
      LC.GARDEN,
      LC.CEMETERY,
      LC.PITCH,
    ]);
    for (let i = 0; i < n; i++) {
      if (this.fountainLand?.has(i) || this.gardenWaterLand?.has(i)) continue;
      const c = L.cls[i];
      let col = null;
      if (c === LC.FOREST) col = '#ff0000';
      else if (c === LC.WATER) col = '#0000ff';
      if (soft.has(c)) col = col ? '#ffff00' : '#00ff00';
      if (!col) continue;
      g.beginPath();
      for (let rg = L.pRing[i], r1 = L.pRing[i + 1]; rg < r1; rg++) {
        const v0 = L.ringStart[rg],
          v1 = L.ringStart[rg + 1];
        for (let v = v0; v < v1; v++) {
          const x = (L.vx[v] * 0.1 - this.minX) * sx,
            z = (L.vz[v] * 0.1 - this.minZ) * sz;
          if (v === v0) g.moveTo(x, z);
          else g.lineTo(x, z);
        }
        g.closePath();
      }
      g.fillStyle = col;
      g.fill('evenodd');
    }
    const img = g.getImageData(0, 0, S, S).data;
    const mask = new Uint8Array(S * S);
    for (let i = 0; i < S * S; i++) {
      mask[i] = (img[i * 4] > 127 ? 1 : 0) | (img[i * 4 + 1] > 127 ? 2 : 0) | (img[i * 4 + 2] > 40 ? 4 : 0);
    }
    return mask;
  },

  maskAt(x, z) {
    const mx = Math.floor((x - this.minX) * this.maskSX),
      mz = Math.floor((z - this.minZ) * this.maskSZ);
    if (mx < 0 || mz < 0 || mx >= this.maskS || mz >= this.maskS) return 0;
    return this.mask[mz * this.maskS + mx];
  },

  isForest(x, z) {
    return (this.maskAt(x, z) & 1) !== 0;
  },

  isSoft(x, z) {
    return (this.maskAt(x, z) & 2) !== 0;
  },

  landContains(i, x, z) {
    const L = this.l;
    let inside = false;
    for (let rg = L.pRing[i], r1 = L.pRing[i + 1]; rg < r1; rg++) {
      const v0 = L.ringStart[rg],
        v1 = L.ringStart[rg + 1];
      let j = v1 - 1;
      for (let v = v0; v < v1; j = v++) {
        const z1 = L.vz[j] * 0.1,
          z2 = L.vz[v] * 0.1;
        if (z1 > z !== z2 > z) {
          const x1 = L.vx[j] * 0.1,
            x2 = L.vx[v] * 0.1;
          if (x < ((x2 - x1) * (z - z1)) / (z2 - z1) + x1) inside = !inside;
        }
      }
    }
    return inside;
  },

  isWater(x, z) {
    // rychlé vyloučení přes hrubou masku (včetně sousedních pixelů)
    const px = 1 / this.maskSX;
    if (
      !(
        (this.maskAt(x, z) |
          this.maskAt(x + px, z) |
          this.maskAt(x - px, z) |
          this.maskAt(x, z + px) |
          this.maskAt(x, z - px)) &
        4
      )
    )
      return false;
    return this.inWaterArea(x, z);
  },

  // ------------------------------------------------------------ koleje ----
  _initRails(R) {
    const n = R.header.count;
    this.rails = [];
    this.tramTracks = [];
    const lists = new Array(this.cols * this.rows);
    for (let i = 0; i < n; i++) {
      const cnt = R.start[i + 1] - R.start[i] + 1;
      const pts = new Float32Array(cnt * 2);
      let x = R.x0[i],
        z = R.z0[i];
      pts[0] = x * 0.1;
      pts[1] = z * 0.1;
      let o = 2;
      for (let k = R.start[i], ke = R.start[i + 1]; k < ke; k++) {
        x += R.dx[k];
        z += R.dz[k];
        pts[o++] = x * 0.1;
        pts[o++] = z * 0.1;
      }
      const rail = { cls: R.cls[i], flags: R.flags[i], pts, y: null };
      const bo = R.bridgeOff ? R.bridgeOff[i] : 0xffffffff;
      if (bo !== 0xffffffff) {
        rail.y = new Float32Array(cnt);
        for (let k = 0; k < cnt; k++) rail.y[k] = R.bridgeY[bo + k] * 0.02;
      }
      this.rails.push(rail);
      if (rail.cls === 0) {
        let minX = pts[0],
          maxX = minX,
          minZ = pts[1],
          maxZ = minZ;
        for (let k = 2; k < pts.length; k += 2) {
          minX = Math.min(minX, pts[k]);
          maxX = Math.max(maxX, pts[k]);
          minZ = Math.min(minZ, pts[k + 1]);
          maxZ = Math.max(maxZ, pts[k + 1]);
        }
        this.tramTracks.push({ rail, minX, maxX, minZ, maxZ });
      }
      const mid = (cnt >> 1) * 2;
      const ci = this.chunkIndex(pts[mid], pts[mid + 1]);
      if (ci >= 0) (lists[ci] || (lists[ci] = [])).push(i);
    }
    this.railChunks = lists;
  },

  /** Zda by zaparkovaná karoserie zasahovala do průjezdného prostoru tramvaje. */
  blocksTramTrack(x, z, y, yaw, length, width) {
    const fx = Math.sin(yaw),
      fz = Math.cos(yaw);
    const reach = Math.hypot(length, width) / 2 + 1.7;
    for (const { rail, minX, maxX, minZ, maxZ } of this.tramTracks) {
      if (x < minX - reach || x > maxX + reach || z < minZ - reach || z > maxZ + reach) continue;
      const p = rail.pts;
      for (let i = 2; i < p.length; i += 2) {
        const ax = p[i - 2] - x,
          az = p[i - 1] - z,
          dx = p[i] - p[i - 2],
          dz = p[i + 1] - p[i - 1];
        const length2 = dx * dx + dz * dz;
        if (!length2) continue;
        const t = Math.max(0, Math.min(1, -(ax * dx + az * dz) / length2));
        const ox = ax + t * dx,
          oz = az + t * dz;
        if (ox * ox + oz * oz > reach * reach) continue;
        const k = i / 2 - 1;
        const railY = rail.y ? rail.y[k] + t * (rail.y[k + 1] - rail.y[k]) : this.heightAt(x + ox, z + oz);
        if (Math.abs(railY - y) >= 2.5) continue;
        // Průměty na osy karoserie a na kolmici ke koleji. Započtena je i šířka tramvaje.
        const along = dx * fx + dz * fz,
          across = dx * fz - dz * fx;
        if (
          Math.abs(ax * fx + az * fz + along / 2) > length / 2 + Math.abs(along) / 2 + 1.7 ||
          Math.abs(ax * fz - az * fx + across / 2) > width / 2 + Math.abs(across) / 2 + 1.7
        )
          continue;
        if (
          Math.abs(ax * dz - az * dx) <=
          (length * Math.abs(across) + width * Math.abs(along)) / 2 + 1.7 * Math.sqrt(length2)
        )
          return true;
      }
    }
    return false;
  },

  _initTrees(T) {
    const lists = new Array(this.cols * this.rows);
    for (let i = 0; i < T.header.count; i++) {
      const ci = this.chunkIndex(T.x[i] * 0.1, T.z[i] * 0.1);
      if (ci >= 0) (lists[ci] || (lists[ci] = [])).push(i);
    }
    this.treeChunks = lists;
  },

  /** Název nejbližší čtvrti. */
  districtAt(x, z) {
    let best = 1e18,
      name = '';
    for (const p of this.meta.places) {
      if (p[3] === 'city') continue;
      const w = p[3] === 'suburb' ? 1.0 : 0.75; // menší části mají přednost, když jsou blízko
      const d = ((p[0] - x) ** 2 + (p[1] - z) ** 2) * w;
      if (d < best) {
        best = d;
        name = p[2];
      }
    }
    return best < 1500 * 1500 ? name : '';
  },
};
