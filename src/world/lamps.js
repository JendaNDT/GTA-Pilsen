import { COLL_CELL, DRIVABLE_MAX, RC, RF } from '../config.js';
import { breakableId } from '../physics/breakables.js';
import { BRIDGE_THICKNESS } from './road-profile.js';
import { hash } from './hash.js';

export function indexLampSurvey(world, rows, prefix = 'osm') {
  const tiles = new Map();
  for (const [id, x, z] of rows) {
    const tile = world.chunkIndex(x, z);
    if (tile < 0) continue;
    if (!tiles.has(tile)) tiles.set(tile, []);
    tiles.get(tile).push({ id: breakableId('lamp', tile, prefix + '-' + id), x, z });
  }
  return tiles;
}

// Poloměry jsou menší než dlaždice. I dotaz na její hraně navštíví každý seznam jen jednou.
function nearItem(world, tiles, x, z, radius, matches) {
  if (!tiles?.size) return false;
  const first = world.chunkIndex(x - radius, z - radius);
  const last = world.chunkIndex(x + radius, z + radius);
  if (first === last && first >= 0) return tiles.get(first)?.some(matches) ?? false;
  const nearby = new Set([
    first,
    last,
    world.chunkIndex(x - radius, z + radius),
    world.chunkIndex(x + radius, z - radius),
  ]);
  for (const tile of nearby) if (tiles.get(tile)?.some(matches)) return true;
  return false;
}

function poleGround(world, x, z) {
  if (world.buildingAt(x, z) >= 0 || world.isWater(x, z) || world.insideOtherCarriageway(-1, x, z, 0.15)) return null;
  if (
    nearItem(world, world.transitStops?.tiles, x, z, 3, (item) => {
      const clearance = item.kind === 'shelter' ? 2.4 : 1.5;
      return (item.x - x) ** 2 + (item.z - z) ** 2 < clearance ** 2;
    })
  )
    return null;
  const y = world.heightAt(x, z);
  if (world.collideCircle(x, z, 0.5, y + 0.3, y + 3, true) || world.blocksTramTrack(x, z, y, 0, 0.65, 0.65))
    return null;
  return y;
}

function lowestDeckAbove(world, x, z, minY, maxY = Infinity) {
  let lowest = Infinity;
  let deck = world.deckAt(x, z, maxY);
  while (deck > minY && deck < lowest) {
    lowest = deck;
    deck = world.deckAt(x, z, deck - 0.001);
  }
  return lowest < Infinity ? lowest : -Infinity;
}

export function nearestBuildingWall(world, x, z, y, maxDist = 4.5) {
  const B = world.b;
  if (!B || !world.bCellStart) return null;
  const vx = world.bvx,
    vz = world.bvz;
  const cx0 = Math.max(0, Math.floor((x - maxDist - world.minX) / COLL_CELL));
  const cx1 = Math.min(world.gcols - 1, Math.floor((x + maxDist - world.minX) / COLL_CELL));
  const cz0 = Math.max(0, Math.floor((z - maxDist - world.minZ) / COLL_CELL));
  const cz1 = Math.min(world.grows - 1, Math.floor((z + maxDist - world.minZ) / COLL_CELL));
  const seen = new Set();
  let best = null,
    bestD2 = maxDist * maxDist;
  for (let cz = cz0; cz <= cz1; cz++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      const c = cz * world.gcols + cx;
      for (let k = world.bCellStart[c], ke = world.bCellStart[c + 1]; k < ke; k++) {
        const i = world.bCellItems[k];
        if (seen.has(i)) continue;
        seen.add(i);
        if (world.bTop[i] < y + 4.5) continue;
        if (
          x + maxDist < world.bMinX[i] ||
          x - maxDist > world.bMaxX[i] ||
          z + maxDist < world.bMinZ[i] ||
          z - maxDist > world.bMaxZ[i]
        )
          continue;
        for (let rg = B.bRing[i], r1 = B.bRing[i + 1]; rg < r1; rg++) {
          const v0 = B.ringStart[rg],
            v1 = B.ringStart[rg + 1];
          let j = v1 - 1;
          for (let v = v0; v < v1; j = v++) {
            const x1 = vx[j],
              z1 = vz[j],
              ex = vx[v] - x1,
              ez = vz[v] - z1;
            const l2 = ex * ex + ez * ez;
            if (l2 < 1e-4) continue;
            let t = ((x - x1) * ex + (z - z1) * ez) / l2;
            if (t < 0) t = 0;
            else if (t > 1) t = 1;
            const wx = x1 + ex * t,
              wz = z1 + ez * t;
            const d2 = (x - wx) ** 2 + (z - wz) ** 2;
            if (d2 >= bestD2) continue;
            const len = Math.sqrt(l2);
            let nx = -ez / len,
              nz = ex / len;
            const outPos = world.buildingAt(wx + nx * 0.25, wz + nz * 0.25) < 0;
            const outNeg = world.buildingAt(wx - nx * 0.25, wz - nz * 0.25) < 0;
            // Sdílenou vnitřní stěnu mezi dvěma řadovými domy přeskočíme.
            if (!outPos && !outNeg) continue;
            if (!outPos && outNeg) {
              nx = -nx;
              nz = -nz;
            }
            bestD2 = d2;
            best = { building: i, dist: Math.sqrt(d2), wx, wz, nx, nz, top: world.bTop[i] };
          }
        }
      }
    }
  }
  return best;
}

