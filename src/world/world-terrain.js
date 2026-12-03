import { coveredHeight } from './covered-roads.js';
import { CHUNK, RC, COLL_CELL, DRIVABLE_MAX, RF } from '../config.js';
import { segmentHalfWidth } from './rail-deck.js';
import { TUNNEL_HEIGHT } from './tunnels.js';

export const SURF = 0.05; // o kolik nad terénem leží povrch, po kterém se jezdí (kvůli vrstvě asfaltu)

export const ROAD_TERRAIN_STEP = 4; // rozteč úprav terénu pod silnicemi (m)

export const ROAD_TERRAIN_STRIDE = CHUNK / ROAD_TERRAIN_STEP + 1;

export function triangleHeight(h, i, stride, x, z) {
  const east = h[i + 1],
    south = h[i + stride];
  if (x + z <= 1) {
    const corner = h[i];
    return corner + (east - corner) * x + (south - corner) * z;
  }
  const corner = h[i + stride + 1];
  return corner + (south - corner) * (1 - x) + (east - corner) * (1 - z);
}

export const terrainMethods = {
  // ------------------------------------------------------------- terén ----
  _initTerrain(T) {
    const { g, cols, rows, x0, z0, q } = T.header;
    const h = new Float32Array(cols * rows);
    const d = T.d,
      rs = T.rowStart;
    for (let j = 0; j < rows; j++) {
      let v = rs[j];
      const o = j * cols,
        od = j * (cols - 1);
      h[o] = v * q;
      for (let i = 1; i < cols; i++) {
        v += d[od + i - 1];
        h[o + i] = v * q;
      }
    }
    this.th = h;
    this.tG = g;
    this.tCols = cols;
    this.tRows = rows;
    this.tX0 = x0;
    this.tZ0 = z0;
    this.baseElevation = T.header.base;
  },

  _initTerrainDetail(data) {
    this.terrainDetail = new Map();
    if (!data) return;
    const { g, q, x0, z0, cols } = data.header;
    if (
      g !== this.tG / 2 ||
      !Number.isFinite(q) ||
      q <= 0 ||
      cols !== this.cols ||
      x0 !== this.minX ||
      z0 !== this.minZ
    )
      return;
    const width = CHUNK / g + 1,
      size = width ** 2;
    if (!data.tiles || data.offsets?.length !== data.tiles.length * size) return;
    this.tDetailG = g;
    this.tDetailQ = q;
    this.tDetailWidth = width;
    for (let i = 0; i < data.tiles.length; i++) {
      const tile = data.tiles[i];
      if (tile < this.cols * this.rows) this.terrainDetail.set(tile, data.offsets.subarray(i * size, (i + 1) * size));
    }
  },

  _initGradeTerrain(data) {
    this.gradeTerrain = new Map();
    this.trackUnderpasses = new Map();
    if (!data) return;
    this.gradeStep = data.grid;
    this.gradeStride = CHUNK / data.grid + 1;
    this.gradeSupportClearance = data.clear ?? [];
    for (const values of data.trackUnderpasses ?? []) {
      const section = values.map((value) => value * 0.1);
      const [x, z, endX, endZ] = section;
      const tile = this.chunkIndex((x + endX) * 0.5, (z + endZ) * 0.5);
      if (tile < 0) continue;
      if (!this.trackUnderpasses.has(tile)) this.trackUnderpasses.set(tile, []);
      this.trackUnderpasses.get(tile).push(section);
    }
    for (const [i, j, delta] of data.terrain ?? []) {
      this._setGradeOffset(i * data.grid, j * data.grid, delta);
    }
  },

  _setGradeOffset(x, z, delta, relative = false, touched) {
    const ix = (x - this.minX) / CHUNK,
      iz = (z - this.minZ) / CHUNK;
    // Stejný upravený vrchol patří oběma sousedům na hraně dlaždice.
    for (const cx of Number.isInteger(ix) ? [ix - 1, ix] : [Math.floor(ix)]) {
      for (const cz of Number.isInteger(iz) ? [iz - 1, iz] : [Math.floor(iz)]) {
        if (cx < 0 || cx >= this.cols || cz < 0 || cz >= this.rows) continue;
        const tile = cz * this.cols + cx;
        touched?.add(tile);
        if (!this.gradeTerrain.has(tile)) this.gradeTerrain.set(tile, new Int16Array(this.gradeStride ** 2));
        const u = (ix - cx) * (this.gradeStride - 1),
          v = (iz - cz) * (this.gradeStride - 1);
        const heights = this.gradeTerrain.get(tile),
          index = v * this.gradeStride + u;
        heights[index] = relative ? heights[index] + delta : delta;
      }
    }
  },

  _applyGradeProfiles(entries, getProfile) {
    const updated = new Set();
    for (const [index, endpoints, heights] of entries ?? []) {
      const profile = getProfile(index);
      if (!profile) continue;
      const [ends, samples] = profile;
      if (samples.length !== heights.length || !ends.every((x, i) => Math.round(x * 10) === endpoints[i])) continue;
      for (let k = 0; k < samples.length; k++) samples[k] = heights[k] * 0.01 - this.baseElevation;
      updated.add(index);
    }
    return updated;
  },

  bridgeSupportAllowed(x, z, ground, underside, halfWidth) {
    // Celá patka musí ležet mimo spodní cestu, i když je pod horním mostem další nájezd.
    if (this.onCarriageway(x, z, ground, Math.SQRT2 * halfWidth, RC.TRACK, underside)) return false;
    return !(this.gradeSupportClearance ?? []).some(
      ([cx, cz, radius]) => (x * 10 - cx) ** 2 + (z * 10 - cz) ** 2 < radius ** 2,
    );
  },

  baseHeightAt(x, z) {
    let gx = (x - this.tX0) / this.tG,
      gz = (z - this.tZ0) / this.tG;
    const mc = this.tCols - 1.001,
      mr = this.tRows - 1.001;
    if (gx < 0) gx = 0;
    else if (gx > mc) gx = mc;
    if (gz < 0) gz = 0;
    else if (gz > mr) gz = mr;
    const i = gx | 0,
      j = gz | 0;
    const fx = gx - i,
      fz = gz - j;
    // čtverec je rozdělen úhlopříčkou mezi body 10 a 01 (stejně jako síť terénu)
    return triangleHeight(this.th, j * this.tCols + i, this.tCols, fx, fz);
  },

  /** Výška v metrech nad počátkem hry, shodná s viditelnými trojúhelníky. */
  heightAt(x, z) {
    const y = this.terrainHeightAt(x, z);
    if (!this.roadTerrain) return y;
    const tileX = Math.floor((x - this.minX) / CHUNK),
      tileZ = Math.floor((z - this.minZ) / CHUNK);
    if (tileX < 0 || tileX >= this.cols || tileZ < 0 || tileZ >= this.rows) return y;
    const grid = this.roadTerrainTile(tileZ * this.cols + tileX);
    if (!grid) return y;
    const dx = (x - this.minX - tileX * CHUNK) / ROAD_TERRAIN_STEP,
      dz = (z - this.minZ - tileZ * CHUNK) / ROAD_TERRAIN_STEP;
    const i = Math.min(ROAD_TERRAIN_STRIDE - 2, dx | 0),
      j = Math.min(ROAD_TERRAIN_STRIDE - 2, dz | 0);
    return y + 0.01 * triangleHeight(grid, j * ROAD_TERRAIN_STRIDE + i, ROAD_TERRAIN_STRIDE, dx - i, dz - j);
  },

  /** Terén bez úpravy pod silnicemi (z něj vzniká hladký profil silnic). */
  terrainHeightAt(x, z) {
    let y = this.baseHeightAt(x, z);
    if (!this.terrainDetail?.size && !this.gradeTerrain?.size) return y;
    const tileX = Math.floor((x - this.minX) / CHUNK),
      tileZ = Math.floor((z - this.minZ) / CHUNK);
    if (tileX < 0 || tileX >= this.cols || tileZ < 0 || tileZ >= this.rows) return y;
    const tile = tileZ * this.cols + tileX;
    const lx = x - this.minX - tileX * CHUNK,
      lz = z - this.minZ - tileZ * CHUNK;
    const detail = this.terrainDetail?.get(tile);
    if (detail) {
      const dx = lx / this.tDetailG,
        dz = lz / this.tDetailG;
      const i = dx | 0,
        j = dz | 0;
      y += this.tDetailQ * triangleHeight(detail, j * this.tDetailWidth + i, this.tDetailWidth, dx - i, dz - j);
    }
    const grade = this.gradeTerrain?.get(tile);
    if (grade) {
      const dx = lx / this.gradeStep,
        dz = lz / this.gradeStep;
      const i = dx | 0,
        j = dz | 0;
      y += 0.01 * triangleHeight(grade, j * this.gradeStride + i, this.gradeStride, dx - i, dz - j);
    }
    return y;
  },

  // -------------------------------------------------------------- mosty ----
  _initBridges() {
    const seg = []; // x1, z1, y1, x2, z2, y2, poloviční šířka, druh (0 silnice, 1 tramvaj, 2 železnice)
    this.bridgeRoads = [];
    const R = this.r,
      px = this.rpx,
      pz = this.rpz,
      py = this.rpy;
    for (let i = 0; i < this.rCount; i++) {
      if (!(R.flags[i] & RF.BRIDGE) && !this.elevatedWidths?.has(i)) continue;
      if (R.flags[i] & RF.SHARED_DECK) continue;
      const cls = R.cls[i];
      const hw = this.deckHalfWidth(i);
      const model = this.deckCalibrations.get(i);
      const dx = model?.shiftX ?? 0,
        dz = model?.shiftZ ?? 0;
      for (let k = this.rOff[i], ke = this.rOff[i + 1] - 1; k < ke; k++) {
        this.bridgeRoads[seg.length / 8] = i;
        seg.push(
          px[k] + dx,
          pz[k] + dz,
          py[k],
          px[k + 1] + dx,
          pz[k + 1] + dz,
          py[k + 1],
          hw,
          cls <= DRIVABLE_MAX ? 0 : 3,
        );
      }
    }
    if (this.roadApproach) {
      const { path, halfWidth } = this.roadApproach;
      seg.push(path.x[0], path.z[0], path.y[0], path.x.at(-1), path.z.at(-1), path.y.at(-1), halfWidth, 0);
    }
    for (const [road, entry] of this.upperApproaches ?? []) {
      for (const { path } of entry.spans)
        for (let k = 0; k < path.n - 1; k++) {
          seg.push(path.x[k], path.z[k], path.y[k], path.x[k + 1], path.z[k + 1], path.y[k + 1], R.w[road] / 2, 0);
        }
    }
    this.bridgeEndWidths = new Map();
    this.bridgeRails = [];
    for (const [ri, rail] of this.rails.entries()) {
      if (!rail.y) continue;
      if (rail.deck) {
        const d = rail.deck;
        for (let k = 0; k < d.n - 1; k++) {
          this.bridgeEndWidths.set(seg.length, d.widths[k + 1]);
          this.bridgeRails[seg.length / 8] = ri;
          seg.push(d.x[k], d.z[k], d.y[k], d.x[k + 1], d.z[k + 1], d.y[k + 1], d.widths[k], rail.cls === 0 ? 1 : 2);
        }
        continue;
      }
      const hw = rail.cls === 1 ? 2.4 : 1.7;
      for (let k = 0, n = rail.pts.length / 2 - 1; k < n; k++) {
        this.bridgeRails[seg.length / 8] = ri;
        seg.push(
          rail.pts[k * 2],
          rail.pts[k * 2 + 1],
          rail.y[k],
          rail.pts[k * 2 + 2],
          rail.pts[k * 2 + 3],
          rail.y[k + 1],
          hw,
          rail.cls === 0 ? 1 : 2,
        );
      }
    }
    this.bridgeSeg = Float32Array.from(seg);
    const grid = new Map();
    for (let s = 0; s < seg.length; s += 8) {
      const hw = Math.max(seg[s + 6], this.bridgeEndWidths.get(s) ?? 0);
      const cx0 = Math.floor((Math.min(seg[s], seg[s + 3]) - hw) / COLL_CELL),
        cx1 = Math.floor((Math.max(seg[s], seg[s + 3]) + hw) / COLL_CELL);
      const cz0 = Math.floor((Math.min(seg[s + 1], seg[s + 4]) - hw) / COLL_CELL),
        cz1 = Math.floor((Math.max(seg[s + 1], seg[s + 4]) + hw) / COLL_CELL);
      for (let cz = cz0; cz <= cz1; cz++)
        for (let cx = cx0; cx <= cx1; cx++) {
          const key = cx * 8192 + cz;
          let a = grid.get(key);
          if (!a) grid.set(key, (a = []));
          a.push(s);
        }
    }
    this.bridgeGrid = grid;
  },

  /** Poloviční šířka mostovky silnice (včetně chodníků). */
  deckHalfWidth(road) {
    const calibration = this.deckCalibrations?.get(road);
    if (calibration) return calibration.halfWidth;
    if (road === this.prazdrojRoad) return 1.55;
    const measured = this.elevatedWidths?.get(road);
    if (measured !== undefined) return measured;
    // Wilsonův most má podle městské dokumentace včetně chodníků 15 metrů.
    if (this.roadNames?.[this.r.name?.[road]] === 'Wilsonův most') return 7.5;
    const cls = this.r.cls[road],
      hw = this.r.w[road] / 2;
    if (cls <= RC.LIVING) return hw + 2.0;
    if (cls <= DRIVABLE_MAX) return hw + 0.5;
    return Math.max(1.3, hw + 0.4);
  },

  /** Nejvyšší mostovka v bodě, která neleží výš než yMax. Vrací -1e9, když tu žádná není. kind = filtr druhu (volitelně). */
  deckAt(x, z, yMax, kind = -1) {
    const list = this.bridgeGrid.get(Math.floor(x / COLL_CELL) * 8192 + Math.floor(z / COLL_CELL));
    if (!list) return -1e9;
    const sg = this.bridgeSeg;
    let best = -1e9;
    for (let q = 0; q < list.length; q++) {
      const s = list[q];
      if (kind >= 0 && sg[s + 7] !== kind) continue;
      const x1 = sg[s],
        z1 = sg[s + 1],
        dx = sg[s + 3] - x1,
        dz = sg[s + 4] - z1;
      const l2 = dx * dx + dz * dz;
      let t = l2 > 0 ? ((x - x1) * dx + (z - z1) * dz) / l2 : 0;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;
      const qx = x1 + dx * t - x,
        qz = z1 + dz * t - z,
        hw = segmentHalfWidth(this, s, t);
      if (qx * qx + qz * qz > hw * hw) continue;
      const y = sg[s + 2] + (sg[s + 5] - sg[s + 2]) * t;
      if (y <= yMax && y > best) best = y;
    }
    return best;
  },

  /**
   * Výška povrchu, po kterém se chodí a jezdí: terén, nebo mostovka, na kterou lze z výšky yHint vstoupit.
   * Kdo stojí pod mostem, zůstane na terénu; kdo na most najede, drží se mostovky.
   */
  groundY(x, z, yHint = 1e9) {
    const tunnel = this.tunnelAt(x, z, yHint, 0, true);
    if (tunnel) return tunnel.floor;
    const t = this.heightAt(x, z) + SURF;
    const d = this.deckAt(x, z, yHint + 0.9);
    return d > t ? d : t;
  },

  /** Povrch včetně střech (pro pěšího hráče a vrtulník). */
  surfaceAt(x, z, yMax = 1e9) {
    const g = this.groundY(x, z, yMax);
    const r = this.roofAt(x, z, yMax);
    return r > g ? r : g;
  },

  /** Najde správnou výškovou úroveň; nad tunelem platí povrch kopce. */
  tunnelAt(x, z, y, margin = 0, openApproach = false) {
    const best = (this._tunnelPosition ??= {}),
      sample = (this._tunnelSample ??= {});
    let distance = Infinity;
    for (const tunnel of this.driveTunnels ?? this.tunnels ?? []) {
      if (!tunnel.position(x, z, Math.min(tunnel.halfWidth + margin, distance), sample)) continue;
      const ceiling = sample.floor + (tunnel.clearance ?? TUNNEL_HEIGHT);
      const entrance = !sample.inside || (tunnel.cuts && this.heightAt(x, z) < ceiling);
      if (!(entrance && (openApproach || y === Infinity)) && (y >= ceiling || y < sample.floor - 2)) continue;
      Object.assign(best, sample);
      distance = sample.distance;
    }
    if (distance === Infinity) return null;
    if (best.tunnel.cuts) best.floor = coveredHeight(best.tunnel, x, z, best.floor);
    return best;
  },
};
