import test from 'node:test';
import assert from 'node:assert/strict';
import { sunBeamsAllowed, sunBeamStrength } from '../src/world/sun-beams.js';

test('parametr paprsky=0 vypne sluneční paprsky a bez něj jsou povolené', () => {
  assert.equal(sunBeamsAllowed(new URLSearchParams('')), true);
  assert.equal(sunBeamsAllowed(new URLSearchParams('paprsky=1')), true);
  assert.equal(sunBeamsAllowed(new URLSearchParams('paprsky=0')), false);
});

test('sluneční paprsky svítí jen proti slunci ve dne, sílí při nízkém slunci a slábnou při zatažení', () => {
  assert.equal(sunBeamStrength(-0.2, 0.2, 0, 0.3, 0), 0);
  assert.equal(sunBeamStrength(0.9, -0.02, 0, 0.3, 0), 0);
  assert.equal(sunBeamStrength(0.9, 0.2, 1, 0.3, 0), 0);
  const golden = sunBeamStrength(0.95, 0.12, 0, 0.4, 0);
  const noon = sunBeamStrength(0.95, 0.65, 0, 0.4, 0);
  const misty = sunBeamStrength(0.95, 0.12, 0, 0.4, 0.8);
  const overcast = sunBeamStrength(0.95, 0.12, 0, 0.98, 0);
  assert.ok(golden > noon * 1.5, 'nízké slunce vytváří silnější paprsky než poledne');
  assert.ok(misty > golden, 'ranní mlha paprsky lehce zvýrazní');
  assert.ok(overcast < golden * 0.4, 'hustá oblačnost paprsky výrazně tlumí');
});
