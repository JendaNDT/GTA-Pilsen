import { expect, test } from '@playwright/test';
import { gameUrl } from './game-url.js';

// Prešovská u náměstí: tramvajová kolej leží v sousední dlaždici než asfalt ulice.
const PRESOVSKA = [-104, 112.5];

async function buildAround(page, [x, z]) {
  return page.evaluate(
    async ([x, z]) => {
      const g = window.__game,
        { chunks } = g,
        w = g.world;
      g.player.place(x, z);
      for (let i = 0; i < 6000; i++) {
        const built = chunks.update(x, z, g.camera.far / 1.35, 40, w.groundY(x, z) + 2);
        if (!built && !chunks.pending && !w.structures?.loading) break;
        if (i % 20 === 0) await new Promise((r) => setTimeout(r, 0));
      }
    },
    [x, z],
  );
}

/** Ploché povrchy v bodě: [druh, dlaždice] všech trojúhelníků asfaltu, které ho kryjí. */
async function asphaltLayers(page, [x, z]) {
  return page.evaluate(
    ([x, z]) => {
      const g = window.__game,
        layers = [];
      for (const ch of g.chunks.chunks.values()) {
        const mesh = ch.asphalt;
        if (!mesh) continue;
        const pos = mesh.geometry.attributes.position,
          idx = mesh.geometry.index,
          layout = mesh.geometry.attributes.roadLayout;
        for (let t = 0; t < idx.count; t += 3) {
          const [a, b, c] = [0, 1, 2].map((o) => idx.getX(t + o));
          const ax = pos.getX(a),
            az = pos.getZ(a),
            bx = pos.getX(b),
            bz = pos.getZ(b),
            cx = pos.getX(c),
            cz = pos.getZ(c);
          const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
          if (Math.abs(d) < 1e-9) continue;
          const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d,
            l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
          if (l1 < 0 || l2 < 0 || l1 + l2 > 1) continue;
          // asfalt ulice nese šířku vozovky; tramvajový pás a rohy ne
          layers.push([layout.getY(a) !== 0 ? 'ulice' : 'jiny pas', ch.ci]);
        }
      }
      return layers;
    },
    [x, z],
  );
}

test('v Prešovské leží koleje v asfaltu ulice bez tramvajového pásu navrch', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const layersAt = async (extra) => {
    await page.goto(gameUrl(`/?debug&adapt=0&quality=medium&traffic=0&date=2026-11-09&hour=10${extra}`));
    await page.waitForFunction(() => window.__ready);
    await buildAround(page, PRESOVSKA);
    return asphaltLayers(page, PRESOVSKA);
  };
  // původně: přes asfalt ulice ležel tramvajový pás ze sousední dlaždice
  const original = await layersAt('&obraz=puvodni');
  expect(original.filter(([kind]) => kind === 'ulice').length, JSON.stringify(original)).toBeGreaterThan(0);
  const bed = original.find(([kind]) => kind === 'jiny pas'),
    road = original.find(([kind]) => kind === 'ulice');
  expect(bed, JSON.stringify(original)).toBeTruthy();
  expect(bed[1]).not.toBe(road[1]);
  const now = await layersAt('');
  expect(now.filter(([kind]) => kind === 'ulice').length, JSON.stringify(now)).toBeGreaterThan(0);
  expect(
    now.filter(([kind]) => kind !== 'ulice'),
    JSON.stringify(now),
  ).toEqual([]);
  // koleje zůstávají
  const rails = await page.evaluate(
    ([x, z]) =>
      [...window.__game.chunks.chunks.values()].some((ch) => {
        const pos = ch.marks?.geometry.attributes.position;
        if (!pos) return false;
        for (let i = 0; i < pos.count; i++) if (Math.hypot(pos.getX(i) - x, pos.getZ(i) - z) < 4) return true;
        return false;
      }),
    PRESOVSKA,
  );
  expect(rails).toBe(true);
  // sousední dlaždice mají pevné pořadí asfaltu
  const orders = await page.evaluate(() => {
    const g = window.__game,
      cols = g.world.cols,
      byTile = new Map();
    for (const ch of g.chunks.chunks.values()) if (ch.asphalt) byTile.set(ch.ci, ch.asphalt.renderOrder);
    let pairs = 0,
      differ = 0;
    for (const [ci, order] of byTile) {
      for (const other of [ci + 1, ci + cols]) {
        if (!byTile.has(other) || (other === ci + 1 && (ci + 1) % cols === 0)) continue;
        pairs++;
        if (byTile.get(other) !== order) differ++;
      }
    }
    return { pairs, differ };
  });
  expect(orders.pairs).toBeGreaterThan(0);
  expect(orders.differ).toBe(orders.pairs);
  expect(errors).toEqual([]);
});

