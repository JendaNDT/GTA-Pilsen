import {
  ambienceMix,
  dopplerFactor,
  echoLevel,
  placeLayers,
  placeMix,
  radialSpeed,
  tunnelImpulse,
} from '../src/game/ambience.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('Doppler: blížící se auto zní výš, vzdalující se níž, změna je omezená', () => {
  assert.equal(dopplerFactor(0), 1);
  // 15 m/s (54 km/h): skutečný poměr 343/(343∓15), tedy asi ±4,5 %.
  assert.ok(Math.abs(dopplerFactor(-15) - 343 / 328) < 1e-12);
  assert.ok(Math.abs(dopplerFactor(15) - 343 / 358) < 1e-12);
  assert.ok(dopplerFactor(-15) > 1 && dopplerFactor(15) < 1);
  assert.equal(dopplerFactor(-200), 1.12);
  assert.equal(dopplerFactor(500), 0.88);
  assert.equal(dopplerFactor(NaN), 1);
});

test('Doppler: radiální rychlost ze dvou vzdáleností, krátký interval se ignoruje', () => {
  assert.equal(radialSpeed(30, 28.5, 0.1), -15);
  assert.equal(radialSpeed(30, 31.5, 0.1), 15);
  assert.equal(radialSpeed(30, 28, 0.005), 0);
  assert.equal(radialSpeed(undefined, 28, 0.1), 0);
});

test('Ozvěna: odezva tunelu je stereo, opakovatelná a doznívá', () => {
  const [left, right] = tunnelImpulse(8000, 1.8, 0.55);
  assert.equal(left.length, 14400);
  assert.notDeepEqual(left.slice(0, 400), right.slice(0, 400));
  assert.deepEqual(tunnelImpulse(8000)[0].slice(0, 50), tunnelImpulse(8000)[0].slice(0, 50));
  const energy = (data, a, b) => data.slice(a, b).reduce((sum, v) => sum + v * v, 0);
  // Po 0,55 s klesne o 60 dB (výkon 10^-6), měřeno na 0,1 s úsecích.
  const early = energy(left, 1000, 1800),
    late = energy(left, 1000 + 4400, 1800 + 4400);
  assert.ok(late / early < 2e-6 && late / early > 5e-7, `${late / early}`);
  // První odraz od stěny po 23 ms.
  assert.ok(Math.abs(left[Math.round(0.023 * 8000)]) > 0.3);
});

test('Ozvěna: jen v tunelu, ve vozidle slabší', () => {
  assert.equal(echoLevel({ tube: null, cabin: false }), 0);
  assert.ok(echoLevel({ tube: {}, cabin: false }) > echoLevel({ tube: {}, cabin: true }));
  assert.ok(echoLevel({ tube: {}, cabin: true }) > 0);
  assert.equal(echoLevel(undefined), 0);
});

test('Město: den a noc se prolínají plynule, tunel a kabina tlumí, silný déšť město přehluší', () => {
  const day = ambienceMix({ night: 0 }),
    night = ambienceMix({ night: 1 });
  assert.ok(day['mesto-den'] > 0.08 && day['mesto-noc'] === 0);
  assert.ok(night['mesto-noc'] > 0.05 && night['mesto-den'] < 1e-9);
  // Noc je tišší než den, přechod mezi nimi je plynulý a bez propadu.
  assert.ok(night['mesto-noc'] < day['mesto-den'] * 0.7);
  let previous = Infinity;
  for (let n = 0; n <= 1.0001; n += 0.05) {
    const mix = ambienceMix({ night: n });
    const power = mix['mesto-den'] ** 2 + mix['mesto-noc'] ** 2;
    assert.ok(power <= previous + 1e-12 && power >= night['mesto-noc'] ** 2 - 1e-12, `${n}: ${power}`);
    previous = power;
  }
  assert.ok(ambienceMix({ tube: {} })['mesto-den'] < day['mesto-den'] * 0.2);
  assert.ok(ambienceMix({ cabin: true })['mesto-den'] < day['mesto-den']);
  assert.ok(ambienceMix({ rain: 1 })['mesto-den'] < day['mesto-den']);
});

test('Déšť: slabý nastoupí první, silný převládne, v tunelu neprší', () => {
  const none = ambienceMix({ rain: 0 });
  assert.equal(none['dest-slaby'], 0);
  assert.equal(none['dest-silny'], 0);
  const light = ambienceMix({ rain: 0.25 }),
    heavy = ambienceMix({ rain: 1 });
  assert.ok(light['dest-slaby'] > light['dest-silny']);
  assert.ok(heavy['dest-silny'] > 0.55 && heavy['dest-slaby'] < 1e-9);
  assert.equal(ambienceMix({ rain: 1, tube: {} })['dest-silny'], 0);
});

test('Místa: vrstvy podle druhu, vrtulník sílí a stoupá s rotorem, změna tónu se násobí', () => {
  const index = {
    vrstvy: {
      reka: { druh: 'reka' },
      buchar: { druh: 'kovarna' },
      kolo: { druh: 'kovarna' },
      rotor: { druh: 'vrtulnik' },
    },
  };
  assert.deepEqual(
    placeLayers(index, 'forge').map((layer) => layer.name),
    ['buchar', 'kolo'],
  );
  assert.equal(placeLayers(index, 'weir').length, 0);
  const idle = placeMix('rotor', [{}], 0.2)[0],
    full = placeMix('rotor', [{}], 1)[0];
  assert.ok(full.gain > idle.gain && full.rate > idle.rate);
  assert.ok(Math.abs(placeMix('rotor', [{}], 1, 1.1)[0].rate - full.rate * 1.1) < 1e-12);
  assert.equal(placeMix('forge', [{}, {}], 1).length, 2);
});
