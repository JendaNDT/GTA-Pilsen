import { Garage, GARAGE } from '../src/game/garage.js';
import { Jobs } from '../src/game/missions.js';
import { Shifts } from '../src/game/shift.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { collectMarkers, writeMarker } from '../src/game/minimap-markers.js';
import { Timetable } from '../src/game/timetable.js';

test('zastávky respektují hranici okruhu a pořadí buněk včetně prázdných', () => {
  const proto = Object.create(Timetable.prototype);
  proto.stops = [
    ['Sever', 0, -240],
    ['Jih', 0, 240.1],
    ['Střed', 0, 0],
  ];
  proto.stopGrid = new Map([
    ['0:-2', [0]],
    ['0:1', [1]],
    ['0:0', [2]],
  ]);
  const out = [99];
  assert.equal(proto.nearbyStopIndices(out, 0, 0, 240), out);
  assert.deepEqual(out, [0, 2]);
  assert.deepEqual(
    [...proto.nearby(0, 0, 240)],
    [
      [0, 0, -240],
      [2, 0, 0],
    ],
  );
});

test('minimapa zachová pořadí a znovu použije značky i při změně obsahu', () => {
  const own = { x: 4, z: 3 },
    other = { x: 5, z: 1 },
    car = { x: 499.9, z: 0 },
    police = { x: 5, z: 3, mode: 'police' };
  const state = {
    focus: { x: 0, z: 0 },
    mode: 'foot',
    time: 0,
    player: { lastCar: car },
    vehicles: { cars: [car, police] },
    jobs: {
      landmarks: [
        { found: true, x: 0, z: 0 },
        { x: 3, z: 4 },
      ],
      writeMarkers: (out) => writeMarker(out, 0, 1, 1, '#6be0bc', 5.5),
    },
    shifts: { writeMarkers: (out, i) => writeMarker(out, i, 2, 2, '#f2b632', 6.5) },
    nearbyStops: [0],
    transit: { timetable: { stops: [['Střed', 240, 0]] } },
    bikes: {
      stations: [
        { x: 329.99, z: 0 },
        { x: 330, z: 0 },
      ],
    },
    heli: own,
    helis: [own, other],
  };
  const out = collectMarkers([], state),
    references = out.slice();
  assert.deepEqual(
    out.map((m) => [m.color, m.size, !!m.local]),
    [
      ['#6be0bc', 5.5, false],
      ['#f2b632', 6.5, false],
      ['#8ee1d9', 2.8, true],
      ['#91e57d', 3.5, true],
      ['#e2483d', 4.5, true],
      ['#7fd0ff', 4, true],
      ['#aab3ba', 3.5, true],
      ['#ffffff', 4.5, false],
    ],
  );
  police.x = 6;
  state.time = 0.25;
  assert.equal(collectMarkers(out, state), out);
  assert.ok(references.every((ref, i) => ref === out[i]));
  assert.deepEqual(out[4], { x: 6, z: 3, color: '#3d8bfd', size: 4.5, local: true });
  car.x = 500;
  collectMarkers(out, state);
  assert.equal(out.length, 7);
  car.x = 499;
  state.mode = 'car';
  collectMarkers(out, state);
  assert.deepEqual(
    out.map((m) => m.color),
    ['#6be0bc', '#f2b632', '#91e57d', '#3d8bfd', '#7fd0ff', '#aab3ba'],
  );
  state.mode = 'foot';
  state.jobs.landmarks = [];
  state.helis = [];
  state.vehicles.cars = [car];
  state.bikes.stations = [];
  collectMarkers(out, state);
  assert.deepEqual(out.at(-1), { x: 499, z: 0, color: '#ffffff', size: 4.5 });
});

test('velká mapa a minimapa sdílejí značky garáže, zakázky, činnosti a směny', () => {
  const game = { activities: { active: null } },
    garage = new Garage(game);
  game.garage = garage;
  garage.active = { x: 2, z: 3 };
  const jobs = Object.assign(Object.create(Jobs.prototype), {
    game,
    job: { phase: 'pickup', pick: { x: 4, z: 5 } },
    waypoint: { x: 6, z: 7 },
  });
  const shifts = Object.assign(Object.create(Shifts.prototype), { active: { index: 0, stops: [{ x: 8, z: 9 }] } });
  const out = [];
  let i = jobs.writeMarkers(out);
  i = shifts.writeMarkers(out, i);
  assert.equal(i, 5);
  assert.deepEqual(out, [...jobs.markers(), ...shifts.markers()]);
  assert.deepEqual(
    out.map((m) => [m.x, m.z, m.color, m.size]),
    [
      [GARAGE.x, GARAGE.z, '#6be0bc', 5.5],
      [2, 3, '#6be0bc', 4],
      [4, 5, '#f2b632', 6.5],
      [6, 7, '#b07cff', 6],
      [8, 9, '#f2b632', 6.5],
    ],
  );
  const slot = out[3];
  game.activities.active = { site: { trial: { target: { x: 12, z: 15, name: 'Cíl' } } } };
  jobs.writeMarkers(out);
  assert.equal(out[3], slot);
  assert.deepEqual(slot, { x: 12, z: 15, color: '#caa8fa', size: 6 });
  assert.deepEqual(jobs.markers().at(-1), { ...slot, name: 'Cíl' });
  shifts.active = null;
  assert.deepEqual(shifts.markers(), []);
});
