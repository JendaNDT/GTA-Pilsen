import assert from 'node:assert/strict';
import test from 'node:test';
import { fastTravelState, findSafeFootSpot } from '../src/game/map-fast-travel.js';
import { ACTIVITY_SITES } from '../src/game/activity-sites.js';
import { GARAGE } from '../src/game/garage.js';

const LANDMARKS = [
  { name: 'Radnice', x: 20, z: -45, found: true },
  { name: 'Vodní hamr Dobřív', x: 20100, z: 3200, found: false },
];

test('fastTravelState povolí objevené památky, aktivity, garáž a zaparkované vlastní auto', () => {
  const radnice = fastTravelState({ name: 'Radnice', x: 20, z: -45, landmark: true }, { landmarks: LANDMARKS });
  assert.equal(radnice.supported, true);
  assert.equal(radnice.allowed, true);
  assert.equal(radnice.target.kind, 'landmark');
  assert.equal(radnice.confirm, '');

  const bowling = fastTravelState({ ...ACTIVITY_SITES[1], activity: true });
  assert.equal(bowling.allowed, true);
  assert.equal(bowling.target.kind, 'activity');
  assert.equal(bowling.target.x, ACTIVITY_SITES[1].returnPoint.x);
  assert.equal(bowling.target.direct, true);

  const garage = fastTravelState({ ...GARAGE, garage: true });
  assert.equal(garage.allowed, true);
  assert.equal(garage.target.kind, 'garage');

  const ownCar = { x: 140, z: 80, yaw: 1.1 };
  const toCar = fastTravelState({ name: 'Moje auto', x: 140, z: 80, ownedCar: true }, { garage: { active: ownCar } });
  assert.equal(toCar.allowed, true);
  assert.equal(toCar.target.kind, 'ownedCar');

  // Pokud hráč v autě už sedí, přesun k němu nedává smysl.
  const insideCar = fastTravelState(
    { name: 'Moje auto', x: 140, z: 80, ownedCar: true },
    { mode: 'car', car: ownCar, garage: { active: ownCar } },
  );
  assert.equal(insideCar.allowed, false);
  assert.equal(insideCar.locked, true);
  assert.match(insideCar.reason, /sedíš/);
});

test('fastTravelState zablokuje neobjevenou památku, pátrání a nepodporované cíle a vyžádá potvrzení při zakázce', () => {
  const hidden = fastTravelState(
    { name: 'Vodní hamr Dobřív', x: 20100, z: 3200, landmark: true },
    { landmarks: LANDMARKS },
  );
  assert.equal(hidden.supported, true);
  assert.equal(hidden.allowed, false);
  assert.equal(hidden.locked, true);
  assert.match(hidden.reason, /nejdřív objev/);

  const wanted = fastTravelState(
    { name: 'Radnice', x: 20, z: -45, landmark: true },
    { landmarks: LANDMARKS, wanted: 2 },
  );
  assert.equal(wanted.supported, true);
  assert.equal(wanted.allowed, false);
  assert.equal(wanted.locked, true);
  assert.match(wanted.reason, /pátrání/);

  const withJob = fastTravelState({ ...GARAGE, garage: true }, { hasActiveJob: true });
  assert.equal(withJob.allowed, true);
  assert.match(withJob.confirm, /ukončí/);

  for (const unsupported of [
    { name: 'Americká', x: 100, z: 100, street: true },
    { name: 'Náměstí Republiky', x: 0, z: 0, stop: true },
    { name: 'Tramvaj 4', x: 0, z: 0, transitVehicle: true },
    { name: 'Kolo', x: 0, z: 0, bike: true },
    { name: 'Heliport', x: 0, z: 0, heli: true },
    { name: 'Služebna', x: 0, z: 0, police: true },
    { name: 'Vybrané místo', x: 500, z: 500 },
  ]) {
    const res = fastTravelState(unsupported, { landmarks: LANDMARKS });
    assert.equal(res.supported, false);
    assert.equal(res.allowed, false);
  }
});

test('findSafeFootSpot najde nejbližší volný bod mimo vozovku a respektuje minimální odstup u auta', () => {
  const world = {
    heightAt: () => 0,
    groundY: () => 0,
    onCarriageway: (x) => Math.abs(x) < 3,
  };
  const bounds = { minX: -100, maxX: 100, minZ: -100, maxZ: 100 };
  const spot = findSafeFootSpot(world, { x: 0, z: 0 }, bounds, () => true);
  assert.ok(spot);
  assert.ok(Math.abs(spot.x) >= 3);

  const besideCar = findSafeFootSpot(world, { x: 20, z: 0 }, bounds, () => true, { minRadius: 2.5 });
  assert.ok(besideCar);
  assert.ok(Math.hypot(besideCar.x - 20, besideCar.z) >= 2.49);
});
