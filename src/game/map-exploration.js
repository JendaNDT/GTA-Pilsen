// Kompaktní mřížka prozkoumanosti území (256 m buňky) a výběr objevitelských cílů na 2D mapě.
import { CHUNK } from '../config.js';
import { clamp } from '../util/math.js';

const MAX_ENCODED_LENGTH = 16_384;
const BASE64_PATTERN = /^[A-Za-z0-9+/=]+$/;
const PLACE_TYPES = new Set(['city', 'town', 'village', 'suburb']);
const MOVE_STEP = 40;

export function encodeBits(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

export function decodeBits(encoded, expectedLength) {
  if (typeof encoded !== 'string' || !encoded || encoded.length > MAX_ENCODED_LENGTH || !BASE64_PATTERN.test(encoded)) {
    return null;
  }
  try {
    const binary = atob(encoded);
    if (binary.length !== expectedLength) return null;
    const out = new Uint8Array(expectedLength);
    for (let i = 0; i < expectedLength; i++) out[i] = binary.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

export function readExplored(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const { cols, rows, bits } = raw;
  if (!Number.isSafeInteger(cols) || !Number.isSafeInteger(rows) || cols <= 0 || rows <= 0) return null;
  if (cols > 512 || rows > 512) return null;
  const byteLength = Math.ceil((cols * rows) / 8);
  if (!decodeBits(bits, byteLength)) return null;
  return { cols, rows, bits };
}

export function formatExploredPercent(visited, total) {
  if (!total || visited <= 0) return '0 %';
  const raw = Math.min(100, (visited / total) * 100);
  if (raw < 10) return raw.toLocaleString('cs-CZ', { maximumFractionDigits: 1 }) + ' %';
  return Math.round(raw) + ' %';
}

export class MapExploration {
  constructor(world, cellSize = CHUNK) {
    this.cellSize = cellSize;
    this.minX = world.minX;
    this.minZ = world.minZ;
    this.cols = world.cols;
    this.rows = world.rows;
    this.bits = new Uint8Array(Math.ceil((this.cols * this.rows) / 8));
    this.playMinCol = clamp(Math.floor((world.playMinX - this.minX) / cellSize), 0, this.cols - 1);
    this.playMaxCol = clamp(Math.floor((world.playMaxX - this.minX) / cellSize), 0, this.cols - 1);
    this.playMinRow = clamp(Math.floor((world.playMinZ - this.minZ) / cellSize), 0, this.rows - 1);
    this.playMaxRow = clamp(Math.floor((world.playMaxZ - this.minZ) / cellSize), 0, this.rows - 1);
    this.playableTotal = Math.max(1, (this.playMaxCol - this.playMinCol + 1) * (this.playMaxRow - this.playMinRow + 1));
    this.visitedCount = 0;
    this.revision = 0;
    this.lastX = NaN;
    this.lastZ = NaN;
  }

  _inPlayable(col, row) {
    return col >= this.playMinCol && col <= this.playMaxCol && row >= this.playMinRow && row <= this.playMaxRow;
  }

  _recount() {
    let count = 0;
    for (let r = this.playMinRow; r <= this.playMaxRow; r++) {
      for (let c = this.playMinCol; c <= this.playMaxCol; c++) {
        if (this.isExplored(c, r)) count++;
      }
    }
    this.visitedCount = count;
  }

  reset() {
    this.bits.fill(0);
    this.visitedCount = 0;
    this.lastX = NaN;
    this.lastZ = NaN;
    this.revision++;
  }

  isExplored(col, row) {
    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return false;
    const idx = row * this.cols + col;
    return Boolean(this.bits[idx >> 3] & (1 << (idx & 7)));
  }

  isPointExplored(x, z) {
    const col = Math.floor((x - this.minX) / this.cellSize);
    const row = Math.floor((z - this.minZ) / this.cellSize);
    return this.isExplored(col, row);
  }

  _setCell(col, row) {
    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return false;
    const idx = row * this.cols + col;
    const mask = 1 << (idx & 7);
    if (this.bits[idx >> 3] & mask) return false;
    this.bits[idx >> 3] |= mask;
    if (this._inPlayable(col, row)) this.visitedCount++;
    return true;
  }

  markCircle(x, z, radius = 260) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    const cs = this.cellSize;
    const minC = clamp(Math.floor((x - radius - this.minX) / cs), 0, this.cols - 1);
    const maxC = clamp(Math.floor((x + radius - this.minX) / cs), 0, this.cols - 1);
    const minR = clamp(Math.floor((z - radius - this.minZ) / cs), 0, this.rows - 1);
    const maxR = clamp(Math.floor((z + radius - this.minZ) / cs), 0, this.rows - 1);
    const r2 = radius * radius;
    let changed = this._setCell(
      clamp(Math.floor((x - this.minX) / cs), 0, this.cols - 1),
      clamp(Math.floor((z - this.minZ) / cs), 0, this.rows - 1),
    );
    for (let r = minR; r <= maxR; r++) {
      const cz = this.minZ + (r + 0.5) * cs;
      const dz2 = (cz - z) ** 2;
      for (let c = minC; c <= maxC; c++) {
        const cx = this.minX + (c + 0.5) * cs;
        if ((cx - x) ** 2 + dz2 <= r2 && this._setCell(c, r)) changed = true;
      }
    }
    if (changed) this.revision++;
    return changed;
  }

  record(x, z, mode = 'foot') {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
    if (Number.isFinite(this.lastX) && Math.hypot(x - this.lastX, z - this.lastZ) < MOVE_STEP) return false;
    this.lastX = x;
    this.lastZ = z;
    return this.markCircle(x, z, mode === 'heli' ? 420 : 260);
  }

  stats() {
    return {
      visited: this.visitedCount,
      total: this.playableTotal,
      percent: Math.min(100, (this.visitedCount / this.playableTotal) * 100),
      label: formatExploredPercent(this.visitedCount, this.playableTotal),
    };
  }

  placeProgress(places = []) {
    let visited = 0,
      total = 0;
    for (const [x, z, , type] of places) {
      if (!PLACE_TYPES.has(type)) continue;
      const col = Math.floor((x - this.minX) / this.cellSize);
      const row = Math.floor((z - this.minZ) / this.cellSize);
      if (!this._inPlayable(col, row)) continue;
      total++;
      if (this.isExplored(col, row)) visited++;
    }
    return { visited, total };
  }

  snapshot() {
    return { cols: this.cols, rows: this.rows, bits: encodeBits(this.bits) };
  }

  load(saved, { focus = null, landmarks = [] } = {}) {
    const decoded =
      saved && saved.cols === this.cols && saved.rows === this.rows ? decodeBits(saved.bits, this.bits.length) : null;
    if (decoded) {
      this.bits.set(decoded);
      this._recount();
      this.lastX = NaN;
      this.lastZ = NaN;
      this.revision++;
      return;
    }
    this.reset();
    if (focus) this.markCircle(focus.x, focus.z, 260);
    for (const lm of landmarks) {
      if (lm.found) this.markCircle(lm.x, lm.z, 260);
    }
  }
}

export function nearestUnfoundLandmark(landmarks = [], focus = { x: 0, z: 0 }) {
  let best = null,
    bestDist = Infinity;
  for (const lm of landmarks) {
    if (lm.found) continue;
    const d = (lm.x - focus.x) ** 2 + (lm.z - focus.z) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = lm;
    }
  }
  return best ? { ...best, landmark: true } : null;
}

export function pickSurpriseTarget({ landmarks = [], places = [], exploration = null, lastName = null, random }) {
  const unfoundLandmarks = landmarks.filter((lm) => !lm.found).map((lm) => ({ ...lm, landmark: true }));
  let candidates = unfoundLandmarks;
  if (!candidates.length && exploration) {
    candidates = places
      .filter(([x, z, , type]) => PLACE_TYPES.has(type) && !exploration.isPointExplored(x, z))
      .map(([x, z, name]) => ({ x, z, name }));
  }
  if (!candidates.length) {
    candidates = landmarks.map((lm) => ({ ...lm, landmark: true }));
  }
  if (!candidates.length) return null;
  const filtered = lastName && candidates.length > 1 ? candidates.filter((c) => c.name !== lastName) : candidates;
  const pool = filtered.length ? filtered : candidates;
  const r = clamp(Number(random?.() ?? 0), 0, 0.9999999);
  return pool[Math.floor(r * pool.length)];
}
