import assert from 'node:assert/strict';
import test from 'node:test';
import { MapAerialCache, aerialAllowed, readMapStyle, visibleOrthophotoBlocks } from '../src/game/map-aerial.js';

const WORLD = { minX: -16_000, minZ: -9_500, cols: 130, rows: 77, chunk: 256 };

test('výběr bloků spočítá přesné souřadnice, seřadí od středu a při oddálení vrátí zoomedOut', () => {
  const close = visibleOrthophotoBlocks({ minX: -500, minZ: -500, maxX: 500, maxZ: 500 }, WORLD, 16);
  assert.equal(close.zoomedOut, false);
  assert.ok(close.blocks.length >= 1 && close.blocks.length <= 4);
  for (const b of close.blocks) {
    assert.equal(b.size, 1024);
    assert.equal(b.x, WORLD.minX + b.bx * 1024);
    assert.equal(b.z, WORLD.minZ + b.bz * 1024);
  }
  for (let i = 1; i < close.blocks.length; i++) {
    assert.ok(close.blocks[i].dist2 >= close.blocks[i - 1].dist2);
  }

  const wide = visibleOrthophotoBlocks({ minX: -15_000, minZ: -9_000, maxX: 15_000, maxZ: 9_000 }, WORLD, 16);
  assert.equal(wide.zoomedOut, true);
  assert.deepEqual(wide.blocks, []);
  assert.ok(wide.count > 100);
});

test('mezipaměť sdílí 3D bitmapy bez jejich uvolnění, dodržuje LRU kapacitu a přežije výpadek sítě', async () => {
  const closed = [];
  const sharedBitmap = {
    id: 'shared',
    close: () => closed.push('shared'),
  };
  const shared = {
    base: '/detail/orthophoto/',
    blocks: new Map([
      ['0_0', '0_0.webp'],
      ['1_0', '1_0.webp'],
      ['2_0', '2_0.webp'],
      ['3_0', '3_0.webp'],
      ['4_0', '4_0.webp'],
      ['5_0', '5_0.webp'],
    ]),
    cache: new Map([['0_0', sharedBitmap]]),
  };

  let updates = 0;
  const aerial = new MapAerialCache(WORLD, shared, {
    maxRequests: 2,
    capacity: 4,
    onUpdate: () => updates++,
    fetchFile: async (url) => {
      if (url.endsWith('5_0.webp')) return { ok: false, status: 503 };
      return { ok: true, blob: async () => url };
    },
    decode: async (tag) => ({ tag, close: () => closed.push(tag) }),
  });

  // Sdílená bitmapa z 3D světa je ihned dostupná.
  assert.equal(aerial.getBitmap('0_0'), sharedBitmap);

  // Načíst 4 vlastní bloky a jeden selhávající blok (nesmí vyhodit výjimku).
  aerial.sync(['1_0', '2_0', '3_0', '4_0', '5_0']);
  await new Promise((resolve) => setTimeout(resolve, 25));

  assert.ok(aerial.getBitmap('1_0'));
  assert.ok(aerial.getBitmap('4_0'));
  assert.equal(aerial.getBitmap('5_0'), null);
  assert.ok(aerial.failed.has('5_0'));
  assert.ok(updates >= 4);

  // Vyčištění při zavření mapy uvolní vlastní bitmapy, ale NIKDY sdílenou 3D bitmapu!
  aerial.clear();
  assert.equal(aerial.cache.size, 0);
  assert.equal(closed.includes('shared'), false);
  assert.equal(closed.length, 4);
});

test('readMapStyle a aerialAllowed vracejí bezpečné výchozí hodnoty a respektují diagnostické parametry', () => {
  assert.equal(readMapStyle('aerial'), 'aerial');
  for (const raw of ['vector', '', null, undefined, 123, 'sat']) assert.equal(readMapStyle(raw), 'vector');

  assert.equal(aerialAllowed(new URLSearchParams('')), true);
  assert.equal(aerialAllowed(new URLSearchParams('mapaOrtofoto=0')), false);
  assert.equal(aerialAllowed(new URLSearchParams('orthophoto=0')), false);
});

