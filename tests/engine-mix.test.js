import { engineLevel, engineMix } from '../src/game/engine-mix.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const LAYERS = [
  { rpm: 900, load: 'both' },
  { rpm: 2000, load: 'on' },
  { rpm: 3500, load: 'on' },
  { rpm: 5500, load: 'on' },
  { rpm: 2000, load: 'off' },
  { rpm: 4500, load: 'off' },
];
const power = (mix) => Math.hypot(...mix.map((entry) => entry.gain));

test('směs motoru: výkon je při každých otáčkách a plynu stálý', () => {
  for (let rpm = 0; rpm <= 8000; rpm += 50)
    for (const load of [0, 0.3, 0.7, 1]) assert.ok(Math.abs(power(engineMix(LAYERS, rpm, load)) - 1) < 1e-9);
});

test('směs motoru: při plynulé změně otáček se hlasitosti nemění skokem', () => {
  for (const load of [0, 0.5, 1]) {
    let previous = engineMix(LAYERS, 600, load);
    for (let rpm = 610; rpm <= 7000; rpm += 10) {
      const mix = engineMix(LAYERS, rpm, load);
      mix.forEach((entry, i) => assert.ok(Math.abs(entry.gain - previous[i].gain) < 0.03, `${rpm} ${load} ${i}`));
      previous = mix;
    }
  }
});

test('směs motoru: na otáčkách vrstvy hraje právě ta vrstva a beze změny výšky', () => {
  const mix = engineMix(LAYERS, 3500, 1);
  assert.ok(Math.abs(mix[2].gain - 1) < 1e-9);
  assert.equal(mix[2].rate, 1);
  const off = engineMix(LAYERS, 4500, 0);
  assert.ok(Math.abs(off[5].gain - 1) < 1e-9);
});

test('směs motoru: mimo rozsah nahrávek hraje krajní vrstva a výška má mez', () => {
  const high = engineMix(LAYERS, 9000, 1);
  assert.ok(Math.abs(high[3].gain - 1) < 1e-9);
  assert.ok(high[3].rate <= 2);
  const low = engineMix(LAYERS, 0, 1);
  assert.ok(Math.abs(low[0].gain - 1) < 1e-9);
  assert.equal(low[0].rate, 0.5);
  for (const bad of [NaN, undefined, -100])
    assert.ok(Math.abs(power(engineMix(LAYERS, bad, bad)) - 1) < 1e-9, String(bad));
});

test('směs motoru: sada bez vrstev bez plynu hraje stejně při jakémkoli plynu', () => {
  const layers = [
    { rpm: 900, load: 'both' },
    { rpm: 2500, load: 'both' },
    { rpm: 4500, load: 'both' },
  ];
  assert.deepEqual(engineMix(layers, 3000, 0), engineMix(layers, 3000, 1));
});

test('hlasitost motoru roste s plynem a otáčkami a drží se v mezích', () => {
  assert.ok(engineLevel(6000, 1, 6200) > engineLevel(1000, 0, 6200));
  assert.ok(engineLevel(9000, 2, 6200) <= 1);
  assert.ok(engineLevel(NaN, NaN, 6200) >= 0.5);
});

test('odhad otáček aut bez převodovky: volnoběh, růst ve stupni a pokles po přeřazení', async () => {
  const { estimateRpm } = await import('../src/game/engine-mix.js');
  assert.equal(estimateRpm(0), 900);
  assert.equal(estimateRpm(NaN), 900);
  assert.ok(estimateRpm(3) < estimateRpm(6));
  assert.ok(estimateRpm(6.6) < estimateRpm(6.4));
  for (let v = 0; v <= 60; v += 0.5) {
    const rpm = estimateRpm(v);
    assert.ok(rpm >= 900 && rpm <= 4200, `${v}: ${rpm}`);
  }
});

test('otáčky hry se rozprostřou na rozsah nahrávek s mírným zrychlením nahoře', async () => {
  const { soundRpm } = await import('../src/game/engine-mix.js');
  const layers = [{ rpm: 840 }, { rpm: 1470 }, { rpm: 2020 }, { rpm: 2550 }];
  assert.equal(soundRpm(1000, 6200, layers), 840);
  assert.equal(soundRpm(600, 6200, layers), 840);
  assert.ok(Math.abs(soundRpm(6200, 6200, layers) - 2550 * 1.6) < 1e-9);
  let previous = 0;
  for (let rpm = 1000; rpm <= 6200; rpm += 100) {
    const value = soundRpm(rpm, 6200, layers);
    assert.ok(value > previous);
    previous = value;
  }
  // Sada nahraná až do vysokých otáček se nepřepočítává.
  assert.equal(soundRpm(5000, 6200, [{ rpm: 900 }, { rpm: 4500 }]), 5000);
  assert.equal(soundRpm(3000, 6200, []), 3000);
});
