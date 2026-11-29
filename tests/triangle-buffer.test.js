import test from 'node:test';
import assert from 'node:assert/strict';
import { TriangleBuffer } from '../src/physics/triangle-buffer.js';

test('pracovní pole kolizí zachová pořadí i přesnost souřadnic po zvětšení a připojení bloku', () => {
  const buffer = new TriangleBuffer(1),
    a = [1 / 3, 2, 3],
    b = [4, 5, 6],
    c = [7, 8, 9];
  buffer.triangle(a, b, c);
  buffer.append(new Float32Array([10, 11, 12, 13, 14, 15]));
  const first = buffer.snapshot();
  assert.deepEqual(first, Float32Array.from([...a, ...b, ...c, 10, 11, 12, 13, 14, 15]));
  buffer.length = 0;
  buffer.append([0]);
  assert.deepEqual(buffer.snapshot(), new Float32Array([0]));
  assert.equal(first[0], Math.fround(a[0]));
  buffer.length = 0;
  assert.equal(buffer.snapshot().length, 0);
});
