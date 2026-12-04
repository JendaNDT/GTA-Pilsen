import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSave, safeSavePosition } from '../src/game/save-snapshot.js';
import { parseSave } from '../src/game/save-data.js';
import { parseDay } from '../src/game/clock.js';

test('uložení zachová vybavení, nastavení, rozpracovanou směnu a zakázku i stav auta', () => {
  const state = {
    money: 742,
    day: parseDay('2026-11-09'),
    hour: 7.5,
    clockVisible: true,
    followsPrague: false,
    freeLook: true,
    cameraOcclusionEnabled: false,
    cameraLook: { mouse: 140, touch: 75, invertY: true },
    soundEnabled: false,
    recordedSounds: false,
    spatialSound: false,
    soundVolumes: { vozidla: 0.5, efekty: 1, prostredi: 0, hlaseni: 1, rozhrani: 0.25 },
    orthophotoEnabled: true,
    flareEnabled: false,
    motionEnabled: true,
    foliageFxEnabled: false,
    sunBeamsEnabled: false,
    atmosphereFxEnabled: false,
    fullscreenEnabled: false,
    weatherMode: 'clear',
    particlesEnabled: false,
    fallsEnabled: true,
    graphics: { choice: 'low' },
    steering: 'realistic',
    heliAssist: false,
    mode: 'car',
    focus: { typeId: 'sedan', color: 42, x: 12.4, z: 3.7, y: 9, yaw: 1, health: 84, dirt: 0.4 },
    wanted: 2,
    pursuitOffence: { reason: 'Náraz', serious: false },
    stats: { shifts: 3 },
    safe: { x: 12.4, z: 3.7 },
    cabin: false,
    landmarks: [
      { found: true, name: 'Radnice' },
      { found: false, name: 'Divadlo' },
    ],
    garage: { model: 'sedan' },
    job: { active: 'taxi', last: { amount: 21 } },
    shift: { active: 'bus', last: { amount: 96 } },
    activity: 'golf',
    bikeShare: { stock: [2] },
    changes: { money: 743 },
  };
  state.owned = true;
  const expected = {
    v: 2,
    money: 743,
    date: '2026-11-09',
    hour: 7.5,
    clockVisible: true,
    clockMode: 'manual',
    freeLook: true,
    cameraOcclusionEnabled: false,
    cameraLook: state.cameraLook,
    soundEnabled: false,
    spatialSound: false,
    soundVolumes: { vozidla: 0.5, efekty: 1, prostredi: 0, hlaseni: 1, rozhrani: 0.25 },
    orthophotoEnabled: true,
    flareEnabled: false,
    motionEnabled: true,
    foliageFxEnabled: false,
    sunBeamsEnabled: false,
    atmosphereFxEnabled: false,
    fullscreenEnabled: false,
    weatherMode: 'clear',
    particlesEnabled: false,
    fallsEnabled: true,
    graphics: state.graphics,
    steering: 'realistic',
    heliAssist: false,
    car: { model: 'sedan', color: 42, x: 12.4, z: 3.7, y: 9, yaw: 1, health: 84, dirt: 0.4, owned: true },
    pursuit: { stars: 2, reason: 'Náraz', serious: false },
    stats: state.stats,
    x: 12,
    z: 4,
    found: ['Radnice'],
    garage: state.garage,
    job: state.job,
    shift: state.shift,
    activity: 'golf',
    bikeShare: state.bikeShare,
  };
  assert.deepEqual(parseSave(JSON.stringify(buildSave(state))), expected);
  const withLayers = parseSave(
    JSON.stringify(
      buildSave({
        ...state,
        mapLayers: { landmarks: false, bikes: false, police: false },
        mapStyle: 'aerial',
        explored: { cols: 6, rows: 4, bits: 'AQID' },
      }),
    ),
  );
  assert.deepEqual(withLayers.mapLayers, {
    landmarks: false,
    activities: true,
    transit: true,
    bikes: false,
    vehicles: true,
    police: false,
    exploration: true,
  });
  assert.equal(withLayers.mapStyle, 'aerial');
  assert.deepEqual(withLayers.explored, { cols: 6, rows: 4, bits: 'AQID' });
  const cabin = buildSave({ ...state, mode: 'transit', cabin: true, followsPrague: true, wanted: 0 });
  assert.deepEqual([cabin.x, cabin.z, cabin.car, cabin.pursuit, cabin.clockMode], [12.4, 3.7, null, null, 'prague']);
});

test('uvnitř tunelu se ukládá bližší portál, mimo tunel poloha hráče', () => {
  const focus = { x: 0.2, z: 9, y: 4 },
    close = { x: 1, z: 7 },
    far = { x: 20, z: 9 };
  assert.equal(safeSavePosition({ tunnelAt: () => null }, focus), focus);
  assert.equal(
    safeSavePosition(
      {
        tunnelAt: (x, z, y) => {
          assert.deepEqual([x, z, y], [0.2, 9, 4]);
          return { inside: true, tunnel: { portals: [{ outside: far }, { outside: close }] } };
        },
      },
      focus,
    ),
    close,
  );
  const tunnelSave = buildSave({
    money: 500,
    day: parseDay('2026-11-09'),
    hour: 10,
    clockVisible: true,
    followsPrague: false,
    freeLook: false,
    mode: 'car',
    focus: { typeId: 'hatch', color: 1, x: 0.2, z: 9, y: 4, yaw: 0.4, health: 90, dirt: 0 },
    owned: false,
    wanted: 0,
    pursuitOffence: null,
    stats: {},
    safe: { x: 100, z: 200, y: 12.5, yaw: 1.57 },
    cabin: false,
    landmarks: [],
    garage: null,
    job: null,
    shift: null,
    activity: null,
    bikeShare: null,
  });
  assert.deepEqual(
    { x: tunnelSave.car.x, z: tunnelSave.car.z, y: tunnelSave.car.y, yaw: tunnelSave.car.yaw },
    { x: 100, z: 200, y: 12.5, yaw: 1.57 },
  );
});
