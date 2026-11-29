import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { allocationReport, summarizeCollections } from '../tools/frame-allocations.mjs';

test('měření paměti počítá pouze celé pauzy na hlavním vlákně vykreslovače', () => {
  const event = (name, duration, thread = 2) => ({ pid: 4, tid: thread, ph: 'X', name, dur: duration });
  assert.deepEqual(
    summarizeCollections([
      { ph: 'M', name: 'thread_name', pid: 4, tid: 2, args: { name: 'CrRendererMain' } },
      event('MinorGC', 100),
      event('MajorGC', 300),
      event('V8.GC', 500),
      event('MinorGC', 1000, 3),
    ]),
    { minor: 1, major: 1, totalMs: 0.4, maxMs: 0.3, p95Ms: 0.3 },
  );
  assert.equal(summarizeCollections([]).maxMs, 0);
});

test('alokace přičte vestavěnou operaci její funkci a funguje také bez zdrojové mapy', async (t) => {
  const reads = [];
  const server = createServer((request, response) => {
    reads.push(request.url);
    if (request.url === '/hra.js.map?v=2') {
      response.end(JSON.stringify({ version: 3, sources: ['../../src/hra.js'], names: ['sestav'], mappings: 'AAAAA' }));
    } else {
      response.end('<html>Hra</html>');
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const entry = (fn, url, size, children = []) => ({
    callFrame: { functionName: fn, url, lineNumber: 0, columnNumber: 0 },
    selfSize: size,
    children,
  });
  const tree = entry('počátek', '', 0, [
    entry('x', origin + '/hra.js?v=2', 20, [entry('push', '', 30)]),
    entry('x', origin + '/hra.js?v=2', 10),
    entry('bezMapy', origin + '/jina.js', 5),
  ]);
  assert.deepEqual(await allocationReport(tree, origin), [
    { functionName: 'sestav · src/hra.js:1', bytes: 60 },
    { functionName: 'bezMapy · /jina.js:1', bytes: 5 },
  ]);
  assert.deepEqual(reads, ['/hra.js.map?v=2', '/jina.js.map']);
});
