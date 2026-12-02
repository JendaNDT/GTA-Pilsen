// Nula zachová podklad města nebo vody. Další čísla odpovídají řádkům v atlasu terénu.
import { LC, RC, RF } from '../config.js';

const types = new Map([
  [LC.GRASS, 1],
  [LC.MEADOW, 1],
  [LC.PARK, 1],
  [LC.GARDEN, 1],
  [LC.PITCH, 1],
  [LC.CEMETERY, 1],
  [LC.SCRUB, 1],
  [LC.CONSTRUCTION, 2],
  [LC.ALLOTMENTS, 2],
  [LC.RAILWAY, 3],
  [LC.FARMLAND, 4],
  [LC.SAND, 5],
  [LC.FOREST, 6],
]);

/**
 * Kód detailu pod cestami: polní cesta štěrk, pěšina hlína. Chodníky, cyklostezky, pěší zóny
 * a schody zůstanou bez fotografie (0), jejich vzhled určuje barva textury země.
 */
export const PATH_CODES = new Map([
  [RC.PEDESTRIAN, 0],
  [RC.TRACK, 3],
  [RC.FOOTWAY, 0],
  [RC.PATH, 2],
  [RC.CYCLEWAY, 0],
  [RC.STEPS, 0],
]);

/** Podíl šířky cesty, který se vyrazí do masky (okraj zůstane měkký z textury země). */
export const PATH_STAMP = 0.85;

// Dočasná značka vody: cesta ji nepřepíše a po vyražení cest se z ní stane nula.
const WATER_MARK = 255;

/** Kódy dlážděných ploch PLAZA (E107): čte je shader z atlasu dlažby, ne z atlasu terénu. */
export const PLAZA_CODES = Object.freeze({ beton: 7, kostky: 8 });

/**
 * Jak podrobně se kreslí detail terénu. 'vypnuto' bez masky (nízká), 'puvodni' maska 64 bodů
 * jako před E106, 'zakladni' jemná maska s posunem hranic (střední), 'plny' navíc prolnutí
 * vrstev a druhý vzorek fotografie (vysoká a ultra).
 */
export function terrainDetailMode(quality, terrainParam = null, original = false) {
  if (!quality.terrainDetail) return 'vypnuto';
  if (original || terrainParam === 'puvodni') return 'puvodni';
  return quality.name === 'medium' ? 'zakladni' : 'plny';
}

/**
 * Maska druhu povrchu dlaždice o straně size metrů v rozlišení pixels × pixels.
 * stamp(mask) může do masky vyrazit cesty; voda je v tu chvíli označená a cesta ji nepřepíše.
 * plazaCode(id) vrátí kód dlážděné plochy PLAZA (PLAZA_CODES); bez něj zůstane plocha bez detailu.
 * cover(mask) doplní trávu podle zeleně z ortofota (E112) dřív, než se vyrazí cesty.
 * Vrací null, když dlaždice žádný detail nemá.
 */
export function terrainClassMask(
  land,
  polygons,
  groups,
  x,
  z,
  size,
  pixels = 64,
  stamp = null,
  plazaCode = null,
  cover = null,
) {
  const detailed = (i) => types.has(land.cls[i]) || (plazaCode !== null && land.cls[i] === LC.PLAZA);
  if (!stamp && !cover && !polygons?.some(detailed)) return null;
  const mask = new Uint8Array(pixels * pixels),
    step = size / pixels;
  let water = false;
  for (let order = 0; order <= 3; order++)
    for (const id of polygons ?? []) {
      const cls = land.cls[id];
      if ((cls === LC.WATER ? 3 : groups[cls]) !== order) continue;
      const mark = cls === LC.WATER && stamp !== null;
      water ||= mark;
      const value = mark ? WATER_MARK : cls === LC.PLAZA && plazaCode !== null ? plazaCode(id) : (types.get(cls) ?? 0);
      fillLandPolygon(land, id, x, z, step, pixels, mask, value);
    }
  cover?.(mask);
  if (stamp) {
    stamp(mask);
    if (water) for (let k = 0; k < mask.length; k++) if (mask[k] === WATER_MARK) mask[k] = 0;
  }
  return mask.some(Boolean) ? mask : null;
}

// Pracovní seznamy průsečíků po řádcích; znovu se používají, maska 512 bodů jich jinak tvoří tisíce.
const rowCuts = [],
  touchedRows = [];