export function wallLamp(world, entry) {
  if (entry.lamp !== undefined) return entry.lamp;
  const { x, z } = entry;
  const y = world.heightAt(x, z);
  const reserve = BRIDGE_THICKNESS + 0.14;
  // 1. Podhledové svítidlo pod mostovkou nebo v podjezdu.
  const deck = lowestDeckAbove(world, x, z, y + 2.5);
  if (deck > y + 2.5 && world.buildingAt(x, z) < 0 && !world.isWater(x, z)) {
    const height = deck - y - reserve;
    if (height >= 3.2) {
      return (entry.lamp = {
        id: entry.id,
        mount: 'ceiling',
        x,
        y,
        z,
        height,
        head: 0.5,
        reach: 0,
        lightX: x,
        lightZ: z,
        radius: 10,
        intact: true,
      });
    }
  }
  // 2. Nástěnná konzola ukotvená přímo na vnější fasádě domu.
  const wall = nearestBuildingWall(world, x, z, y, 4.5);
  if (!wall) return (entry.lamp = null);
  const reach = 0.9;
  const lightX = wall.wx + wall.nx * reach;
  const lightZ = wall.wz + wall.nz * reach;
  if (world.buildingAt(lightX, lightZ) >= 0 || world.isWater(lightX, lightZ)) return (entry.lamp = null);
  let height = Math.min(5.2, wall.top - y - 0.5);
  const above = lowestDeckAbove(world, lightX, lightZ, y, y + height + BRIDGE_THICKNESS + 0.3);
  if (above > y) height = Math.min(height, above - y - BRIDGE_THICKNESS - 0.3);
  if (height < 3.6) return (entry.lamp = null);
  return (entry.lamp = {
    id: entry.id,
    mount: 'wall',
    x: wall.wx,
    y,
    z: wall.wz,
    height,
    head: 0.5,
    reach,
    lightX,
    lightZ,
    radius: 10,
    intact: true,
  });
}

const ROAD_SPAN_ANGLES = [0, 15, -15, 30, -30, 45, -45, 60, -60, 75, -75, 90];
const FREE_SPAN_ANGLES = [0, 15, 30, 45, 60, 75, 90, 105, 120, 135, 150, 165];

