import { carProfile, engineLayers, markerOffset, tireMix } from '../src/game/car-sound.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const INDEX = {
  vrstvy: {
    'bezny-zvenku-volnobeh': { druh: 'motor', profil: 'bezny', pohled: 'zvenku', otacky: 840, plyn: 'both' },
    'bezny-zvenku-stredni': { druh: 'motor', profil: 'bezny', pohled: 'zvenku', otacky: 2600, plyn: 'on' },
    'bezny-zevnitr-stredni': { druh: 'motor', profil: 'bezny', pohled: 'zevnitr', otacky: 2600, plyn: 'on' },
    'suv-stredni': { druh: 'motor', profil: 'suv', otacky: 2000, plyn: 'on' },
    'kola-asfalt': { druh: 'kola', povrch: 'asfalt' },
  },
};

test('zvuk aut: typ auta určuje povahu motoru', () => {
  assert.equal(carProfile('sport'), 'sport');
  assert.equal(carProfile('suv'), 'suv');
  assert.equal(carProfile('van'), 'diesel');
  assert.equal(carProfile('pickup'), 'diesel');
  for (const type of ['hatch', 'sedan', 'kombi', 'taxi', 'police', undefined]) assert.equal(carProfile(type), 'bezny');
});

test('zvuk aut: vrstvy motoru podle profilu a pohledu, chybějící profil nahradí běžné auto', () => {
  const outside = engineLayers(INDEX, 'bezny');
  assert.deepEqual(
    outside.map((layer) => layer.name),
    ['bezny-zvenku-volnobeh', 'bezny-zvenku-stredni'],
  );
  assert.equal(outside[1].rpm, 2600);
  assert.equal(outside[1].load, 'on');
  assert.deepEqual(
    engineLayers(INDEX, 'bezny', 'zevnitr').map((layer) => layer.name),
    ['bezny-zevnitr-stredni'],
  );
  // Vrstva bez uvedeného pohledu platí pro oba pohledy.
  assert.equal(engineLayers(INDEX, 'suv')[0].name, 'suv-stredni');
  assert.equal(engineLayers(INDEX, 'sport')[0].profil, 'bezny');
  assert.deepEqual(engineLayers({ vrstvy: {} }, 'bezny'), []);
});

test('zvuk aut: značka v balíku určí posun kodéru MP3', () => {
  const rate = 44100;
  const data = new Float32Array(rate);
  data[Math.round(0.1 * rate) + 1105] = 0.9;
  assert.ok(Math.abs(markerOffset(data, rate, 0.1) - 1105 / rate) < 1e-6);
  assert.equal(markerOffset(new Float32Array(rate), rate, 0.1), 0);
  // Zeslabenou značku nepřehluší hlasitý náraz, který začíná po 0,25 s ticha.
  const loud = new Float32Array(rate);
  loud[Math.round(0.1 * rate) + 900] = 0.39;
  loud[Math.round(0.478 * rate)] = 0.48;
  assert.ok(Math.abs(markerOffset(loud, rate, 0.1) - 900 / rate) < 1e-6);
});

test('zvuk aut: kola sledují povrch a rychlost, pískání smyk a vítr druhou mocninu rychlosti', () => {
  const still = tireMix(0, 'asfalt', 0);
  assert.equal(still.roll.asfalt, 0);
  assert.equal(still.squeal, 0);
  const asphalt = tireMix(15, 'asfalt', 0);
  assert.ok(asphalt.roll.asfalt > 0);
  assert.equal(asphalt.roll.sterk, 0);
  const gravel = tireMix(15, 'sterk', 0);
  assert.ok(gravel.roll.sterk > asphalt.roll.asfalt);
  assert.equal(gravel.roll.asfalt, 0);
  assert.ok(tireMix(15, 'trava', 0).roll.sterk > 0);
  assert.ok(tireMix(15, 'dlazba', 0).roll.dlazba > 0);
  assert.ok(tireMix(15, 'asfalt', 0.8).squeal > tireMix(15, 'sterk', 0.8).squeal);
  assert.ok(tireMix(15, 'asfalt', 0, 0.9).squeal > 0.8);
  assert.ok(Math.abs(tireMix(19, 'asfalt', 0).wind * 4 - tireMix(38, 'asfalt', 0).wind) < 1e-9);
  assert.ok(tireMix(80, 'asfalt', 1).wind <= 1);
});
