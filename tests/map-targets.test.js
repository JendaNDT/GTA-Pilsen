import assert from 'node:assert/strict';
import test from 'node:test';
import { readMapLayers, toggleMapLayer } from '../src/game/map-layers.js';
import { HELI_SITES, heliPlace, ownedCarPlace, pickMapTarget, stopPlace } from '../src/game/map-targets.js';

test('výběr na mapě najde vrtulník, vlastní auto, aktivitu i zastávku MHD a respektuje skryté vrstvy', () => {
  const layers = readMapLayers();
  const sites = [
    { x: 100, z: 100, name: 'Škodaland', activity: true },
    { x: 200, z: 100, name: 'Garáž u hlavního nádraží', garage: true },
    { x: 300, z: 100, name: 'Služebna', police: true },
    { x: 400, z: 100, name: 'Kolo', bike: true },
  ];
  const landmarks = [{ x: 500, z: 100, name: 'Radnice', found: true }];
  const helis = [{ x: 600, z: 100, name: HELI_SITES[0].name, aliases: HELI_SITES[0].aliases }];
  const ownedCar = { x: 700, z: 100 };
  const stops = [['Náměstí Republiky', 800, 100, '101/2']];
  const timetable = {
    stops,
    *nearby(x, z, r) {
      for (const [i, [, sx, sz]] of stops.entries()) {
        if (Math.hypot(sx - x, sz - z) <= r) yield [i, sx, sz];
      }
    },
  };
  const base = { scale: 0.8, mode: 'foot', layers, sites, landmarks, helis, ownedCar, timetable };

  assert.equal(pickMapTarget({ x: 604, z: 102 }, base)?.name, 'Heliport FN Lochotín');
  assert.equal(pickMapTarget({ x: 703, z: 100 }, base)?.name, 'Moje auto');
  assert.equal(pickMapTarget({ x: 802, z: 101 }, base)?.title, 'Náměstí Republiky · stanoviště 2');
  assert.equal(pickMapTarget({ x: 402, z: 100 }, base)?.name, 'Kolo');

  // V režimu auta jsou sdílená kola výchozí skrytá, takže nesmí zachytit klik.
  assert.equal(pickMapTarget({ x: 402, z: 100 }, { ...base, mode: 'car' }), null);

  // Vypnutí vrstvy vozidel skryje vrtulníky, vlastní auto i garáž.
  const noVehicles = toggleMapLayer(layers, 'vehicles', 'foot');
  assert.equal(pickMapTarget({ x: 600, z: 100 }, { ...base, layers: noVehicles }), null);
  assert.equal(pickMapTarget({ x: 700, z: 100 }, { ...base, layers: noVehicles }), null);
  assert.equal(pickMapTarget({ x: 200, z: 100 }, { ...base, layers: noVehicles }), null);

  // Vypnutí vrstvy MHD a malé přiblížení skryje klikání na zastávky.
  const noTransit = toggleMapLayer(layers, 'transit', 'foot');
  assert.equal(pickMapTarget({ x: 800, z: 100 }, { ...base, layers: noTransit }), null);
  assert.equal(pickMapTarget({ x: 800, z: 100 }, { ...base, scale: 0.2 }), null);

  // Pomocné převody zachovají správné údaje.
  assert.equal(heliPlace(helis[0]).heli, true);
  assert.equal(ownedCarPlace(ownedCar).ownedCar, true);
  assert.equal(ownedCarPlace(null), null);
  assert.equal(stopPlace(stops[0], 0).station, 0);

  // Jedoucí spoj MHD jde vybrat kliknutím a při vypnuté vrstvě MHD se nezachytí.
  const transitVehicles = [
    {
      visible: false,
      x: 920,
      z: 100,
      s: 920,
      stopIndex: 0,
      route: { type: 'tram', ref: '4', pts: new Float32Array([0, 0, 1000, 0]) },
      destination: 'Košutka',
      event: { trip: { destination: 'Košutka', stops: [{ stop: 0 }] } },
    },
  ];
  const pickedTram = pickMapTarget({ x: 923, z: 101 }, { ...base, transitVehicles });
  assert.equal(pickedTram?.transitVehicle, true);
  assert.equal(pickedTram?.title, 'Tramvaj 4 → Košutka');
  assert.equal(pickedTram?.nextStop?.name, 'Náměstí Republiky');
  assert.equal(pickMapTarget({ x: 923, z: 101 }, { ...base, layers: noTransit, transitVehicles }), null);
});