export function wireLamp(world, entry) {
  if (entry.lamp !== undefined) return entry.lamp;
  const { x, z } = entry;
  if (!world.raycast || world.buildingAt(x, z) >= 0 || world.isWater(x, z)) return (entry.lamp = null);
  const y = world.heightAt(x, z);
  const road = world.nearestRoad(x, z, 18, DRIVABLE_MAX, 0, undefined, y);
  const base = road ? Math.atan2(road.dx, -road.dz) : 0;
  const angles = road ? ROAD_SPAN_ANGLES : FREE_SPAN_ANGLES;
  const maxHalf = 22;
  let best = null;
  for (const deg of angles) {
    const a = base + (deg * Math.PI) / 180;
    const ux = Math.cos(a),
      uz = Math.sin(a);
    const t1 = world.raycast(x, z, x + ux * maxHalf, z + uz * maxHalf, y + 5.8);
    const t2 = world.raycast(x, z, x - ux * maxHalf, z - uz * maxHalf, y + 5.8);
    if (t1 >= 1 || t2 >= 1) continue;
    const d1 = t1 * maxHalf,
      d2 = t2 * maxHalf;
    const span = d1 + d2;
    if (d1 < 0.8 || d2 < 0.8 || span < 3 || span > 36) continue;
    if (!best || span < best.span) best = { ux, uz, d1, d2, span };
  }
  if (!best) return (entry.lamp = null);
  let height = 6.2;
  const above = lowestDeckAbove(world, x, z, y, y + height + BRIDGE_THICKNESS + 0.3);
  if (above > y) height = Math.min(height, above - y - BRIDGE_THICKNESS - 0.3);
  if (height < 4.5) return (entry.lamp = null);
  const ax = x - best.ux * best.d2,
    az = z - best.uz * best.d2;
  const bx = x + best.ux * best.d1,
    bz = z + best.uz * best.d1;
  return (entry.lamp = {
    id: entry.id,
    mount: 'wire',
    x: ax,
    y,
    z: az,
    endX: bx,
    endZ: bz,
    headT: best.d2 / best.span,
    height,
    head: 0.5,
    reach: best.span,
    lightX: x,
    lightZ: z,
    radius: 12,
    intact: true,
  });
}

function lampAt(world, id, x, y, z, tall, dx, dz) {
  const reach = dx || dz ? (tall ? 3 : 1.6) : 0;
  const head = tall ? 0.7 : 0.5;
  let height = tall ? 9 : 6.2;
  // Pod mostem se musí vejít i konec výložníku a celé svítidlo. Při více
  // mostovkách nad sebou použijeme nejnižší desku nad patou lampy.
  const reserve = BRIDGE_THICKNESS + 0.3;
  const forward = reach ? dx : 1,
    sideways = reach ? dz : 0;
  const end = reach + (reach ? 0.2 * reach : 0.32);
  const steps = Math.ceil((end + 0.32) / 0.5);
  for (let i = 0; i <= steps; i++) {
    const along = -0.32 + ((end + 0.32) * i) / steps;
    for (const across of [-head / 2, 0, head / 2]) {
      const px = x + forward * along - sideways * across,
        pz = z + sideways * along + forward * across;
      let deck = world.deckAt(px, pz, y + height + reserve);
      while (deck > y) {
        height = Math.min(height, deck - y - reserve);
        if (height < 4.5) return null;
        deck = world.deckAt(px, pz, deck - 0.001);
      }
    }
  }
  return {
    id,
    mount: 'pole',
    x,
    y,
    z,
    height,
    head,
    reach,
    lightX: x + dx * reach,
    lightZ: z + dz * reach,
    radius: tall ? 14 : 10,
  };
}

function surveyedLamp(world, entry) {
  if (entry.lamp !== undefined) return entry.lamp;
  let { x, z } = entry;
  let y = poleGround(world, x, z);
  let road = world.nearestRoad(x, z, 18, DRIVABLE_MAX, 0, undefined, y ?? undefined);
  if (y === null && road && !(world.r.flags[road.road] & (RF.BRIDGE | RF.TUNNEL))) {
    // Herní vozovka má vlastní šířku. Sloup z jejího okraje posuneme nanejvýš o šest metrů.
    const side = (x - road.x) * -road.dz + (z - road.z) * road.dx >= 0 ? 1 : -1;
    const offset = side * (world.r.w[road.road] / 2 + 1);
    for (const along of [0, -2, 2, -4, 4]) {
      x = road.x - road.dz * offset + road.dx * along;
      z = road.z + road.dx * offset + road.dz * along;
      if (Math.hypot(x - entry.x, z - entry.z) > 6) continue;
      y = poleGround(world, x, z);
      if (y !== null) {
        // Po posunu přepočítáme kolmý směr k vozovce z výsledné polohy paty sloupu.
        road = world.nearestRoad(x, z, 18, DRIVABLE_MAX, 0, undefined, y) ?? road;
        break;
      }
    }
  }
  if (y === null) return (entry.lamp = null);
  const paved =
    road && road.dist < world.r.w[road.road] / 2 + 6 && !(world.r.flags[road.road] & (RF.TUNNEL | RF.BRIDGE));
  const dx = paved ? road.x - x : 0,
    dz = paved ? road.z - z : 0;
  const len = Math.hypot(dx, dz) || 1;
  return (entry.lamp = lampAt(
    world,
    entry.id,
    x,
    y,
    z,
    paved && world.r.cls[road.road] <= RC.SECONDARY,
    dx / len,
    dz / len,
  ));
}

