// Chodníky po stranách ulic podle OpenStreetMap (E110). Kde mapa zakreslí chodník jako samostatnou
// pěšinu, hra ho nekreslí podruhé: pěšina u obrubníku se pohltí do chodníku s šířkou podle mapy,
// pěšina za travnatým pásem zůstane pěšinou a u vozovky je jen obrubník. Strana se štítkem
// „bez chodníku“ chodník nemá. Čisté funkce bez vykreslovače, používá je hra, fyzika i Node.
import { RC, RF } from '../config.js';
import { CURB_WIDTH, MAX_TRAM_SIDEWALK_SHIFT, sidewalkTramRange } from './sidewalks.js';
import { pathWidth } from './path-field.js';
import { FOOTWAY_KIND, SIDEWALK_TAG } from './road-surfaces.js';

/** Výsledek pro stranu ulice. */
export const SIDE_KIND = Object.freeze({ default: 0, none: 1, attached: 2, separate: 3 });
/** Hodnota šířky strany v world.sidewalkSides: jen obrubník bez chodníku. */
export const CURB_ONLY = -1;

/** Pěšiny, které můžou být chodníkem ulice. */
const WALK_CLASSES = new Set([RC.FOOTWAY, RC.PATH]);
/** Osa pěšiny leží nejvýš tolik metrů od okraje vozovky. */
export const MAX_GAP = 9;
/** Vnitřní okraj pěšiny nejvýš tolik od okraje vozovky: chodník u obrubníku. */
export const ATTACH_GAP = 1;
/** Pěšiny musí pokrýt aspoň tento podíl délky strany. */
export const MIN_COVER = 0.6;
/** Největší odchylka směru pěšiny bez druhu od ulice. */
export const MAX_ANGLE = (20 * Math.PI) / 180;
/** Šířka chodníku u obrubníku podle mapy (m). */
export const ATTACHED_WIDTH = Object.freeze([1.5, 6]);
/** Pěšina se pohltí, když aspoň takový díl její délky leží podél pohlcující strany. */
const ABSORB_SHARE = 0.5;
// Pěšina smí vozovku nepatrně překrývat (zaokrouhlení os v mapě).
const GAP_TOLERANCE = 0.3;

/** Zda se chodníky řídí mapou: bez ?chodnikyMapa=0 a jen s vrstvou povrchu cest (E108). */
export function sidewalkSidesEnabled(world, param = null) {
  return param !== '0' && Boolean(world.roadSurfaceTable);
}

const TRAM_CELL = 64;
const tramKey = (c, r) => (r + 32768) * 65536 + (c + 32768);

function buildTramGrid(tracks) {
  if (!tracks?.length) return null;
  const grid = new Map();
  const pad = MAX_TRAM_SIDEWALK_SHIFT + 4;
  for (const track of tracks) {
    const c0 = Math.floor((track.minX - pad) / TRAM_CELL),
      c1 = Math.floor((track.maxX + pad) / TRAM_CELL);
    const r0 = Math.floor((track.minZ - pad) / TRAM_CELL),
      r1 = Math.floor((track.maxZ + pad) / TRAM_CELL);
    for (let r = r0; r <= r1; r++)
      for (let c = c0; c <= c1; c++) {
        const key = tramKey(c, r);
        let list = grid.get(key);
        if (!list) grid.set(key, (list = []));
        list.push(track);
      }
  }
  return grid;
}

function tramShiftAt(grid, cx, cz, ox, oz, width) {
  if (!grid) return 0;
  const list = grid.get(tramKey(Math.floor(cx / TRAM_CELL), Math.floor(cz / TRAM_CELL)));
  if (!list) return 0;
  return sidewalkTramRange(list, cx, cz, ox, oz, width).start;
}

/**
 * Úseky pěšin podél ulic s chodníkem: pro každou dvojici (úsek pěšiny, úsek ulice) se spočítá
 * překryv podél ulice, strana a odstup od okraje vozovky (u tramvajových ulic za tramvajovým pásem).
 * widths = dosavadní šířky chodníků. Vrací Map klíčů road * 2 + strana (0 vlevo, 1 vpravo podle OSM)
 * na seznam příspěvků { seg, u0, u1, inner, outer, path, point, share }.
 */
