// Výběr bloků ortofota ČÚZK pro 2D mapu a šetrná LRU mezipaměť se sdílením 3D bloků.
import { CHUNK, PARAMS } from '../config.js';
import { clamp } from '../util/math.js';

export const CHUNKS_PER_BLOCK = 4;
export const DEFAULT_MAX_BLOCKS = 16;

export function readMapStyle(raw) {
  return raw === 'aerial' ? 'aerial' : 'vector';
}

export function aerialAllowed(params = PARAMS) {
  return params?.get?.('orthophoto') !== '0' && params?.get?.('mapaOrtofoto') !== '0';
}

export function visibleOrthophotoBlocks(bounds, world, maxBlocks = DEFAULT_MAX_BLOCKS) {
  const chunk = world.chunk ?? CHUNK;
  const blockMeters = chunk * CHUNKS_PER_BLOCK;
  const maxBlockX = Math.max(0, Math.ceil(world.cols / CHUNKS_PER_BLOCK) - 1);
  const maxBlockZ = Math.max(0, Math.ceil(world.rows / CHUNKS_PER_BLOCK) - 1);
  const minBx = clamp(Math.floor((bounds.minX - world.minX) / blockMeters), 0, maxBlockX);
  const maxBx = clamp(Math.floor((bounds.maxX - world.minX) / blockMeters), 0, maxBlockX);
  const minBz = clamp(Math.floor((bounds.minZ - world.minZ) / blockMeters), 0, maxBlockZ);
  const maxBz = clamp(Math.floor((bounds.maxZ - world.minZ) / blockMeters), 0, maxBlockZ);
  const count = (maxBx - minBx + 1) * (maxBz - minBz + 1);
  if (count > maxBlocks) return { zoomedOut: true, count, blocks: [] };

  const cx = (bounds.minX + bounds.maxX) / 2;
  const cz = (bounds.minZ + bounds.maxZ) / 2;
  const blocks = [];
  for (let bz = minBz; bz <= maxBz; bz++) {
    for (let bx = minBx; bx <= maxBx; bx++) {
      const x = world.minX + bx * blockMeters;
      const z = world.minZ + bz * blockMeters;
      blocks.push({
        key: `${bx}_${bz}`,
        bx,
        bz,
        x,
        z,
        size: blockMeters,
        dist2: (x + blockMeters / 2 - cx) ** 2 + (z + blockMeters / 2 - cz) ** 2,
      });
    }
  }
  blocks.sort((a, b) => a.dist2 - b.dist2);
  return { zoomedOut: false, count, blocks };
}

export class MapAerialCache {
  constructor(
    world,
    sharedOrthophoto = null,
    {
      maxRequests = 4,
      capacity = 24,
      maxBlocks = DEFAULT_MAX_BLOCKS,
      onUpdate = null,
      fetchFile = null,
      decode = null,
    } = {},
  ) {
    this.world = world;
    this.shared = sharedOrthophoto;
    this.maxRequests = Math.max(1, maxRequests);
    this.capacity = Math.max(4, capacity);
    this.maxBlocks = Math.max(4, maxBlocks);
    this.onUpdate = onUpdate;
    this.fetchFile = fetchFile ?? sharedOrthophoto?.fetchFile ?? ((url, options) => fetch(url, options));
    this.decode = decode ?? sharedOrthophoto?.decode ?? ((blob) => createImageBitmap(blob));
    // Pouze vlastní kopie 2D mapy – nikdy nevoláme close() na bitmapách z 3D mezipaměti.
    this.cache = new Map();
    this.inflight = new Map();
    this.wanted = [];
    this.wantedSet = new Set();
    this.failed = new Set();
    this.loadingManifest = false;
  }

  get available() {
    return Boolean(this.shared && this.shared.blocks !== null);
  }

  getBitmap(key) {
    const sharedBitmap = this.shared?.cache?.get(key);
    if (sharedBitmap) return sharedBitmap;
    const own = this.cache.get(key);
    if (!own) return null;
    this.cache.delete(key);
    this.cache.set(key, own);
    return own;
  }

  sync(keys = []) {
    if (!this.shared) return;
    this.wanted = keys;
    this.wantedSet = new Set(keys);

    // Zrušit požadavky, které odjely mimo aktuální výřez mapy.
    for (const [key, controller] of this.inflight) {
      if (!this.wantedSet.has(key)) {
        controller.abort();
        this.inflight.delete(key);
      }
    }

    if (this.shared.blocks === undefined) {
      if (!this.loadingManifest) {
        this.loadingManifest = true;
        void Promise.resolve(this.shared.load?.()).finally(() => {
          this.loadingManifest = false;
          this.pump();
          this.onUpdate?.();
        });
      }
      return;
    }
    this.pump();
  }

  pump() {
    const catalog = this.shared?.blocks;
    if (!catalog) return;
    for (const key of this.wanted) {
      if (this.inflight.size >= this.maxRequests) break;
      if (!catalog.has(key)) continue;
      if (this.shared.cache?.has(key) || this.cache.has(key) || this.inflight.has(key) || this.failed.has(key)) {
        continue;
      }
      const controller = new AbortController();
      this.inflight.set(key, controller);
      void this._fetchBlock(key, catalog.get(key), controller);
    }
  }

  async _fetchBlock(key, file, controller) {
    try {
      const url = (this.shared.base ?? '/detail/orthophoto/') + file;
      const response = await this.fetchFile(url, { signal: controller.signal });
      if (!response.ok) throw new Error(`Ortofoto ${response.status}`);
      const bitmap = await this.decode(await response.blob());
      if (controller.signal.aborted || !this.wantedSet.has(key)) {
        bitmap?.close?.();
        return;
      }
      this.cache.set(key, bitmap);
      this._evictOverflow();
      this.onUpdate?.();
    } catch (error) {
      if (!controller.signal.aborted && error?.name !== 'AbortError') this.failed.add(key);
    } finally {
      if (this.inflight.get(key) === controller) this.inflight.delete(key);
      this.pump();
    }
  }

  _evictOverflow() {
    while (this.cache.size > this.capacity) {
      let evicted = false;
      for (const [key, bitmap] of this.cache) {
        if (this.wantedSet.has(key)) continue;
        bitmap?.close?.();
        this.cache.delete(key);
        evicted = true;
        break;
      }
      if (!evicted) {
        const [oldest, bitmap] = this.cache.entries().next().value;
        bitmap?.close?.();
        this.cache.delete(oldest);
      }
    }
  }

  clear() {
    for (const controller of this.inflight.values()) controller.abort();
    this.inflight.clear();
    this.wanted = [];
    this.wantedSet.clear();
    this.failed.clear();
    for (const bitmap of this.cache.values()) bitmap?.close?.();
    this.cache.clear();
  }
}
