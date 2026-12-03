import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PAD } from '../src/game/gamepad.js';
import { gameplayPad, padActions, padCamera } from '../src/game/gamepad-actions.js';
import { input, pollInput, simulateKey } from '../src/game/input.js';

const idle = { held: 0, pressed: 0, x: 0, y: 0, rx: 0, ry: 0, lt: 0, rt: 0 };

test('chůze používá páčku a auto dávkuje plyn i brzdu bez ztráty řízení', () => {
  const stick = { ...idle, x: 0.3, y: 0.7, held: PAD.leftStick | PAD.east };
  const walk = gameplayPad(stick, 'foot');
  assert.equal(walk.y, 0.7);
  assert.equal(walk.run && walk.handbrake, true);
  assert.equal(gameplayPad({ ...stick, rt: 0.4 }, 'car').y, 0.4);
  assert.equal(gameplayPad({ ...stick, rt: 1, lt: 0.3 }, 'car').y, -0.3);
  assert.equal(gameplayPad(stick, 'car').y, 0);
});

test('páčka kamery je úměrná době snímku, obrátí osu a nabídne společné akce', () => {
  const sample = { ...idle, rx: 0.4, ry: 0.7, held: PAD.rightBumper, pressed: PAD.north | PAD.rightStick };
  const result = () => ({ pressed: new Set(), lookDX: 0, lookDY: 0, zoom: 0 });
  const a = result(),
    b = result();
  padCamera(a, sample, 0.016, false);
  padCamera(b, sample, 0.008, true);
  padActions(a, sample);
  assert.equal(a.lookDX, b.lookDX * 2);
  assert.equal(a.lookDY, -b.lookDY * 2);
  assert.ok(a.zoom < 0);
  assert.deepEqual([...a.pressed], ['camera', 'recenterCamera']);
  padCamera(a, { ...sample, rx: 1, ry: 1 }, 0.016, true);
  assert.equal(a.lookDX, b.lookDX * 2);
});

test('klávesnice má přednost v pěším směru a může převzít zatáčení při jízdě', () => {
  const pad = gameplayPad({ ...idle, x: 0.5, y: 0.5, rt: 0.4 }, 'foot');
  try {
    simulateKey('KeyW', true);
    pollInput('foot', pad);
    assert.deepEqual([input.moveX, input.moveY], [0, 1]);
    simulateKey('KeyW', false);
    simulateKey('KeyA', true);
    pollInput('car', gameplayPad({ ...idle, x: 0.5, rt: 0.4 }, 'car'));
    assert.deepEqual([input.moveX, input.moveY], [-1, 0.4]);
    pollInput('car', null);
    assert.deepEqual([input.moveX, input.moveY], [-1, 0]);
  } finally {
    simulateKey('KeyW', false);
    simulateKey('KeyA', false);
    pollInput('foot');
  }
});

test('spouště téhož ovladače řídí elektrokolo, směnu i výšku letu', () => {
  const pedals = { ...idle, rt: 0.6 };
  assert.equal(gameplayPad(pedals, 'bike').y, 0.6);
  assert.equal(gameplayPad({ ...pedals, lt: 0.9 }, 'shift').y, -0.9);
  const heli = gameplayPad({ ...pedals, lt: 0.4, y: 0.2 }, 'heli');
  pollInput('heli', heli);
  assert.deepEqual([input.moveY, input.lift], [0.2, -0.4]);
  pollInput('heli');
  assert.equal(input.lift, 0);
});