test('vysoká předvolba doostří obraz, filtruje zemi ostře a ?obraz=puvodni vrátí původní obraz', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const read = () =>
    page.evaluate(() => {
      const g = window.__game;
      const tile = [...g.chunks.chunks.values()].find((ch) => ch.tex);
      return {
        sharpen: Boolean(g.postfx?.sharpen),
        antialias: g.postfx?.antialias,
        anisotropy: tile?.tex.anisotropy,
        max: g.renderer.getMaxAnisotropy(),
      };
    });
  await page.goto(gameUrl('/?debug&adapt=0&quality=high&view=350&date=2026-11-09&hour=10'));
  await page.waitForFunction(() => window.__ready);
  const now = await read();
  if (now.antialias === 'traa') expect(now.sharpen).toBe(true);
  expect(now.anisotropy).toBe(Math.min(16, now.max));
  await page.goto(gameUrl('/?debug&adapt=0&quality=high&view=350&date=2026-11-09&hour=10&obraz=puvodni'));
  await page.waitForFunction(() => window.__ready);
  const original = await read();
  expect(original.sharpen).toBe(false);
  expect(original.anisotropy).toBe(Math.min(4, original.max));
  expect(errors).toEqual([]);
});

test('nízká předvolba kreslí na počítači v plném rozlišení', async ({ page }) => {
  await page.goto(gameUrl('/?debug&adapt=0&quality=low&view=350&date=2026-11-09&hour=10'));
  await page.waitForFunction(() => window.__ready);
  expect(await page.evaluate(() => window.__game.renderer.getPixelRatio())).toBe(1);
  await page.goto(gameUrl('/?debug&adapt=0&quality=low&view=350&date=2026-11-09&hour=10&obraz=puvodni'));
  await page.waitForFunction(() => window.__ready);
  expect(await page.evaluate(() => window.__game.renderer.getPixelRatio())).toBe(0.75);
});

// V každém místě ležel bod na tramvajovém pásu dřív v ploše zvýšeného chodníku.
const tramSidewalkSites = [
  {
    name: 'Slovanská',
    tracks: [
      [754.05, 1107.71],
      [746.04, 1109.25],
    ],
    walks: [
      [747.71, 1090.54],
      [735.59, 1097.56],
    ],
  },
  { name: 'Lidická', tracks: [[-166.75, -2364.31]], walks: [[-168.87, -2364.44]] },
  { name: 'Skvrňanská', tracks: [[-1384.345, 140]], walks: [[-1382.33, 141.54]] },
];

for (const { name, tracks, walks } of tramSidewalkSites) {
  test(`${name} – tramvajový pás zůstane volný a vedle něj je chodník`, async ({ page }) => {
    await page.goto(gameUrl('/?debug&adapt=0&quality=high&traffic=0&view=450'));
    await page.waitForFunction(() => window.__ready);
    await buildAround(page, tracks[0]);
    const coverage = await page.evaluate(
      ({ tracks, walks }) => {
        const { chunks, world } = window.__game;
        const covers = (mesh, x, z) => {
          if (!mesh?.visible) return false;
          const {
            index,
            attributes: { position },
          } = mesh.geometry;
          for (let t = 0; t < (index?.count ?? position.count); t += 3) {
            const a = index?.getX(t) ?? t,
              b = index?.getX(t + 1) ?? t + 1,
              c = index?.getX(t + 2) ?? t + 2;
            const ax = position.getX(a),
              az = position.getZ(a);
            const bx = position.getX(b),
              bz = position.getZ(b);
            const cx = position.getX(c),
              cz = position.getZ(c);
            const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
            if (Math.abs(det) < 1e-9) continue;
            const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det;
            const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det;
            if (u >= 0 && v >= 0 && u + v <= 1) return true;
          }
          return false;
        };
        const tiles = [...chunks.chunks.values()];
        const sidewalkAt = ([x, z]) => tiles.some((ch) => covers(ch.sidewalks, x, z));
        return {
          paved: tracks.map(([x, z]) => tiles.some((ch) => covers(ch.asphalt, x, z))),
          blocked: tracks.map(sidewalkAt),
          raised: tracks.map(([x, z]) => Number.isFinite(world.sidewalkY(x, z))),
          walks: walks.map(sidewalkAt),
        };
      },
      { tracks, walks },
    );
    expect(coverage.paved).toEqual(tracks.map(() => true));
    expect(coverage.blocked).toEqual(tracks.map(() => false));
    expect(coverage.raised).toEqual(tracks.map(() => false));
    expect(coverage.walks).toEqual(walks.map(() => true));
  });
}