export function sidewalkMatches(world, widths) {
  const R = world.r;
  const out = new Map();
  const tramGrid = buildTramGrid(world.tramTracks);
  let maxHalf = 0;
  for (let i = 0; i < world.rCount; i++) if (widths[i]) maxHalf = Math.max(maxHalf, R.w[i] / 2);
  // Vlastní mřížka jen z úseků ulic s chodníkem (po 32 m): pěšin je mnohem víc než ulic.
  const CELL = 32;
  const cols = Math.ceil((world.maxX - world.minX) / CELL) + 1,
    rows = Math.ceil((world.maxZ - world.minZ) / CELL) + 1;
  // Mřížka v podobě CSR: start[cell]..start[cell + 1] ukazuje do items.
  const start = new Int32Array(cols * rows + 1);
  const eachCell = (k, visit) => {
    const x0 = Math.floor((Math.min(world.rpx[k], world.rpx[k + 1]) - world.minX) / CELL),
      x1 = Math.floor((Math.max(world.rpx[k], world.rpx[k + 1]) - world.minX) / CELL),
      z0 = Math.floor((Math.min(world.rpz[k], world.rpz[k + 1]) - world.minZ) / CELL),
      z1 = Math.floor((Math.max(world.rpz[k], world.rpz[k + 1]) - world.minZ) / CELL);
    for (let row = Math.max(0, z0); row <= Math.min(rows - 1, z1); row++)
      for (let col = Math.max(0, x0); col <= Math.min(cols - 1, x1); col++) visit(row * cols + col);
  };
  for (let road = 0; road < world.rCount; road++)
    if (widths[road])
      for (let k = world.rOff[road]; k < world.rOff[road + 1] - 1; k++) eachCell(k, (cell) => start[cell + 1]++);
  for (let c = 0; c < cols * rows; c++) start[c + 1] += start[c];
  const items = new Int32Array(start[cols * rows]),
    fill = start.slice(0, cols * rows);
  for (let road = 0; road < world.rCount; road++)
    if (widths[road])
      for (let k = world.rOff[road]; k < world.rOff[road + 1] - 1; k++)
        eachCell(k, (cell) => (items[fill[cell]++] = k));
  const roadOf = new Int32Array(world.rpx.length);
  for (let road = 0; road < world.rCount; road++) roadOf.fill(road, world.rOff[road], world.rOff[road + 1]);
  const seen = new Int32Array(world.rpx.length).fill(-1);
  const cos = Math.cos(MAX_ANGLE);
  for (let f = 0; f < world.rCount; f++) {
    if (!WALK_CLASSES.has(R.cls[f]) || R.flags[f] & RF.BRIDGE || world.tunnelRoads?.has(f)) continue;
    const kind = world.footwayKind?.(f) ?? 0;
    if (kind === FOOTWAY_KIND.prechod || kind === FOOTWAY_KIND.ostruvek) continue;
    const half = pathWidth(world, f) / 2;
    for (let k = world.rOff[f]; k < world.rOff[f + 1] - 1; k++) {
      const px = world.rpx[k],
        pz = world.rpz[k],
        qx = world.rpx[k + 1],
        qz = world.rpz[k + 1];
      const fx = qx - px,
        fz = qz - pz,
        length = Math.hypot(fx, fz);
      if (length < 0.2) continue;
      const reach = maxHalf + MAX_GAP + half;
      const c0 = Math.max(0, Math.floor((Math.min(px, qx) - reach - world.minX) / CELL)),
        c1 = Math.min(cols - 1, Math.floor((Math.max(px, qx) + reach - world.minX) / CELL));
      const r0 = Math.max(0, Math.floor((Math.min(pz, qz) - reach - world.minZ) / CELL)),
        r1 = Math.min(rows - 1, Math.floor((Math.max(pz, qz) + reach - world.minZ) / CELL));
      for (let row = r0; row <= r1; row++)
        for (let col = c0; col <= c1; col++) {
          const cell = row * cols + col;
          for (let j = start[cell]; j < start[cell + 1]; j++) {
            const seg = items[j];
            if (seen[seg] === k) continue;
            seen[seg] = k;
            const road = roadOf[seg];
            if (road === f) continue;
            const ax = world.rpx[seg],
              az = world.rpz[seg];
            const dx = world.rpx[seg + 1] - ax,
              dz = world.rpz[seg + 1] - az,
              segLength = Math.hypot(dx, dz);
            if (segLength < 0.2) continue;
            const ux = dx / segLength,
              uz = dz / segLength;
            const along = (fx * ux + fz * uz) / length;
            if (kind !== FOOTWAY_KIND.chodnik && Math.abs(along) < cos) continue;
            // Poloha konců pěšiny v souřadnicích úseku ulice: u podél, c napříč (kladně vlevo).
            const u1 = (px - ax) * ux + (pz - az) * uz,
              u2 = (qx - ax) * ux + (qz - az) * uz;
            const c1 = (px - ax) * uz - (pz - az) * ux,
              c2 = (qx - ax) * uz - (qz - az) * ux;
            if (Math.abs(u2 - u1) < 0.2) continue;
            const lo = Math.max(0, Math.min(u1, u2)),
              hi = Math.min(segLength, Math.max(u1, u2));
            if (hi - lo < 0.2) continue;
            const at = (u) => c1 + ((c2 - c1) * (u - u1)) / (u2 - u1);
            const ca = at(lo),
              cb = at(hi);
            if (Math.sign(ca) !== Math.sign(cb)) continue;
            const hw = R.w[road] / 2;
            const ga = Math.abs(ca) - hw,
              gb = Math.abs(cb) - hw;
            if (Math.min(ga, gb) < -GAP_TOLERANCE || Math.max(ga, gb) > MAX_GAP) continue;
            const gap = (ga + gb) / 2;
            const sign = ca > 0 ? 1 : -1;
            const ox = sign * uz,
              oz = -sign * ux;
            const mid = (lo + hi) / 2;
            const rawShift = tramShiftAt(
              tramGrid,
              ax + ux * mid + ox * hw,
              az + uz * mid + oz * hw,
              ox,
              oz,
              widths[road],
            );
            const shift = rawShift > 0 && gap > rawShift - GAP_TOLERANCE ? rawShift : 0;
            const key = road * 2 + (ca > 0 ? 0 : 1);
            let list = out.get(key);
            if (!list) out.set(key, (list = []));
            list.push({
              seg,
              u0: lo,
              u1: hi,
              inner: gap - half - shift,
              outer: gap + half - shift,
              path: f,
              point: k,
              tagged: Boolean(world.roadTaggedWidth?.(f)),
              share: (hi - lo) / Math.abs(u2 - u1),
            });
          }
        }
    }
  }
  return out;
}

