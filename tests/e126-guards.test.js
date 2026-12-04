import assert from 'node:assert/strict';
import test from 'node:test';
import { GameAudio } from '../src/game/audio.js';
import { Game } from '../src/game/game.js';

test('GameAudio.effect zapíše název nahraného klipu do this.lastEffect', () => {
  const noop = () => ({
    connect() {
      return this;
    },
    disconnect() {},
    start() {},
    stop() {},
    gain: { value: 1, setValueAtTime() {}, setTargetAtTime() {} },
    pan: { value: 0, setValueAtTime() {}, setTargetAtTime() {} },
    playbackRate: { value: 1 },
    frequency: { value: 0, setValueAtTime() {}, setTargetAtTime() {} },
    Q: { value: 1 },
  });
  const fakeCtx = {
    state: 'running',
    currentTime: 1,
    createGain: noop,
    createBiquadFilter: noop,
    createStereoPanner: noop,
    createBufferSource: noop,
  };
  const source = { x: 2, y: 0, z: 0 };
  const audio = Object.create(GameAudio.prototype);
  audio.enabled = true;
  audio.suspended = false;
  audio.mapPaused = false;
  audio.ctx = fakeCtx;
  audio.effects = new Set();
  audio.groups = { efekty: noop(), vozidla: noop(), prostredi: noop(), hlaseni: noop(), rozhrani: noop() };
  audio.game = {
    focus: source,
    camera: { position: { x: 0, y: 1.7, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 } },
    world: { tunnelAt: () => null },
  };
  audio.effect('metal', source, 1, { name: 'kov-01', buffer: {}, offset: 0, duration: 0.4, gain: 0.8 });
  assert.equal(audio.lastEffect, 'kov-01');
  audio.effect('horn', source, 1, { buffer: {}, offset: 0, duration: 0.3 });
  assert.equal(audio.lastEffect, 'horn');
});

test('policie zatýká i na elektrokole a ve stojícím spoji MHD, nikoli za jízdy MHD ani ve vrtulníku', () => {
  const makeState = (mode, { vx = 0, rideV = 0 } = {}) => {
    let busted = false;
    const focus = { x: 0, z: 0, vx, vz: 0 };
    const state = {
      mode,
      focus,
      ride: mode === 'transit' ? { v: rideV } : null,
      wanted: 1,
      bust: 0,
      cool: 0,
      vehicles: { cars: [{ mode: 'police', x: 4, z: 0 }] },
      hud: { toast() {} },
      _busted() {
        busted = true;
      },
      _endPursuit() {},
    };
    Game.prototype._updateWanted.call(state, 1.0);
    return { bust: state.bust, busted };
  };

  assert.equal(makeState('bike', { vx: 0 }).bust, 1.0);
  assert.equal(makeState('bike', { vx: 5 }).bust, 0);
  assert.equal(makeState('transit', { rideV: 0 }).bust, 1.0);
  assert.equal(makeState('transit', { rideV: 8 }).bust, 0);
  assert.equal(makeState('heli', { vx: 0 }).bust, 0);
});
