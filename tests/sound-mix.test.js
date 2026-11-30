import {
  effectGroup,
  groupGain,
  GROUP_BASE,
  GROUPS,
  loopGroup,
  MIX_TARGETS,
  normalizeVolumes,
} from '../src/game/sound-mix.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('skupiny: starší uložená hra má všechny skupiny na 100 %, poškozené hodnoty se opraví', () => {
  assert.deepEqual(normalizeVolumes(undefined), Object.fromEntries(GROUPS.map((g) => [g, 1])));
  const volumes = normalizeVolumes({ vozidla: 0.5, efekty: 2, prostredi: -1, hlaseni: 'x', rozhrani: 0 });
  assert.deepEqual(volumes, { vozidla: 0.5, efekty: 1, prostredi: 0, hlaseni: 1, rozhrani: 0 });
});

test('skupiny: nula skupinu úplně ztiší, jinak se násobí základním zesílením', () => {
  assert.equal(groupGain('prostredi', { prostredi: 0 }), 0);
  assert.equal(groupGain('vozidla', { vozidla: 0.5 }), 0.5 * GROUP_BASE.vozidla);
  assert.equal(groupGain('efekty', {}, { efekty: 0.8 }), 0.8);
});

test('skupiny: zvuky patří do správné skupiny', () => {
  assert.equal(effectGroup('speech'), 'hlaseni');
  assert.equal(effectGroup('crash'), 'efekty');
  assert.equal(effectGroup('bell'), 'efekty');
  assert.equal(loopGroup('car'), 'vozidla');
  assert.equal(loopGroup('tram'), 'vozidla');
  assert.equal(loopGroup('rotor'), 'vozidla');
  assert.equal(loopGroup('water'), 'prostredi');
  assert.equal(loopGroup('forge'), 'prostredi');
});

test('vyvážení: hlášení je slyšet nad motorem, město zůstává tichým podkladem', () => {
  assert.ok(MIX_TARGETS.hlaseni > 0);
  assert.ok(MIX_TARGETS.mesto < -10);
  // Provoz kolem chodce je hlasitější než motor v kabině, jako ve skutečnosti.
  assert.ok(MIX_TARGETS['projizdejici-auto'] > 0 && MIX_TARGETS.tramvaj > 0);
  assert.ok(MIX_TARGETS.odmena <= MIX_TARGETS.hlaseni);
});
