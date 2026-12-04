import assert from 'node:assert/strict';
import test from 'node:test';
import {
  collectPolicePatrols,
  collectTransitVehicles,
  formatPursuitStatus,
  transitNextStop,
  transitVehiclePlace,
  transitVehiclePose,
} from '../src/game/map-live.js';

function fakeRoute(type, ref, tx = 1, tz = 0) {
  return {
    type,
    ref,
    length: 500,
    pts: new Float32Array([0, 0, 500, 0]),
    posAt(s, _side, out) {
      out.x = s * tx;
      out.z = s * tz;
      out.tx = tx;
      out.tz = tz;
      return out;
    },
  };
}

const STOPS = [
  ['Náměstí Republiky', 10, 20, 'NR/1'],
  ['Hlavní nádraží', 400, 20, 'HN/2'],
  ['Slovany', 900, 80, 'SL/1'],
];

test('přehled MHD převádí viditelné i vzdálené vozy všech tří druhů a ořezává podle výřezu', () => {
  const tram = {
    visible: true,
    meshes: [{ position: { x: 55, z: 12 } }],
    yaw: Math.PI / 2,
    s: 55,
    route: fakeRoute('tram', '4', 1, 0),
    destination: 'Košutka',
  };
  const trolley = {
    visible: false,
    x: 120,
    z: 0,
    s: 120,
    route: fakeRoute('trolleybus', '16', 0, -1),
    destination: 'Doubravka',
  };
  const busOutside = {
    visible: false,
    x: 2000,
    z: 2000,
    s: 200,
    route: fakeRoute('bus', '30', 1, 0),
    destination: 'Bory',
  };

  const tramPose = transitVehiclePose(tram);
  assert.deepEqual(tramPose, { x: 55, z: 12, yaw: Math.PI / 2 });
  const trolleyPose = transitVehiclePose(trolley);
  assert.equal(trolleyPose.x, 120);
  assert.equal(Math.round((trolleyPose.yaw * 180) / Math.PI), 180);

  const visible = collectTransitVehicles([tram, trolley, busOutside], { minX: 0, minZ: -50, maxX: 500, maxZ: 50 });
  assert.equal(visible.length, 2);
  assert.deepEqual(
    visible.map((item) => [item.type, item.ref, item.destination]),
    [
      ['tram', '4', 'Košutka'],
      ['trolleybus', '16', 'Doubravka'],
    ],
  );
});

test('určení příští zastávky a klikatelného místa spoje ošetří nástup i jízdu za konečnou', () => {
  const trip = {
    destination: 'Slovany',
    stops: [{ stop: 0 }, { stop: 1 }, { stop: 2 }],
  };
  const boardingVehicle = {
    visible: false,
    x: 12,
    z: 20,
    s: 12,
    stopIndex: 0,
    doorsOpen: true,
    route: fakeRoute('tram', '1'),
    event: { trip },
  };
  const first = transitNextStop(boardingVehicle, STOPS);
  assert.equal(first.name, 'Náměstí Republiky');
  assert.equal(first.boarding, true);
  assert.equal(first.atTerminus, false);
  assert.equal(first.leavingRoute, false);

  const place = transitVehiclePlace(boardingVehicle, STOPS);
  assert.equal(place.title, 'Tramvaj 1 → Slovany');
  assert.equal(place.transitVehicle, true);
  assert.equal(place.nextStop.station, 0);

  const depotVehicle = { ...boardingVehicle, stopIndex: 3, doorsOpen: false };
  const end = transitNextStop(depotVehicle, STOPS);
  assert.equal(end.name, 'Slovany');
  assert.equal(end.boarding, false);
  assert.equal(end.atTerminus, true);
  assert.equal(end.leavingRoute, true);
});

test('policejní hlídky se sbírají jen při aktivním pátrání a pro vozy v režimu police', () => {
  const cars = [
    { mode: 'police', x: 100, z: 40, yaw: 1.2 },
    { mode: 'ai', typeId: 'police', x: 110, z: 40, yaw: 0 },
    { mode: 'police', x: 900, z: 900, yaw: 0 },
  ];
  const bounds = { minX: 0, minZ: 0, maxX: 500, maxZ: 500 };

  assert.deepEqual(collectPolicePatrols(cars, 0, bounds), []);
  const active = collectPolicePatrols(cars, 2, bounds);
  assert.equal(active.length, 1);
  assert.equal(active[0].x, 100);
  assert.equal(active[0].yaw, 1.2);
});

test('pruh pátrání skládá hvězdičky a důvod a při klidu vrací prázdný text', () => {
  assert.equal(formatPursuitStatus(0, { reason: 'Krádež auta' }), '');
  assert.equal(formatPursuitStatus(2, { reason: 'Krádež auta' }), 'Pátrání ★★ · Krádež auta');
  assert.equal(formatPursuitStatus(5, null), 'Pátrání ★★★★★');
});