export function fillLandPolygon(land, id, x, z, step, pixels, mask, value) {
  while (rowCuts.length < pixels) rowCuts.push([]);
  touchedRows.length = 0;
  for (let ring = land.pRing[id]; ring < land.pRing[id + 1]; ring++) {
    const first = land.ringStart[ring],
      end = land.ringStart[ring + 1];
    for (let v = first, last = end - 1; v < end; last = v++) {
      const ax = land.vx[last] * 0.1,
        az = land.vz[last] * 0.1,
        bx = land.vx[v] * 0.1,
        bz = land.vz[v] * 0.1;
      const start = Math.max(0, Math.ceil((Math.min(az, bz) - z) / step - 0.5));
      const stop = Math.min(pixels, Math.ceil((Math.max(az, bz) - z) / step - 0.5));
      for (let row = start; row < stop; row++) {
        const cuts = rowCuts[row];
        if (!cuts.length) touchedRows.push(row);
        cuts.push(ax + ((bx - ax) * (z + (row + 0.5) * step - az)) / (bz - az));
      }
    }
  }
  for (const row of touchedRows) {
    const cuts = rowCuts[row];
    if (cuts.length > 2) cuts.sort((a, b) => a - b);
    else if (cuts.length === 2 && cuts[0] > cuts[1]) cuts.reverse();
    for (let p = 0; p + 1 < cuts.length; p += 2) {
      const start = Math.max(0, Math.ceil((cuts[p] - x) / step - 0.5));
      const stop = Math.min(pixels, Math.ceil((cuts[p + 1] - x) / step - 0.5));
      if (stop > start) mask.fill(value, row * pixels + start, row * pixels + stop);
    }
    cuts.length = 0;
  }
}

/**
 * Vyrazí do masky dlaždice (roh x, z, strana size) cesty z této a sousedních dlaždic
 * v PATH_STAMP jejich šířky. Mosty a tunely vynechá, vodu nepřepíše. Vrací počet úseků.
 */
export function stampPaths(mask, world, x, z, size, pixels) {
  const step = size / pixels,
    R = world.r;
  const col = Math.floor((x - world.minX) / size),
    row = Math.floor((z - world.minZ) / size);
  let segments = 0;
  for (let b = row - 1; b <= row + 1; b++)
    for (let a = col - 1; a <= col + 1; a++) {
      if (a < 0 || b < 0 || a >= world.cols || b >= world.rows) continue;
      const pieces = world.rPieces[b * world.cols + a];
      if (!pieces) continue;
      for (let q = 0; q < pieces.length; q += 3) {
        const road = pieces[q],
          code = PATH_CODES.get(R.cls[road]);
        if (code === undefined || R.flags[road] & RF.BRIDGE || world.tunnelRoads?.has(road)) continue;
        const half = Math.max((PATH_STAMP * R.w[road]) / 2, step / 2);
        for (let p = pieces[q + 1]; p < pieces[q + 2]; p++) {
          segments++;
          stampSegment(world.rpx[p] - x, world.rpz[p] - z, world.rpx[p + 1] - x, world.rpz[p + 1] - z, half, code);
        }
      }
    }
  return segments;

  function stampSegment(ax, az, bx, bz, half, code) {
    const dx = bx - ax,
      dz = bz - az,
      length2 = dx * dx + dz * dz;
    // Dlouhý úsek se prochází po kusech, aby se nezkoumal celý jeho obdélník.
    const parts = Math.max(1, Math.ceil(Math.sqrt(length2) / 4));
    for (let k = 0; k < parts; k++) {
      const sx = ax + (dx * k) / parts,
        sz = az + (dz * k) / parts,
        ex = ax + (dx * (k + 1)) / parts,
        ez = az + (dz * (k + 1)) / parts;
      const i0 = Math.max(0, Math.floor((Math.min(sx, ex) - half) / step)),
        i1 = Math.min(pixels - 1, Math.floor((Math.max(sx, ex) + half) / step));
      const j0 = Math.max(0, Math.floor((Math.min(sz, ez) - half) / step)),
        j1 = Math.min(pixels - 1, Math.floor((Math.max(sz, ez) + half) / step));
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const px = (i + 0.5) * step - ax,
            pz = (j + 0.5) * step - az;
          const t = length2 ? Math.max(0, Math.min(1, (px * dx + pz * dz) / length2)) : 0;
          const ox = px - dx * t,
            oz = pz - dz * t;
          if (ox * ox + oz * oz > half * half) continue;
          const index = j * pixels + i;
          // Voda zůstane a dlážděná plocha si dlažbu nechá i pod pěšinou, která přes ni vede.
          if (mask[index] !== WATER_MARK && mask[index] < PLAZA_CODES.beton) mask[index] = code;
        }
    }
  }
}
