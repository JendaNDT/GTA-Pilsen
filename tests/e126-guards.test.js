import assert from 'node:assert/strict';
import test from 'node:test';
import { GameAudio } from '../src/game/audio.js';
import { Game } from '../src/game/game.js';
import { createHoldTracker, input, pollInput } from '../src/game/input.js';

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

test('createHoldTracker sleduje touch.identifier pro více prstů a input.resetTouch vyčistí dotykový stav', () => {
  const states = [];
  const tracker = createHoldTracker((active) => states.push(active));
  tracker.start([{ identifier: 1 }]);
  assert.equal(tracker.active, true);
  tracker.start([{ identifier: 2 }]);
  tracker.end([{ identifier: 2 }]);
  assert.equal(tracker.active, true);
  tracker.end([{ identifier: 1 }]);
  assert.equal(tracker.active, false);
  tracker.start([{ identifier: 5 }]);
  tracker.reset();
  assert.equal(tracker.active, false);
  assert.equal(states.at(-1), false);

  input.moveX = 0.8;
  input.moveY = 1;
  input.handbrake = true;
  input.lift = 1;
  input.lookDX = 10;
  input.resetTouch();
  pollInput('car');
  assert.deepEqual([input.moveX, input.moveY, input.handbrake, input.lift, input.lookDX], [0, 0, false, 0, 0]);
});

test('vrtulník dovolí nouzový výstup i vyproštění u země při převrácení, ne však vysoko ve vzduchu', () => {
  const makeHeliGame = (heliPatch = {}, worldPatch = {}) => {
    const toasts = [];
    let saved = 0;
    let disposed = 0;
    const heli = {
      x: 10,
      y: 10.6,
      z: 20,
      yaw: 0,
      pitch: 0.4,
      roll: 1.5,
      vx: 0,
      vy: 0,
      vz: 0,
      speed: 0,
      occupied: true,
      landed: false,
      physical: {
        dispose() {
          disposed++;
        },
      },
      sync() {},
      ...heliPatch,
    };
    const player = {
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      mesh: { visible: false },
      setWalking() {},
      place(x, z, y) {
        this.x = x;
        this.z = z;
        this.y = y;
      },
      leaveVehicle(x, z, y) {
        this.x = x;
        this.z = z;
        this.y = y;
        this.mesh.visible = true;
      },
    };
    const world = {
      surfaceAt: () => 10,
      groundY: () => 10,
      heightAt: () => 10,
      buildingAt: () => -1,
      blocked: () => false,
      isWater: () => false,
      collideCircle: () => false,
      hit: { x: 10, z: 20 },
      ...worldPatch,
    };
    const state = {
      mode: 'heli',
      heli,
      player,
      focus: heli,
      world,
      activities: {},
      falls: { active: new Set() },
      hud: { toast: (m) => toasts.push(m) },
      audio: { door() {} },
      save: () => {
        saved++;
        return true;
      },
      _clearSpot: (x, z) => ({ x: x + 4, z }),
      _heliSpot: (x, z) => ({ x: x + 6, z }),
      _recoverHeli: Game.prototype._recoverHeli,
    };
    return { state, heli, player, toasts, getSaved: () => saved, getDisposed: () => disposed };
  };

  // Ve vzduchu nesmí jít vystoupit ani vyprostit.
  const airborne = makeHeliGame({ y: 35, landed: false, speed: 0 });
  Game.prototype._exitHeli.call(airborne.state);
  assert.equal(airborne.state.mode, 'heli');
  assert.match(airborne.toasts[0], /po přistání/);
  Game.prototype.unstuck.call(airborne.state);
  assert.match(airborne.toasts[1], /u země/);

  // Převrácený vrtulník na zemi pustí hráče ven na volnou stranu (levá blokovaná -> pravá) a uloží hru.
  const flipped = makeHeliGame({ y: 10.9, landed: false, speed: 0.2 }, { collideCircle: (x) => x > 10 });
  Game.prototype._exitHeli.call(flipped.state);
  assert.equal(flipped.state.mode, 'foot');
  assert.equal(flipped.heli.occupied, false);
  assert.ok(flipped.player.x < 10);
  assert.equal(flipped.getSaved(), 1);

  // Klávesa R (unstuck) srovná převrácený vrtulník u země a obnoví fyzikální těleso.
  const stuck = makeHeliGame({ y: 10.9, landed: false, pitch: 0.7, roll: 1.5, speed: 0.3 });
  Game.prototype.unstuck.call(stuck.state);
  assert.equal(stuck.heli.pitch, 0);
  assert.equal(stuck.heli.roll, 0);
  assert.equal(stuck.heli.landed, true);
  assert.equal(stuck.heli.physical, null);
  assert.equal(stuck.getDisposed(), 1);
  assert.match(stuck.toasts[0], /srovnán/);
});
