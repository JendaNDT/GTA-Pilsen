import { DRIVE_DEMO, driveDemoAt, labSummary, PASS_DEMO, passByAt } from '../src/game/sound-lab-plan.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';

test('zkušebna: ukázková jízda projde volnoběh, pět stupňů, brzdění a smyk', () => {
  assert.deepEqual([driveDemoAt(0).rpm, driveDemoAt(0).speed], [900, 0]);
  const gears = new Set();
  let maxSpeed = 0,
    skid = 0,
    braking = 0;
  for (let t = 0; t <= DRIVE_DEMO.seconds; t += 0.05) {
    const state = driveDemoAt(t);
    gears.add(state.gear);
    maxSpeed = Math.max(maxSpeed, state.speed);
    skid = Math.max(skid, state.skid);
    braking = Math.max(braking, state.braking);
    assert.ok(state.rpm >= 900 && state.rpm <= 6200, `${t}: ${state.rpm}`);
    assert.ok(state.speed >= 0 && state.speed <= 27, `${t}: ${state.speed}`);
  }
  assert.deepEqual([...gears].sort(), [1, 2, 3, 4, 5]);
  assert.ok(maxSpeed > 26);
  assert.ok(skid > 0.8);
  assert.ok(braking > 0.5);
});

test('zkušebna: při rozjezdu otáčky po přeřazení klesnou a rychlost roste plynule', () => {
  let previous = driveDemoAt(1.5);
  let shifts = 0;
  for (let t = 1.55; t < 11; t += 0.05) {
    const state = driveDemoAt(t);
    assert.ok(state.speed >= previous.speed - 1e-9);
    assert.ok(state.speed - previous.speed < 0.5);
    if (state.gear !== previous.gear) {
      shifts++;
      assert.ok(state.rpm < previous.rpm);
    }
    previous = state;
  }
  assert.equal(shifts, 4);
});

test('zkušebna: výběr nahrávek jako text pro AI', () => {
  assert.equal(labSummary({}), 'Zatím nic nevybráno.');
  assert.equal(
    labSummary({ b: 'ponechat', a: 'ponechat', c: 'vyradit', d: undefined }),
    'Výběr ze zvukové zkušebny:\nPonechat: a, b\nVyřadit: c',
  );
  assert.equal(labSummary({ c: 'vyradit' }), 'Výběr ze zvukové zkušebny:\nPonechat: –\nVyřadit: c');
});

test('zkušebna: ukázkový průjezd se blíží, míjí a vzdaluje', () => {
  const before = passByAt(1),
    closest = passByAt(3),
    after = passByAt(5);
  assert.ok(before.radial < -10 && after.radial > 10);
  assert.equal(closest.distance, PASS_DEMO.offset);
  assert.equal(closest.radial, 0);
  assert.ok(closest.gain > before.gain && closest.gain > after.gain);
  assert.ok(before.pan < 0 && after.pan > 0);
  assert.ok(Math.abs(passByAt(PASS_DEMO.seconds).x - 45) < 1e-9);
});
