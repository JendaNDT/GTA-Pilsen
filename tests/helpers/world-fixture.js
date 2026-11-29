import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { loadAll } from '../../src/data.js';
import { World } from '../../src/world/world.js';
import { Heritage } from '../../src/world/heritage.js';

const publicRoot = new URL('../../public/', import.meta.url);

// Stejná maska, kterou na výchozí revizi vykreslil prohlížeč z distribuovaných ploch.
// Veškeré prostorové indexy a metody sestavuje běžný konstruktor World.
class FixtureWorld extends World {
  _rasterizeLand(_land, size) {
    const mask = gunzipSync(readFileSync(new URL('../golden/maska-povrchu.gz', import.meta.url)));
    if (mask.length !== size * size) throw new Error('Nesouhlasí rozměr masky povrchů.');
    return mask;
  }
}

async function buildWorld() {
  const read = async (path) => new Response(await readFile(new URL(path.slice(1), publicRoot)));
  const data = await loadAll(() => {}, read);
  if (data.orthophotoSources.land !== '3c02653b') throw new Error('Po změně podkladů znovu zaznamenej masku povrchů.');
  const world = new FixtureWorld(data);
  new Heritage(world, data.heritage);
  return world;
}

let cached;

// Testy, které mění indexy světa nebo rozbitné objekty, si vyžádají vlastní instanci.
export function worldFixture({ fresh = false } = {}) {
  if (fresh) return buildWorld();
  return (cached ??= buildWorld());
}
