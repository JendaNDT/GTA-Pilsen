import assert from 'node:assert/strict';
import test from 'node:test';
import { RC } from '../src/config.js';
import { allowsAutoLamp, indexLampSurvey, streetLamps } from '../src/world/lamps.js';

function street(rows = []) {
  const world = {
    rPieces: [[0, 0, 1]],
    r: { cls: [RC.RESIDENTIAL], flags: [0], w: [6] },
    rpx: [0, 190],
    rpz: [0, 0],
    chunkIndex: (x) => Math.floor(x / 200),
    heightAt: () => 2,
    deckAt: () => -1e9,
    buildingAt: () => -1,
    isWater: () => false,
    collideCircle: () => false,
    blocksTramTrack: () => false,
    insideOtherCarriageway: (_, x, z) => Math.abs(z) < 3.15,
    nearestRoad: (x, z) => (Math.abs(z) < 18 ? { road: 0, x, z: 0, dx: 1, dz: 0, dist: Math.abs(z) } : null),
  };
  world.lampSurvey = indexLampSurvey(world, rows);
  return world;
}

test('světlo obou řad automatických sloupů míří k ose ulice', () => {
  const lamps = streetLamps(street(), 0);
  assert.ok(lamps.some((l) => l.z < 0) && lamps.some((l) => l.z > 0));
  for (const lamp of lamps) assert.ok(Math.abs(lamp.lightZ) < Math.abs(lamp.z));
});

test('mapovaný sloup má přednost i přes hranici dlaždice a parková lampa svítí pod sebe', () => {
  const world = street([
    [42, 201, 4],
    [43, 240, 60],
  ]);
  world.rpx[0] = 20;
  world.rpx[1] = 199;
  const plain = street();
  plain.rpx = world.rpx;
  assert.ok(streetLamps(plain, 0).some((l) => Math.hypot(l.x - 201, l.z - 4) < 24));
  const lamps = streetLamps(world, 1);
  assert.deepEqual(
    lamps.map((l) => [l.x, l.z]),
    [
      [201, 4],
      [240, 60],
    ],
  );
  assert.equal(lamps[1].lightX, lamps[1].x);
  assert.equal(lamps[1].lightZ, lamps[1].z);
  for (const l of streetLamps(world, 0)) assert.ok(Math.hypot(l.x - 201, l.z - 4) >= 24);
  lamps[0].intact = false;
  assert.equal(streetLamps(world, 1)[0].intact, undefined);
});

test('sloup ve vozovce ustoupí za obrubník, vynechá vybavení i nepoužitelný bod', () => {
  const world = street([
    [10, 38, 1],
    [11, 110, 50],
  ]);
  world.isWater = (x, z) => z > 40;
  world.transitStops = { tiles: new Map([[0, [{ kind: 'shelter', x: 38, z: 4 }]]]) };
  const lamps = streetLamps(world, 0),
    corrected = lamps.find((l) => l.id.endsWith('osm-10'));
  assert.equal(corrected.z, 4);
  assert.ok(Math.hypot(corrected.x - 38, corrected.z - 4) >= 2.4);
  assert.ok(!lamps.some((l) => l.id.endsWith('osm-11')));
  assert.ok(lamps.some((l) => !l.id.includes('osm-')));
});

test('svítidlo se vejde pod spodní desku i když pod most zasahuje jen výložník', () => {
  const w = street([[42, 70, 4]]);
  w.deckAt = (x, z, max) => (z < 3 ? [9, 8, -1e9].find((y) => y <= max) : -1e9);
  const lamp = streetLamps(w, 0).find((l) => l.id.endsWith('osm-42'));
  assert.ok(lamp.height > 4.5);
  assert.ok(lamp.y + lamp.height + 0.14 < 8 - 0.94);
  w.deckAt = (x, z, max) => (z < 3 && max >= 5 ? 5 : -1e9);
  w.lampSurvey = indexLampSurvey(w, [[42, 70, 4]]);
  assert.ok(!streetLamps(w, 0).some((l) => l.id.endsWith('osm-42')));
});

test('s plzeňským pasportem nevznikají automatické lampy v Plzni ani podél prázdných polí', () => {
  const w = street([[1, 20, 4]]);
  w.lampSurveyPlzen = true;
  w.districts = { at: (x) => (x < 100 ? 3 : 0) };
  w.bChunks = [Array(4).fill(0)];

  // Uvnitř Plzně se žádná automatická lampa negeneruje, zůstane jen zaměřený sloup.
  assert.equal(allowsAutoLamp(w, 0, RC.RESIDENTIAL, 50, 4), false);
  const plzenOnly = streetLamps(w, 0).filter((l) => l.x < 100);
  assert.deepEqual(
    plzenOnly.map((l) => [l.x, l.z]),
    [[20, 4]],
  );

  // Mimo Plzeň: prázdná silnice I.–III. třídy v polích bez budov nemá automatické lampy.
  assert.equal(allowsAutoLamp(w, 0, RC.PRIMARY, 150, 4), false);
  assert.equal(allowsAutoLamp(w, 0, RC.TERTIARY, 150, 4), false);
  // Obytná ulice nebo zastavěná dlaždice obce (>= 8 budov) mimo Plzeň osvětlení dostane.
  assert.equal(allowsAutoLamp(w, 0, RC.RESIDENTIAL, 150, 4), true);
  assert.equal(allowsAutoLamp(w, 0, RC.LIVING, 150, 4), true);
  w.bChunks = [Array(12).fill(0)];
  assert.equal(allowsAutoLamp(w, 0, RC.PRIMARY, 150, 4), true);
});