/** Délka ulice road (m). */
function roadLength(world, road) {
  let total = 0;
  for (let k = world.rOff[road]; k < world.rOff[road + 1] - 1; k++)
    total += Math.hypot(world.rpx[k + 1] - world.rpx[k], world.rpz[k + 1] - world.rpz[k]);
  return total;
}

/** Délka sjednocení intervalů příspěvků po úsecích ulice. */
function coveredLength(list) {
  const bySegment = new Map();
  for (const item of list) {
    let spans = bySegment.get(item.seg);
    if (!spans) bySegment.set(item.seg, (spans = []));
    spans.push([item.u0, item.u1]);
  }
  let total = 0;
  for (const spans of bySegment.values()) {
    spans.sort((a, b) => a[0] - b[0]);
    let [start, end] = spans[0];
    for (const [a, b] of spans.slice(1)) {
      if (a > end) {
        total += end - start;
        start = a;
      }
      end = Math.max(end, b);
    }
    total += end - start;
  }
  return total;
}

/**
 * Rozhodnutí o obou stranách ulice road: [vlevo, vpravo] podle OSM ve směru bodů silnice.
 * Každá strana je { kind, width, paths, cover }: kind podle SIDE_KIND, width šířka chodníku
 * (u attached k vnějšímu okraji pěšiny, bez šířky v mapě aspoň dosavadní; u default dosavadní,
 * jinak 0), paths = pěšiny strany.
 * widths = dosavadní šířky chodníků, matches = sidewalkMatches().
 */
