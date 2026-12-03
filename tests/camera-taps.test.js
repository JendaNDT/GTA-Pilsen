import test from 'node:test';
import assert from 'node:assert/strict';
import { cameraTapSequence } from '../src/game/camera-taps.js';

function tap(taps, time, x = 25) {
  taps.start(x, 20, time);
  return taps.end(time + 30);
}

test('dva krátké blízké stisky vyvolají jedinou akci', () => {
  const taps = cameraTapSequence(8);
  assert.equal(tap(taps, 0), false);
  assert.equal(tap(taps, 130, 30), true);
  assert.equal(tap(taps, 230), false);
});

test('vzdálený, pozdní nebo dlouhý druhý stisk kameru nesrovná', () => {
  const taps = cameraTapSequence(8);
  assert.equal(tap(taps, 0), false);
  assert.equal(tap(taps, 100, 75), false);
  assert.equal(tap(taps, 600, 75), false);
  taps.start(75, 20, 700);
  assert.equal(taps.end(1000), false);
});

test('pohyb se sčítá i při zámku kurzoru a zrušení zahodí čekající dvojici', () => {
  const taps = cameraTapSequence(8);
  tap(taps, 0);
  taps.start(25, 20, 100);
  taps.move(5, 0);
  taps.move(5, 0);
  assert.equal(taps.end(130), false);
  assert.equal(tap(taps, 150), false);
  taps.cancel();
  assert.equal(tap(taps, 230), false);
  taps.move(10, 0);
  assert.equal(tap(taps, 320), false);
});
