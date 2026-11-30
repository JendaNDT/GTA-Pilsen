import { transitLayers, transitMix, transitModel } from '../src/game/transit-sound.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const INDEX = {
  vrstvy: {
    'tram-stani': { druh: 'stani', profil: 'tram' },
    'tram-jizda': { druh: 'jizda', profil: 'tram', rychlost: 10 },
    'bus-stani': { druh: 'stani', profil: 'bus' },
    'bus-jizda': { druh: 'jizda', profil: 'bus', rychlost: 8 },
    'motor-auta': { druh: 'motor', profil: 'bezny' },
  },
};

test('MHD: vrstvy podle typu linky', () => {
  assert.deepEqual(
    transitLayers(INDEX, 'tram').map((layer) => layer.name),
    ['tram-stani', 'tram-jizda'],
  );
  assert.equal(transitLayers(INDEX, 'trolleybus').length, 0);
  assert.deepEqual(transitLayers({}, 'bus'), []);
});

test('MHD: tramvaj při rozjezdu ztiší stání a zesílí jízdu, výška roste s rychlostí', () => {
  const layers = transitLayers(INDEX, 'tram');
  const still = transitMix('tram', layers, 0, 0);
  assert.ok(still[0].gain > 0.5);
  assert.equal(still[1].gain, 0);
  const fast = transitMix('tram', layers, 12, 0);
  assert.equal(fast[0].gain, 0);
  assert.ok(fast[1].gain > 0.75);
  assert.ok(transitMix('tram', layers, 12, 0)[1].rate > transitMix('tram', layers, 4, 0)[1].rate);
  for (let v = 0; v <= 30; v += 0.5) {
    const [stand, drive] = transitMix('tram', layers, v, 1);
    assert.ok(drive.rate >= 0.7 && drive.rate <= 1.35, `${v}`);
    assert.ok(stand.gain >= 0 && drive.gain <= 1);
  }
});

test('MHD: autobusu motor běží i za jízdy a s plynem sílí a stoupá', () => {
  const layers = transitLayers(INDEX, 'bus');
  const idle = transitMix('bus', layers, 0, 0);
  const pulling = transitMix('bus', layers, 3, 1);
  assert.ok(idle[0].gain > 0.6);
  assert.ok(pulling[0].gain > idle[0].gain);
  assert.ok(pulling[0].rate > idle[0].rate);
  assert.ok(transitMix('bus', layers, 10, 0)[0].gain > 0);
});

test('MHD: plynulá změna rychlosti nemění hlasitost skokem', () => {
  const layers = transitLayers(INDEX, 'tram');
  let previous = transitMix('tram', layers, 0, 0.5);
  for (let v = 0.05; v <= 15; v += 0.05) {
    const mix = transitMix('tram', layers, v, 0.5);
    mix.forEach((entry, i) => assert.ok(Math.abs(entry.gain - previous[i].gain) < 0.05, `${v} ${i}`));
    previous = mix;
  }
  assert.ok(transitMix('tram', layers, NaN, NaN).every((entry) => Number.isFinite(entry.gain)));
});

test('MHD: Tatra a ForCity mají vlastní jízdu, stání sdílí, neznámý vůz dostane jednu jízdu', () => {
  const index = {
    vrstvy: {
      'tram-stani': { druh: 'stani', profil: 'tram' },
      'tram-t3': { druh: 'jizda', profil: 'tram', vuz: 'tatra' },
      'tram-forcity': { druh: 'jizda', profil: 'tram', vuz: 'forcity' },
    },
  };
  const names = (model) => transitLayers(index, 'tram', model).map((layer) => layer.name);
  assert.deepEqual(names('tatra'), ['tram-stani', 'tram-t3']);
  assert.deepEqual(names('forcity'), ['tram-stani', 'tram-forcity']);
  assert.deepEqual(names(undefined), ['tram-stani', 'tram-t3']);
  assert.deepEqual(names('vario'), ['tram-stani', 'tram-t3']);
  assert.equal(transitModel({ isTram: true, isTatra: true }), 'tatra');
  assert.equal(transitModel({ isTram: true, isTatra: false }), 'forcity');
  assert.equal(transitModel({ isTram: false }), undefined);
});