function nearSurvey(world, x, z) {
  // Dosah dotazu zahrnuje i možný posun od původní souřadnice.
  return nearItem(world, world.lampSurvey, x, z, 30, (entry) => {
    if (Math.abs(entry.x - x) > 30 || Math.abs(entry.z - z) > 30) return false;
    const lamp = surveyedLamp(world, entry);
    return lamp && (lamp.x - x) ** 2 + (lamp.z - z) ** 2 < 24 ** 2;
  });
}

// Uvnitř Plzně při načteném městském pasportu nevymýšlíme žádné automatické sloupy.
// Mimo Plzeň doplňujeme osvětlení jen v obcích a obytných ulicích, nikoli podél prázdných polí.
export function allowsAutoLamp(world, ci, cls, x, z) {
  if (!world.lampSurveyPlzen) return true;
  if (world.districts?.at(x, z)) return false;
  if (cls === RC.RESIDENTIAL || cls === RC.LIVING) return true;
  return (world.bChunks?.[ci]?.length ?? 0) >= 8;
}

// Vlastníkem je dlaždice zdrojového úseku. Pata lampy může přesahovat k sousedům.
export function streetLamps(world, ci) {
  const pieces = world.rPieces[ci] ?? [];
  const R = world.r,
    px = world.rpx,
    pz = world.rpz;
  const lamps = [];
  for (const entry of world.lampSurvey?.get(ci) ?? []) {
    const lamp = surveyedLamp(world, entry);
    if (lamp) lamps.push({ ...lamp });
  }
  for (const entry of world.wallLampSurvey?.get(ci) ?? []) {
    const lamp = wallLamp(world, entry);
    if (lamp) lamps.push({ ...lamp });
  }
  for (const entry of world.wireLampSurvey?.get(ci) ?? []) {
    const lamp = wireLamp(world, entry);
    if (lamp) lamps.push({ ...lamp });
  }
  const mappedCount = lamps.length;
  for (let q = 0; q < pieces.length; q += 3) {
    const i = pieces[q],
      s = pieces[q + 1],
      e = pieces[q + 2];
    const cls = R.cls[i],
      flags = R.flags[i];
    if (
      cls < RC.PRIMARY ||
      cls > RC.LIVING ||
      cls === RC.PRIMARY_LINK ||
      cls === RC.SECONDARY_LINK ||
      cls === RC.TERTIARY_LINK
    )
      continue;
    if (flags & (RF.TUNNEL | RF.PRIVATE | RF.BRIDGE)) continue;
    const hw = R.w[i] / 2,
      tall = cls <= RC.SECONDARY;
    const spacing = tall ? 40 : 34;
    let acc = hash(i, 9) * spacing;
    let side = hash(i, 11) < 0.5 ? 1 : -1;
    for (let k = s; k < e; k++) {
      const x1 = px[k],
        z1 = pz[k];
      let dx = px[k + 1] - x1,
        dz = pz[k + 1] - z1;
      const len = Math.hypot(dx, dz);
      if (len < 1e-3) continue;
      dx /= len;
      dz /= len;
      let candidate = 0;
      while (acc < len) {
        const index = candidate++;
        const off = hw + 1.3;
        const x = x1 + dx * acc - dz * side * off,
          z = z1 + dz * acc + dx * side * off;
        const inwardX = dz * side,
          inwardZ = -dx * side;
        acc += spacing;
        if (!tall) side = -side;
        if (!allowsAutoLamp(world, ci, cls, x, z)) continue;
        if (nearSurvey(world, x, z)) continue;
        const y = poleGround(world, x, z);
        if (y === null) continue;
        const id = breakableId('lamp', ci, [i, s, k, index].join('.'));
        const lamp = lampAt(world, id, x, y, z, tall, inwardX, inwardZ);
        if (!lamp) continue;
        lamps.push(lamp);
        if (lamps.length - mappedCount === 90) return lamps;
      }
      acc -= len;
    }
  }
  return lamps;
}