test('posun mimo výřez a zavření mapy zruší rozběhlé požadavky a LRU uvolní přebytečné bitmapy', async () => {
  const aborted = [];
  const closed = [];
  const pending = new Map();
  const shared = {
    base: '/detail/orthophoto/',
    blocks: new Map([
      ['0_0', '0_0.webp'],
      ['1_0', '1_0.webp'],
      ['2_0', '2_0.webp'],
      ['3_0', '3_0.webp'],
      ['4_0', '4_0.webp'],
      ['5_0', '5_0.webp'],
    ]),
    cache: new Map(),
  };

  const aerial = new MapAerialCache(WORLD, shared, {
    maxRequests: 2,
    capacity: 4,
    fetchFile: (url, { signal }) =>
      new Promise((resolve, reject) => {
        signal.addEventListener('abort', () => {
          aborted.push(url);
          reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
        });
        pending.set(url, () => resolve({ ok: true, blob: async () => url }));
      }),
    decode: async (tag) => ({ tag, close: () => closed.push(tag) }),
  });

  // Rozběhneme dva požadavky a pak posuneme mapu jinam: staré se musí zrušit.
  aerial.sync(['0_0', '1_0']);
  assert.equal(aerial.inflight.size, 2);
  aerial.sync(['2_0', '3_0']);
  assert.equal(aborted.length, 2);
  assert.ok(aborted.some((u) => u.endsWith('0_0.webp')));
  assert.ok(aborted.some((u) => u.endsWith('1_0.webp')));

  // Dokončíme 4 bloky, pak požádáme o 5. blok (přetečení LRU kapacity 4).
  for (const key of ['2_0', '3_0']) pending.get(`/detail/orthophoto/${key}.webp`)();
  await new Promise((resolve) => setTimeout(resolve, 15));
  aerial.sync(['4_0', '5_0']);
  for (const key of ['4_0', '5_0']) pending.get(`/detail/orthophoto/${key}.webp`)();
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(aerial.cache.size, 4);

  // Přidáme ještě 0_0: celková kapacita je 4, jeden mimo výřez musí být uvolněn přes close().
  aerial.sync(['0_0']);
  pending.get('/detail/orthophoto/0_0.webp')();
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(aerial.cache.size, 4);
  assert.equal(closed.length, 1);

  // Zavření mapy zruší i případný nový rozběhlý požadavek a uvolní zbývající 4 bitmapy.
  aerial.sync(['1_0']);
  assert.equal(aerial.inflight.size, 1);
  aerial.clear();
  assert.equal(aerial.inflight.size, 0);
  assert.equal(aerial.cache.size, 0);
  assert.ok(aborted.some((u) => u.endsWith('1_0.webp')));
  assert.equal(closed.length, 5);
});

test('2D mapa počká na už rozběhlé Orthophoto.load() a po načtení katalogu hned stáhne viditelné bloky', async () => {
  const { Orthophoto } = await import('../src/world/orthophoto.js');
  let finishManifest;
  const manifestPromise = new Promise((resolve) => {
    finishManifest = resolve;
  });
  const sha = 'a'.repeat(64);
  const ortho = new Orthophoto(
    {
      origin: [WORLD.minX, WORLD.minZ],
      cols: WORLD.cols,
      rows: WORLD.rows,
      chunk: WORLD.chunk,
      fingerprints: { terrain: 't1', land: 'l1' },
    },
    12,
    {
      base: './detail/orthophoto/',
      fetchFile: async (url) => {
        if (url.endsWith('index.json')) {
          await manifestPromise;
          return {
            ok: true,
            json: async () => ({
              version: 1,
              crs: 'EPSG:5514',
              metersPerPixel: 2,
              blockMeters: 1024,
              origin: [WORLD.minX, WORLD.minZ],
              sources: { terrain: 't1', land: 'l1' },
              blocks: { '0_0': { file: '0_0.webp', sha256: sha, bytes: 100 } },
            }),
          };
        }
        return { ok: true, blob: async () => url };
      },
      decode: async (tag) => ({ width: 512, height: 512, tag, close() {} }),
    },
  );

  // 3D svět už spustil načítání katalogu dřív, než hráč přepnul 2D mapu na letecký pohled.
  const firstLoad = ortho.load();
  assert.equal(ortho.loading, true);

  let updates = 0;
  const aerial = new MapAerialCache(WORLD, ortho, {
    onUpdate: () => updates++,
  });
  aerial.sync(['0_0']);

  // Po dokončení katalogu se musí 2D mezipaměť sama probudit a stáhnout blok 0_0.
  finishManifest();
  await firstLoad;
  await new Promise((resolve) => setTimeout(resolve, 25));

  assert.ok(aerial.getBitmap('0_0'));
  assert.ok(updates >= 2);
});
