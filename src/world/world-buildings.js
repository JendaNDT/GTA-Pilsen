import { COLL_CELL, BF, BK } from '../config.js';

export const buildingMethods = {
  // ------------------------------------------------------------ budovy ----
  _initBuildings(B) {
    const n = B.header.count;
    this.b = B;
    this.bCount = n;
    const nv = B.vdx.length;
    const vx = new Float32Array(nv),
      vz = new Float32Array(nv);
    const minX = new Float32Array(n),
      maxX = new Float32Array(n),
      minZ = new Float32Array(n),
      maxZ = new Float32Array(n);
    const hTop = new Float32Array(n),
      hWall = new Float32Array(n),
      hMin = new Float32Array(n);
    const bGround = new Float32Array(n),
      bFoot = new Float32Array(n);
    const chunkLists = new Array(this.cols * this.rows);
    const cellCount = new Uint32Array(this.gcols * this.grows + 1);
    for (let i = 0; i < n; i++) {
      const r0 = B.bRing[i],
        r1 = B.bRing[i + 1];
      const v0 = B.ringStart[r0],
        v1 = B.ringStart[r1];
      const axm = B.ax[i],
        azm = B.az[i];
      let x0 = 1e9,
        x1 = -1e9,
        z0 = 1e9,
        z1 = -1e9,
        gs = 0,
        gmin = 1e9;
      for (let v = v0; v < v1; v++) {
        const x = (axm + B.vdx[v]) * 0.1,
          z = (azm + B.vdz[v]) * 0.1;
        vx[v] = x;
        vz[v] = z;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
        const g = this.heightAt(x, z);
        gs += g;
        if (g < gmin) gmin = g;
      }
      minX[i] = x0;
      maxX[i] = x1;
      minZ[i] = z0;
      maxZ[i] = z1;
      // dům stojí na průměrné výšce terénu pod půdorysem; zdi sahají až k nejnižšímu bodu
      const ground = gs / (v1 - v0);
      bGround[i] = ground;
      bFoot[i] = gmin - 0.4;
      hTop[i] = ground + B.hTop[i] * 0.1;
      hWall[i] = ground + B.hWall[i] * 0.1;
      hMin[i] = B.hMin[i] > 0 ? ground + B.hMin[i] * 0.1 : gmin - 0.4;
      // Samostatná střecha má tenký okraj i ve fyzice. Pod ní zůstává volný prostor.
      if (B.kind[i] === BK.ROOF) hMin[i] = Math.max(hMin[i], hTop[i] - 0.35);
      const ci = this.chunkIndex((x0 + x1) / 2, (z0 + z1) / 2);
      if (ci >= 0) (chunkLists[ci] || (chunkLists[ci] = [])).push(i);
      if (B.flags[i] & (BF.NO_COLLIDE | BF.PART)) continue;
      const cx0 = Math.max(0, Math.floor((x0 - this.minX) / COLL_CELL)),
        cx1 = Math.min(this.gcols - 1, Math.floor((x1 - this.minX) / COLL_CELL));
      const cz0 = Math.max(0, Math.floor((z0 - this.minZ) / COLL_CELL)),
        cz1 = Math.min(this.grows - 1, Math.floor((z1 - this.minZ) / COLL_CELL));
      for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) cellCount[cz * this.gcols + cx + 1]++;
    }
    for (let i = 1; i < cellCount.length; i++) cellCount[i] += cellCount[i - 1];
    const cellItems = new Uint32Array(cellCount[cellCount.length - 1]);
    const fill = new Uint32Array(this.gcols * this.grows);
    for (let i = 0; i < n; i++) {
      if (B.flags[i] & (BF.NO_COLLIDE | BF.PART)) continue;
      const cx0 = Math.max(0, Math.floor((minX[i] - this.minX) / COLL_CELL)),
        cx1 = Math.min(this.gcols - 1, Math.floor((maxX[i] - this.minX) / COLL_CELL));
      const cz0 = Math.max(0, Math.floor((minZ[i] - this.minZ) / COLL_CELL)),
        cz1 = Math.min(this.grows - 1, Math.floor((maxZ[i] - this.minZ) / COLL_CELL));
      for (let cz = cz0; cz <= cz1; cz++)
        for (let cx = cx0; cx <= cx1; cx++) {
          const c = cz * this.gcols + cx;
          cellItems[cellCount[c] + fill[c]++] = i;
        }
    }
    this.bvx = vx;
    this.bvz = vz;
    this.bMinX = minX;
    this.bMaxX = maxX;
    this.bMinZ = minZ;
    this.bMaxZ = maxZ;
    // výšky jsou absolutní (ve stejné soustavě jako terén)
    this.bTop = hTop;
    this.bWall = hWall;
    this.bBase = hMin;
    this.bGround = bGround;
    this.bFoot = bFoot;
    this.bChunks = chunkLists;
    this.bCellStart = cellCount;
    this.bCellItems = cellItems;
    this.bNames = new Map(B.header.names);
  },

  /** Vysune kruh (x, z, r) ve výšce y ven ze zdí budov. Vrací true při kolizi; výsledek v this.hit. */
  collideCircle(x, z, r, y, yTop, fixedMapOnly = false) {
    const hit = this.hit || (this.hit = { x: 0, z: 0, nx: 0, nz: 0, depth: 0, building: -1 });
    hit.x = x;
    hit.z = z;
    hit.nx = 0;
    hit.nz = 0;
    hit.depth = 0;
    hit.building = -1;
    let any = false;
    const tube = this.tunnelAt(x, z, y, r + 0.4);
    if (
      tube &&
      tube.distance > tube.tunnel.halfWidth - r &&
      tube.distance > 0 &&
      (tube.inside || this.heightAt(x, z) > y + 0.25)
    ) {
      hit.nx = (tube.x - x) / tube.distance;
      hit.nz = (tube.z - z) / tube.distance;
      hit.depth = tube.distance - tube.tunnel.halfWidth + r;
      hit.x += hit.nx * hit.depth;
      hit.z += hit.nz * hit.depth;
      any = true;
    }
    if (this.sites?.contact(hit, r, y, yTop)) any = true;
    const B = this.b,
      vx = this.bvx,
      vz = this.bvz;
    const cx0 = Math.max(0, Math.floor((x - r - this.minX) / COLL_CELL)),
      cx1 = Math.min(this.gcols - 1, Math.floor((x + r - this.minX) / COLL_CELL));
    const cz0 = Math.max(0, Math.floor((z - r - this.minZ) / COLL_CELL)),
      cz1 = Math.min(this.grows - 1, Math.floor((z + r - this.minZ) / COLL_CELL));
    for (let pass = 0; pass < 2; pass++) {
      let moved = false;
      for (let cz = cz0; cz <= cz1; cz++)
        for (let cx = cx0; cx <= cx1; cx++) {
          const c = cz * this.gcols + cx;
          for (let k = this.bCellStart[c], ke = this.bCellStart[c + 1]; k < ke; k++) {
            const i = this.bCellItems[k];
            const replacement = this.sites?.buildings.get(i);
            if (replacement?.contact) {
              if (replacement.contact(hit, r, y, yTop)) {
                any = true;
                moved = true;
              }
              continue;
            }
            x = hit.x;
            z = hit.z;
            if (x + r < this.bMinX[i] || x - r > this.bMaxX[i] || z + r < this.bMinZ[i] || z - r > this.bMaxZ[i])
              continue;
            const importedRoof =
              !fixedMapOnly && this.heritage?.replaced.has(i) && y > this.bGround[i] + 2.5
                ? this.heritage.roofHeight(x, z)
                : -Infinity;
            const top = Number.isFinite(importedRoof) ? importedRoof : this.bTop[i];
            if (y >= top - 0.25 || yTop <= this.bBase[i]) continue;
            // nejbližší bod na obvodu + test, zda je střed uvnitř
            let best = 1e9,
              bx = 0,
              bz = 0,
              inside = false;
            const r0 = B.bRing[i],
              r1 = B.bRing[i + 1];
            for (let rg = r0; rg < r1; rg++) {
              const v0 = B.ringStart[rg],
                v1 = B.ringStart[rg + 1];
              let j = v1 - 1;
              for (let v = v0; v < v1; j = v++) {
                const x1 = vx[j],
                  z1 = vz[j],
                  x2 = vx[v],
                  z2 = vz[v];
                if (z1 > z !== z2 > z && x < ((x2 - x1) * (z - z1)) / (z2 - z1) + x1) inside = !inside;
                const dx = x2 - x1,
                  dz = z2 - z1;
                const l2 = dx * dx + dz * dz;
                let t = l2 > 0 ? ((x - x1) * dx + (z - z1) * dz) / l2 : 0;
                if (t < 0) t = 0;
                else if (t > 1) t = 1;
                const qx = x1 + dx * t,
                  qz = z1 + dz * t;
                const d = (x - qx) * (x - qx) + (z - qz) * (z - qz);
                if (d < best) {
                  best = d;
                  bx = qx;
                  bz = qz;
                }
              }
            }
            const d = Math.sqrt(best);
            if (!inside && d >= r) continue;
            let nx, nz, push;
            if (inside) {
              if (d > 1e-5) {
                nx = (bx - x) / d;
                nz = (bz - z) / d;
              } else {
                nx = 1;
                nz = 0;
              }
              push = d + r;
            } else {
              if (d > 1e-5) {
                nx = (x - bx) / d;
                nz = (z - bz) / d;
              } else {
                nx = 1;
                nz = 0;
              }
              push = r - d;
            }
            hit.x = x + nx * push;
            hit.z = z + nz * push;
            hit.nx = nx;
            hit.nz = nz;
            hit.depth = Math.max(hit.depth, push);
            hit.building = i;
            any = true;
            moved = true;
          }
        }
      if (!moved) break;
    }
    return fixedMapOnly ? any : this.collideStreetObjects(hit, r, y) || any;
  },

  collideStreetObjects(hit, r, y) {
    let any = false;
    const ox0 = Math.floor((hit.x - r - 1) / 16),
      ox1 = Math.floor((hit.x + r + 1) / 16);
    const oz0 = Math.floor((hit.z - r - 1) / 16),
      oz1 = Math.floor((hit.z + r + 1) / 16);
    {
      const yLim = y - 2.5; // překážky (kmeny, sloupy) sahají 2,5 m nad zem
      for (let oz = oz0; oz <= oz1; oz++)
        for (let ox = ox0; ox <= ox1; ox++) {
          const list = this.obstacles.get(ox * 4096 + oz);
          if (!list) continue;
          for (let k = 0; k < list.length; k += 3) {
            const dx = hit.x - list[k],
              dz = hit.z - list[k + 1],
              rr = r + list[k + 2];
            const d2 = dx * dx + dz * dz;
            if (d2 < rr * rr && d2 > 1e-8 && this.heightAt(list[k], list[k + 1]) > yLim) {
              const d = Math.sqrt(d2);
              hit.nx = dx / d;
              hit.nz = dz / d;
              hit.x += hit.nx * (rr - d);
              hit.z += hit.nz * (rr - d);
              hit.depth = Math.max(hit.depth, rr - d);
              any = true;
            }
          }
        }
    }
    return any;
  },

  /** Je kruh u země zablokovaný zdí nebo překážkou? (výšky lo–hi nad terénem) */
  blocked(x, z, r, lo = 0.2, hi = 1.7) {
    const g = this.heightAt(x, z);
    return this.collideCircle(x, z, r, g + lo, g + hi);
  },

  addObstacles(list) {
    for (let k = 0; k < list.length; k += 3) {
      const key = Math.floor(list[k] / 16) * 4096 + Math.floor(list[k + 1] / 16);
      let arr = this.obstacles.get(key);
      if (!arr) this.obstacles.set(key, (arr = []));
      arr.push(list[k], list[k + 1], list[k + 2]);
    }
  },

  removeObstacles(list) {
    for (let k = 0; k < list.length; k += 3) {
      const key = Math.floor(list[k] / 16) * 4096 + Math.floor(list[k + 1] / 16);
      const arr = this.obstacles.get(key);
      if (!arr) continue;
      // Buňku mohou sdílet sousední dlaždice. Odeber jen jednu odpovídající
      // položku; i dvě totožné překážky mohou mít různé vlastníky.
      for (let i = 0; i < arr.length; i += 3) {
        if (arr[i] === list[k] && arr[i + 1] === list[k + 1] && arr[i + 2] === list[k + 2]) {
          arr.splice(i, 3);
          break;
        }
      }
      if (!arr.length) this.obstacles.delete(key);
    }
  },

  _pointInBuilding(i, x, z) {
    const B = this.b,
      vx = this.bvx,
      vz = this.bvz;
    let inside = false;
    for (let rg = B.bRing[i], r1 = B.bRing[i + 1]; rg < r1; rg++) {
      const v0 = B.ringStart[rg],
        v1 = B.ringStart[rg + 1];
      let j = v1 - 1;
      for (let v = v0; v < v1; j = v++) {
        const z1 = vz[j],
          z2 = vz[v];
        if (z1 > z !== z2 > z && x < ((vx[v] - vx[j]) * (z - z1)) / (z2 - z1) + vx[j]) inside = !inside;
      }
    }
    return inside;
  },

  /** Výška střechy v bodě (-1e9 = žádná). Bere jen střechy do výšky maxY (aby šlo stát pod převisem). */
  roofAt(x, z, maxY = 1e9) {
    const c = this.cellIndex(x, z);
    const imported = this.heritage?.roofHeight(x, z) ?? -Infinity;
    let h = Number.isFinite(imported) && imported <= maxY ? imported : -1e9;
    if (this.sites) h = Math.max(h, this.sites.surface(x, z, maxY));
    for (let k = this.bCellStart[c], ke = this.bCellStart[c + 1]; k < ke; k++) {
      const i = this.bCellItems[k];
      const replacement = this.sites?.buildings.get(i);
      if (replacement?.surface) {
        h = Math.max(h, replacement.surface(x, z, maxY));
        continue;
      }
      if (x < this.bMinX[i] || x > this.bMaxX[i] || z < this.bMinZ[i] || z > this.bMaxZ[i]) continue;
      if (Number.isFinite(imported) && this.heritage.replaced.has(i)) continue;
      const top = this.bTop[i];
      if (top <= h || top > maxY) continue;
      if (this._pointInBuilding(i, x, z)) h = top;
    }
    return h;
  },

  buildingAt(x, z) {
    const c = this.cellIndex(x, z);
    for (let k = this.bCellStart[c], ke = this.bCellStart[c + 1]; k < ke; k++) {
      const i = this.bCellItems[k];
      if (x < this.bMinX[i] || x > this.bMaxX[i] || z < this.bMinZ[i] || z > this.bMaxZ[i]) continue;
      if (this._pointInBuilding(i, x, z)) return i;
    }
    return -1;
  },

  /** Paprsek v rovině xz proti zdem vyšším než y. Vrací t ∈ (0, 1] prvního zásahu, nebo 1. */
  raycast(x0, z0, x1, z1, y) {
    const B = this.b,
      vx = this.bvx,
      vz = this.bvz;
    const len = Math.hypot(x1 - x0, z1 - z0);
    let tBest = this.sites?.ray(x0, z0, x1, z1, y) ?? 1;
    const steps = Math.max(1, Math.ceil(len / (COLL_CELL * 0.5)));
    let lastCell = -1;
    const seen = this._seen || (this._seen = new Set());
    seen.clear();
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const c = this.cellIndex(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t);
      if (c === lastCell) continue;
      lastCell = c;
      for (let k = this.bCellStart[c], ke = this.bCellStart[c + 1]; k < ke; k++) {
        const i = this.bCellItems[k];
        if (seen.has(i)) continue;
        const replacement = this.sites?.buildings.get(i);
        if (replacement?.ray) {
          seen.add(i);
          tBest = Math.min(tBest, replacement.ray(x0, z0, x1, z1, y));
          continue;
        }
        seen.add(i);
        if (this.bTop[i] <= y) continue;
        if (
          Math.min(x0, x1) > this.bMaxX[i] ||
          Math.max(x0, x1) < this.bMinX[i] ||
          Math.min(z0, z1) > this.bMaxZ[i] ||
          Math.max(z0, z1) < this.bMinZ[i]
        )
          continue;
        for (let rg = B.bRing[i], r1 = B.bRing[i + 1]; rg < r1; rg++) {
          const v0 = B.ringStart[rg],
            v1 = B.ringStart[rg + 1];
          let j = v1 - 1;
          for (let v = v0; v < v1; j = v++) {
            const ex = vx[v] - vx[j],
              ez = vz[v] - vz[j];
            const dx = x1 - x0,
              dz = z1 - z0;
            const den = dx * ez - dz * ex;
            if (Math.abs(den) < 1e-9) continue;
            const t = ((vx[j] - x0) * ez - (vz[j] - z0) * ex) / den;
            const u = ((vx[j] - x0) * dz - (vz[j] - z0) * dx) / den;
            if (t > 0 && t < tBest && u >= 0 && u <= 1) tBest = t;
          }
        }
      }
    }
    return tBest;
  },

  // ------------------------------------------------------------- chodníky ----
  /** Leží do vzdálenosti r od bodu obdélník kolem některého domu? */
  nearBuilding(x, z, r) {
    const cx0 = Math.max(0, Math.floor((x - r - this.minX) / COLL_CELL)),
      cx1 = Math.min(this.gcols - 1, Math.floor((x + r - this.minX) / COLL_CELL));
    const cz0 = Math.max(0, Math.floor((z - r - this.minZ) / COLL_CELL)),
      cz1 = Math.min(this.grows - 1, Math.floor((z + r - this.minZ) / COLL_CELL));
    for (let cz = cz0; cz <= cz1; cz++)
      for (let cx = cx0; cx <= cx1; cx++) {
        const c = cz * this.gcols + cx;
        for (let k = this.bCellStart[c], ke = this.bCellStart[c + 1]; k < ke; k++) {
          const i = this.bCellItems[k];
          const dx = Math.max(this.bMinX[i] - x, 0, x - this.bMaxX[i]),
            dz = Math.max(this.bMinZ[i] - z, 0, z - this.bMaxZ[i]);
          if (dx * dx + dz * dz <= r * r) return true;
        }
      }
    return false;
  },

  /** Projde hrany stěn budov v obdélníku; visit(ax, az, bx, bz). */
  forWalls(x0, z0, x1, z1, visit) {
    const B = this.b,
      vx = this.bvx,
      vz = this.bvz;
    const cx0 = Math.max(0, Math.floor((x0 - this.minX) / COLL_CELL)),
      cx1 = Math.min(this.gcols - 1, Math.floor((x1 - this.minX) / COLL_CELL));
    const cz0 = Math.max(0, Math.floor((z0 - this.minZ) / COLL_CELL)),
      cz1 = Math.min(this.grows - 1, Math.floor((z1 - this.minZ) / COLL_CELL));
    for (let cz = cz0; cz <= cz1; cz++)
      for (let cx = cx0; cx <= cx1; cx++) {
        const c = cz * this.gcols + cx;
        for (let k = this.bCellStart[c], ke = this.bCellStart[c + 1]; k < ke; k++) {
          const i = this.bCellItems[k];
          if (x1 < this.bMinX[i] || x0 > this.bMaxX[i] || z1 < this.bMinZ[i] || z0 > this.bMaxZ[i]) continue;
          for (let rg = B.bRing[i]; rg < B.bRing[i + 1]; rg++) {
            const v0 = B.ringStart[rg],
              v1 = B.ringStart[rg + 1];
            for (let v = v0, j = v1 - 1; v < v1; j = v++) visit(vx[j], vz[j], vx[v], vz[v]);
          }
        }
      }
  },
};
