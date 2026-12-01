import test from 'node:test';
import assert from 'node:assert/strict';
import { lightConesAllowed, lightConeIntensity } from '../src/world/light-cones.js';

test('parametry kuzely=0 a efekty=0 vypnou noční světelné kužely', () => {
  assert.equal(lightConesAllowed(new URLSearchParams('')), true);
  assert.equal(lightConesAllowed(new URLSearchParams('kuzely=0')), false);
  assert.equal(lightConesAllowed(new URLSearchParams('efekty=0')), false);
});

test('noční světelné kužely jsou ve dne nulové a sílí v mlze a dešti', () => {
  assert.equal(lightConeIntensity(0, 0.5, 0.5), 0);
  assert.equal(lightConeIntensity(0.02, 1, 1), 0);
  const clearNight = lightConeIntensity(1, 0, 0);
  const rainyNight = lightConeIntensity(1, 0, 0.8);
  const foggyNight = lightConeIntensity(1, 0.9, 0);
  assert.ok(clearNight > 0.1 && clearNight < 0.2, 'za jasné noci jen jemný kužel');
  assert.ok(rainyNight > clearNight, 'déšť kužel zvýrazní');
  assert.ok(foggyNight > rainyNight, 'mlha vytvoří nejvýraznější objemový kužel');
});
