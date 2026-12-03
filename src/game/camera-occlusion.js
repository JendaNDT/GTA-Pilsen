import { COLL_CELL } from '../config.js';
import { BRIDGE_THICKNESS } from '../world/road-profile.js';

export const buildingOccluder = (id) => `b:${id}`;
export const roadOccluder = (id) => `r:${id}`;
export const railOccluder = (id) => `l:${id}`;

// Průnik dosavadního intervalu s poloprostorem, kde lineární výraz nepřesáhne nulu.
function clip(range, from, to) {
  if (from > 0 && to > 0) return false;
  if (from > 0) range[0] = Math.max(range[0], from / (from - to));
  if (to > 0) range[1] = Math.min(range[1], from / (from - to));
  return range[0] <= range[1];
}

function buildingHit(w, i, start, end) {
  const range = [0, 1];
  if (
    !clip(range, w.bBase[i] - start.y, w.bBase[i] - end.y) ||
    !clip(range, start.y - w.bTop[i], end.y - w.bTop[i]) ||
    !clip(range, w.bMinX[i] - start.x, w.bMinX[i] - end.x) ||
    !clip(range, start.x - w.bMaxX[i], end.x - w.bMaxX[i]) ||
    !clip(range, w.bMinZ[i] - start.z, w.bMinZ[i] - end.z) ||
    !clip(range, start.z - w.bMaxZ[i], end.z - w.bMaxZ[i])
  )
    return false;

  const dx = end.x - start.x;
  const dz = end.z - start.z;
  if (w._pointInBuilding(i, start.x + range[0] * dx, start.z + range[0] * dz)) return true;

  // První bod může ležet v nádvoří. Potom hledáme skutečný průsečík se zdí.
  const { bRing, ringStart } = w.b;
  for (let ring = bRing[i]; ring < bRing[i + 1]; ring++) {
    const first = ringStart[ring],
      last = ringStart[ring + 1];
    let j = last - 1;
    for (let k = first; k < last; j = k++) {
      const ex = w.bvx[k] - w.bvx[j];
      const ez = w.bvz[k] - w.bvz[j];
      const det = dx * ez - dz * ex;
      if (Math.abs(det) < 1e-8) continue;
      const rx = w.bvx[j] - start.x;
      const rz = w.bvz[j] - start.z;
      const t = (rx * ez - rz * ex) / det;
      const u = (rx * dz - rz * dx) / det;
      if (t >= range[0] && t <= range[1] && u >= 0 && u <= 1) return true;
    }
  }
  return false;
}

function deckHit(w, s, start, end) {
  const sg = w.bridgeSeg;
  const x = sg[s],
    z = sg[s + 1],
    y = sg[s + 2];
  const dx = sg[s + 3] - x,
    dz = sg[s + 4] - z;
  const length = Math.hypot(dx, dz);
  if (length < 0.001) return null;
  const nx = dx / length,
    nz = dz / length;
  const along = (p) => ((p.x - x) * nx + (p.z - z) * nz) / length;
  const across = (p) => (p.x - x) * nz - (p.z - z) * nx;
  const width = sg[s + 6];
  const widthChange = (w.bridgeEndWidths.get(s) ?? width) - width;
  const deckY = (t) => y + (sg[s + 5] - y) * t;
  const a = along(start),
    b = along(end);
  const aw = width + a * widthChange,
    bw = width + b * widthChange;
  const ap = across(start),
    bp = across(end);
  const ah = start.y - deckY(a),
    bh = end.y - deckY(b);
  const span = [0, 1];
  if (
    !clip(span, -a - 0.02, -b - 0.02) ||
    !clip(span, a - 1.02, b - 1.02) ||
    !clip(span, ap - aw, bp - bw) ||
    !clip(span, -ap - aw, -bp - bw) ||
    !clip(span, ah - 0.08, bh - 0.08) ||
    !clip(span, -ah - BRIDGE_THICKNESS, -bh - BRIDGE_THICKNESS)
  )
    return null;
  const t = (span[0] + span[1]) / 2;
  return { x: start.x + (end.x - start.x) * t, y: deckY(a + (b - a) * t), z: start.z + (end.z - start.z) * t, t };
}

export function findCameraOccluders(w, start, end) {
  const hits = new Map();
  const xmin = Math.min(start.x, end.x),
    xmax = Math.max(start.x, end.x);
  const zmin = Math.min(start.z, end.z),
    zmax = Math.max(start.z, end.z);
  const seen = new Set();
  for (
    let cz = Math.max(0, Math.floor((zmin - w.minZ) / COLL_CELL));
    cz <= Math.min(w.grows - 1, Math.floor((zmax - w.minZ) / COLL_CELL));
    cz++
  ) {
    for (
      let cx = Math.max(0, Math.floor((xmin - w.minX) / COLL_CELL));
      cx <= Math.min(w.gcols - 1, Math.floor((xmax - w.minX) / COLL_CELL));
      cx++
    ) {
      const c = cz * w.gcols + cx;
      for (let k = w.bCellStart[c]; k < w.bCellStart[c + 1]; k++) {
        const i = w.bCellItems[k];
        if (seen.has(i)) continue;
        seen.add(i);
        if (buildingHit(w, i, start, end)) hits.set(buildingOccluder(i), null);
      }
    }
  }
  seen.clear();
  for (let cx = Math.floor(xmin / COLL_CELL); cx <= Math.floor(xmax / COLL_CELL); cx++) {
    for (let cz = Math.floor(zmin / COLL_CELL); cz <= Math.floor(zmax / COLL_CELL); cz++) {
      for (const s of w.bridgeGrid.get(cx * 8192 + cz) ?? []) {
        if (seen.has(s)) continue;
        seen.add(s);
        const hit = deckHit(w, s, start, end);
        if (!hit) continue;
        const road = w.bridgeRoads[s / 8];
        const rail = w.bridgeRails?.[s / 8];
        const id = road !== undefined ? roadOccluder(road) : rail !== undefined ? railOccluder(rail) : null;
        if (!hits.has(id) || hit.t < hits.get(id).t) hits.set(id, hit);
      }
    }
  }
  return hits;
}

export function advanceOccluder(state, isHit, dt) {
  state.hold = isHit ? 0.15 : Math.max(0, state.hold - dt);
  if (isHit) state.amount = Math.min(1, state.amount + 6 * dt);
  else if (!state.hold) state.amount = Math.max(0, state.amount - 3 * dt);
}