// Body na skutečném okraji asfaltu, kde ve výchozím obraze vystupoval terén.
const roadEdgeSites = [
  ['Karlovarská', -258.382, -1020.939],
  ['Kaplířova', -946.41, 2299.325],
  ['Zahradní', 543.155, 1186.901],
];

for (const [street, x, z] of roadEdgeSites) {
  test(`${street} – terén zůstává pod asfaltem i u okraje vozovky`, async ({ page }) => {
    await page.goto(gameUrl('/?debug&adapt=0&quality=high&view=550&date=2026-11-13&hour=11'));
    await page.waitForFunction(() => window.__ready);
    await buildAround(page, [x, z]);
    const result = await page.evaluate(
      ({ x, z, checkSeam }) => {
        const { chunks, world } = window.__game;
        const height = (mesh, x, z, road = false) => {
          const geo = mesh?.geometry;
          let surface = road ? Infinity : -Infinity;
          if (!geo?.index) return surface;
          const {
            index,
            attributes: { position, roadLayout },
          } = geo;
          for (let i = 0; i < index.count; i += 3) {
            const a = index.getX(i),
              b = index.getX(i + 1),
              c = index.getX(i + 2);
            if (road && !roadLayout?.getY(a)) continue;
            const ax = position.getX(a),
              az = position.getZ(a),
              bx = position.getX(b);
            const bz = position.getZ(b),
              cx = position.getX(c),
              cz = position.getZ(c);
            const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
            if (Math.abs(det) < 1e-9) continue;
            const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / det;
            const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / det;
            if (Math.min(u, v, 1 - u - v) < -1e-6) continue;
            const y = u * position.getY(a) + v * position.getY(b) + (1 - u - v) * position.getY(c);
            surface = road ? Math.min(surface, y) : Math.max(surface, y);
          }
          return surface;
        };
        const tile = chunks.chunks.get(world.chunkIndex(x, z));
        const terrainOf = (tile) => tile?.group.children.find((mesh) => mesh.material === tile.terrainMat);
        // U napojení se mohou překrývat dva pásy v téže výškové úrovni. Volný musí zůstat i nižší.
        const asphalt = Math.min(...[...chunks.chunks.values()].map((ch) => height(ch.asphalt, x, z, true)));
        const terrain = height(terrainOf(tile), x, z);
        let seam = null;
        if (checkSeam) {
          // Karlovarská protíná společnou hranici dlaždic. Srovnáme i body mezi jejich uzly.
          const edge = terrainOf(tile).geometry.attributes.position.getZ(0);
          const next = chunks.chunks.get(world.chunkIndex(x, edge - 0.5));
          const pairs = [tile, next].map((t) => [-8, -4, 0].map((shift) => height(terrainOf(t), x + shift, edge)));
          seam = Math.max(...pairs[0].map((y, i) => Math.abs(y - pairs[1][i])));
        }
        return { asphalt, terrain, seam };
      },
      { x, z, checkSeam: street === 'Karlovarská' },
    );
    expect(Number.isFinite(result.asphalt)).toBe(true);
    expect(Number.isFinite(result.terrain)).toBe(true);
    expect(result.terrain - result.asphalt, JSON.stringify(result)).toBeLessThanOrEqual(-0.01);
    if (street === 'Karlovarská') expect(result.seam, JSON.stringify(result)).toBeLessThan(0.025);
  });
}