export function classifySidewalkSides(world, road, widths, matches) {
  const base = widths[road];
  if (!base) return null;
  const length = roadLength(world, road);
  return [0, 1].map((index) => {
    const side = index ? 1 : -1;
    const list = matches.get(road * 2 + index) ?? [];
    const cover = length > 0 && list.length ? coveredLength(list) / length : 0;
    const paths = [...new Set(list.map((item) => item.path))];
    if (world.sidewalkTag?.(road, side) === SIDEWALK_TAG.ne)
      return { kind: SIDE_KIND.none, width: 0, paths: [], cover };
    if (cover >= MIN_COVER) {
      let weight = 0,
        inner = 0,
        nearWeight = 0,
        nearOuter = 0,
        nearTagged = true;
      for (const item of list) {
        const w = item.u1 - item.u0;
        weight += w;
        inner += item.inner * w;
        if (item.inner <= ATTACH_GAP) {
          nearWeight += w;
          nearOuter += item.outer * w;
          if (!item.tagged) nearTagged = false;
        }
      }
      inner /= weight;
      if (inner <= ATTACH_GAP || nearWeight >= weight * 0.5) {
        const outer = nearWeight > 0 ? nearOuter / nearWeight : base;
        // Bez šířky v mapě je vnější okraj pěšiny jen odhad (výchozí šířka pěšiny): chodník se
        // pak nezúží pod dosavadní šířku, ohraničí ho zdi domů.
        const reach = nearWeight > 0 && nearTagged ? outer : Math.max(outer, base);
        const width = Math.min(ATTACHED_WIDTH[1], Math.max(ATTACHED_WIDTH[0], reach));
        return { kind: SIDE_KIND.attached, width, paths, cover };
      }
      return { kind: SIDE_KIND.separate, width: 0, paths, cover };
    }
    // Štítek „zvlášť“ bez nalezené pěšiny: nic se neodstraní bez náhrady.
    return { kind: SIDE_KIND.default, width: base, paths: [], cover };
  });
}

/**
 * Strany chodníků celého světa. Vrací { sides, kinds, widths, absorbed }: sides = šířka strany
 * pro každou silnici (index road * 2 + 0 vlevo, + 1 vpravo; CURB_ONLY = jen obrubník), kinds =
 * SIDE_KIND, widths = větší z obou stran (zpětná slučitelnost, jen obrubník = CURB_WIDTH),
 * absorbed = body úseků pěšin (index prvního bodu), které leží v chodníku u obrubníku.
 */
export function buildSidewalkSides(world, base) {
  const matches = sidewalkMatches(world, base);
  const sides = new Float32Array(world.rCount * 2),
    kinds = new Uint8Array(world.rCount * 2),
    widths = new Float32Array(world.rCount);
  const absorbed = new Set();
  for (let road = 0; road < world.rCount; road++) {
    const result = classifySidewalkSides(world, road, base, matches);
    if (!result) continue;
    result.forEach((side, index) => {
      kinds[road * 2 + index] = side.kind;
      sides[road * 2 + index] = side.kind === SIDE_KIND.separate ? CURB_ONLY : side.width;
      if (side.kind !== SIDE_KIND.attached) return;
      // Úsek pěšiny se může dělit mezi více úseků ulice; podíly se sečtou.
      const share = new Map();
      for (const item of matches.get(road * 2 + index) ?? [])
        if (item.inner <= ATTACH_GAP + 0.5) share.set(item.point, (share.get(item.point) ?? 0) + item.share);
      for (const [point, value] of share) if (value >= ABSORB_SHARE) absorbed.add(point);
    });
    const left = sides[road * 2],
      right = sides[road * 2 + 1];
    widths[road] = Math.max(left, right) > 0 ? Math.max(left, right) : left || right ? CURB_WIDTH : 0;
  }
  return { sides, kinds, widths, absorbed };
}

/** Šířka strany q (0 vlevo, 1 vpravo) silnice road; bez rozhodnutí podle mapy vrací fallback. */
export function sideWidth(world, road, q, fallback) {
  const sides = world.sidewalkSides;
  return sides ? sides[road * 2 + q] : fallback;
}

/**
 * Délky stran podle druhu (km) pro protokol: { default, none, attached, separate }.
 */
export function sideStatistics(world, kinds, base) {
  const out = { default: 0, none: 0, attached: 0, separate: 0 };
  const names = Object.keys(SIDE_KIND);
  for (let road = 0; road < world.rCount; road++) {
    if (!base[road]) continue;
    const length = roadLength(world, road) / 1000;
    for (const index of [0, 1]) out[names[kinds[road * 2 + index]]] += length;
  }
  return out;
}
