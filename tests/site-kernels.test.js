import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/world/world.js';
import { ChunkManager } from '../src/world/chunks.js';

test('prostorové dotazy a správa dlaždic nevyžadují seznam konkrétních památek', () => {
  for (const [type, names] of [
    [World, ['collideCircle', 'roofAt', 'raycast']],
    [ChunkManager, ['_step', '_dispose']],
  ]) {
    for (const name of names) {
      assert.doesNotMatch(
        type.prototype[name].toString(),
        /pavilion|plagueColumn|bory|sady|fountain|breweryGate/i,
        name,
      );
    }
  }
});
