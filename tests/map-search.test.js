import assert from 'node:assert/strict';
import test from 'node:test';
import { buildStreetIndex, categoryMatches, searchPlaces } from '../src/game/map-search.js';

function fakeWorld() {
  return {
    playMinX: -5000,
    playMaxX: 5000,
    playMinZ: -5000,
    playMaxZ: 5000,
    roadNames: ['', 'Americká', 'Nádražní', 'Mimo oblast'],
    rCount: 4,
    r: { name: [1, 1, 2, 2] },
    rOff: [0, 2, 4, 6, 8],
    rpx: [100, 200, 220, 320, 50, 150, 3400, 3500],
    rpz: [50, 50, 50, 50, 100, 100, 100, 100],
    meta: {
      places: [
        [0, 0, 'Plzeň', 'city'],
        [3450, 100, 'Rokycany', 'town'],
      ],
    },
  };
}

test('rejstřík ulic sloučí úseky jedné ulice a rozliší stejný název v různých obcích', () => {
  const streets = buildStreetIndex(fakeWorld());
  assert.equal(streets.length, 3);
  const americka = streets.find((s) => s.name === 'Americká');
  assert.equal(americka.title, 'Americká · ulice');
  assert.equal(americka.street, true);
  const nadrazni = streets.filter((s) => s.name === 'Nádražní');
  assert.equal(nadrazni.length, 2);
  assert.ok(nadrazni.some((s) => s.title === 'Nádražní · ulice (Plzeň)'));
  assert.ok(nadrazni.some((s) => s.title === 'Nádražní · ulice (Rokycany)'));
});

test('vyhledávání najde ulice bez diakritiky, živé vrtulníky i vlastní auto', () => {
  const streets = buildStreetIndex(fakeWorld());
  const places = [
    ...streets,
    { x: 10, z: 10, name: 'Garáž u hlavního nádraží', garage: true, key: 'garaz u hlavniho nadrazi' },
    { x: 150, z: 150, name: 'Škodaland', activity: true, key: 'skodaland' },
  ];
  const dynamicPlaces = [
    { x: 48, z: 52, name: 'Vrtulník · náměstí Republiky', heli: true, aliases: ['vrtulník', 'heliport'] },
    { x: 90, z: 90, name: 'Moje auto', ownedCar: true, aliases: ['vlastní auto'] },
  ];
  const focus = () => ({ x: 0, z: 0 });

  assert.equal(searchPlaces('americka', { places, dynamicPlaces, focus })[0].name, 'Americká');
  assert.equal(
    searchPlaces('nadrazni rokycany', { places, dynamicPlaces, focus })[0].title,
    'Nádražní · ulice (Rokycany)',
  );
  assert.equal(searchPlaces('vrtulnik', { places, dynamicPlaces, focus })[0].heli, true);
  assert.equal(searchPlaces('moje auto', { places, dynamicPlaces, focus })[0].ownedCar, true);
});

test('rychlé kategorie řadí výsledky podle vzdálenosti a zahrnou vlastní auto u garáže', () => {
  const focus = () => ({ x: 0, z: 0 });
  const places = [
    { x: 800, z: 0, name: 'Škodaland', activity: true },
    { x: 200, z: 0, name: 'Bowling U Papírny', activity: true },
    { x: 500, z: 0, name: 'Garáž u hlavního nádraží', garage: true },
    { x: 600, z: 0, name: 'Kolo B', bike: true },
    { x: 100, z: 0, name: 'Kolo A', bike: true },
  ];
  const landmarks = [
    { x: 900, z: 0, name: 'Vzdálená', found: false },
    { x: 50, z: 0, name: 'Blízká', found: true },
  ];
  const helis = [
    { x: 1000, z: 0, name: 'Heliport Prazdroj' },
    { x: 48, z: 52, name: 'Vrtulník · náměstí Republiky' },
  ];
  const ownedCar = { x: 120, z: 30 };

  assert.deepEqual(
    categoryMatches('activities', { places, focus }).map((p) => p.name),
    ['Bowling U Papírny', 'Škodaland'],
  );
  assert.deepEqual(
    categoryMatches('landmarks', { places, landmarks, focus }).map((p) => p.name),
    ['Blízká', 'Vzdálená'],
  );
  assert.deepEqual(
    categoryMatches('helis', { places, helis, focus }).map((p) => p.name),
    ['Vrtulník · náměstí Republiky', 'Heliport Prazdroj'],
  );
  assert.deepEqual(
    categoryMatches('garage', { places, ownedCar, focus }).map((p) => p.name),
    ['Moje auto', 'Garáž u hlavního nádraží'],
  );
  assert.deepEqual(
    categoryMatches('bikes', { places, focus }).map((p) => p.name),
    ['Kolo A', 'Kolo B'],
  );
});
