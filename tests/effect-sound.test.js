import { effectVariants, pickEffect, strengthTier } from '../src/game/effect-sound.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const clip = (druh, sila, i) => ({ druh, sila, zacatek: i, konec: i + 0.5 });
const INDEX = {
  jednorazove: {
    'naraz-slaby-1': clip('crash', 'slaby', 1),
    'naraz-slaby-2': clip('crash', 'slaby', 2),
    'naraz-silny-1': clip('crash', 'silny', 3),
    'naraz-silny-2': clip('crash', 'silny', 4),
    'naraz-silny-3': clip('crash', 'silny', 5),
    'sklo-1': clip('glass', undefined, 6),
    'sklo-2': clip('glass', undefined, 7),
    'sklo-3': clip('glass', undefined, 8),
    'klakson-1': clip('horn', undefined, 9),
  },
};

test('efekty: síla nárazu určuje stupeň nahrávky', () => {
  assert.equal(strengthTier(0.1), 'slaby');
  assert.equal(strengthTier(0.5), 'stredni');
  assert.equal(strengthTier(0.9), 'silny');
  assert.equal(strengthTier(NaN), 'stredni');
  const weak = effectVariants(INDEX, 'crash', 0.1).map((entry) => entry.name);
  assert.deepEqual(weak, ['naraz-slaby-1', 'naraz-slaby-2']);
  const strong = effectVariants(INDEX, 'crash', 1).map((entry) => entry.name);
  assert.equal(strong.length, 3);
  assert.ok(strong.every((name) => name.startsWith('naraz-silny')));
});

test('efekty: chybějící střední stupeň nahradí sousední, druh bez stupňů vrátí vše', () => {
  const middle = effectVariants(INDEX, 'crash', 0.5);
  assert.ok(middle.length > 0);
  assert.ok(middle.every((entry) => entry.sila === 'slaby' || entry.sila === 'silny'));
  assert.equal(effectVariants(INDEX, 'glass', 0.1).length, 3);
  assert.deepEqual(effectVariants(INDEX, 'splash', 1), []);
  assert.equal(pickEffect(INDEX, 'splash', 1, 0), null);
  assert.equal(pickEffect({}, 'crash', 1, 0), null);
});

test('efekty: dvě přehrání po sobě nezní stejně a všechny varianty se vystřídají', () => {
  for (const [kind, strength] of [
    ['crash', 1],
    ['glass', 0.5],
  ]) {
    const picks = [];
    for (let n = 0; n < 12; n++) picks.push(pickEffect(INDEX, kind, strength, n));
    for (let n = 1; n < picks.length; n++)
      assert.ok(picks[n].name !== picks[n - 1].name || picks[n].rate !== picks[n - 1].rate, `${kind} ${n}`);
    const used = new Set(picks.map((pick) => pick.name));
    assert.equal(used.size, effectVariants(INDEX, kind, strength).length);
  }
  // Jediná varianta: liší se aspoň výškou tónu.
  assert.notEqual(pickEffect(INDEX, 'horn', 1, 0).rate, pickEffect(INDEX, 'horn', 1, 1).rate);
});

test('efekty: výška se mění nejvýš o 4 %, hlasitost nárazu roste se sílou', () => {
  for (let n = 0; n < 50; n++) {
    const pick = pickEffect(INDEX, 'crash', 0.8, n);
    assert.ok(Math.abs(pick.rate - 1) <= 0.04 + 1e-12);
  }
  assert.ok(pickEffect(INDEX, 'crash', 1, 0).gain > pickEffect(INDEX, 'crash', 0.1, 0).gain);
  assert.equal(pickEffect(INDEX, 'horn', 0.1, 0).gain, 1);
  assert.equal(pickEffect(INDEX, 'crash', 0, 0).zacatek, 1);
});

test('efekty: dveře a klakson MHD podle typu vozu, společné úseky platí pro všechny', () => {
  const index = {
    jednorazove: {
      'dvere-tram': { druh: 'open', profil: 'tram', zacatek: 0, konec: 1 },
      'dvere-bus': { druh: 'open', profil: 'bus', zacatek: 1, konec: 2 },
      'dvere-spolecne': { druh: 'open', zacatek: 2, konec: 3 },
    },
  };
  const names = (profile) => effectVariants(index, 'open', 0.5, profile).map((entry) => entry.name);
  assert.deepEqual(names('tram'), ['dvere-tram', 'dvere-spolecne']);
  assert.deepEqual(names('bus'), ['dvere-bus', 'dvere-spolecne']);
  assert.equal(names(undefined).length, 3);
  // Trolejbus bez vlastních dveří dostane aspoň společné.
  assert.deepEqual(names('trolleybus'), ['dvere-spolecne']);
  assert.equal(pickEffect(index, 'open', 0.5, 0, 'bus').name.startsWith('dvere-'), true);
});
