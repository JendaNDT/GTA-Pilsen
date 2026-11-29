import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import test from 'node:test';
import { sampleBounds, sampleSite } from './helpers/site-samples.js';
import { worldFixture } from './helpers/world-fixture.js';

test('kolize, střechy a paprsky kolem šesti míst souhlasí s výchozí hrou', async () => {
  const root = new URL('./golden/', import.meta.url);
  const record = process.env.MISTA_ZAPSAT === '1';
  const manifest = new URL('mista.json', root);
  const previous = record ? {} : JSON.parse(await readFile(manifest, 'utf8'));
  const world = await worldFixture();
  const summary = {};
  for (const [name, bounds] of Object.entries(sampleBounds(world))) {
    const { points, rays, digest, ...grid } = sampleSite(world, bounds);
    summary[name] = { ...grid, rays: rays.length, digest };
    const path = new URL('mista-' + name + '.gz', root);
    if (record) {
      const rayBytes = Buffer.alloc(rays.length * 4);
      rays.forEach((d, i) => rayBytes.writeInt32LE(d, i * 4));
      await writeFile(path, gzipSync(Buffer.concat([points, rayBytes]), { level: 9 }));
    } else if (digest !== previous[name]?.digest) {
      assert.equal(grid.columns, previous[name]?.columns, name + ' · šířka mřížky');
      assert.equal(grid.rows, previous[name]?.rows, name + ' · výška mřížky');
      const expected = gunzipSync(await readFile(path));
      for (let i = 0; i < points.length / 4; i++) {
        const x = grid.xmin + (i % grid.columns) / 2;
        const z = grid.zmin + Math.floor(i / grid.columns) / 2;
        assert.equal(points.readUInt32LE(4 * i), expected.readUInt32LE(4 * i), name + ' · bod ' + x + ', ' + z);
      }
      rays.forEach((d, i) => assert.equal(d, expected.readInt32LE(points.length + 4 * i), name + ' · paprsek ' + i));
    }
  }
  if (record) await writeFile(manifest, JSON.stringify(summary, null, 2) + '\n');
  else assert.deepEqual(summary, previous);
});
