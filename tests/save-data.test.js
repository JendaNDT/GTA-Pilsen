import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseSave } from '../src/game/save-data.js';

test('v1 i v2 uchovají platný postup a izolují poškozená pole', () => {
  for (const v of [1, 2]) {
    const record = {
      v,
      money: 950,
      found: {},
      garage: { model: 'hatch' },
      stats: { deliveries: 4, shifts: 'chyba' },
      car: { model: {} },
      job: { active: {}, last: { type: 'taxi', state: 'paid', note: {} } },
    };
    const saved = parseSave(JSON.stringify(record));
    assert.deepEqual(saved.found, []);
    assert.equal(saved.money, 950);
    assert.deepEqual(saved.garage, record.garage);
    assert.deepEqual(saved.stats, { deliveries: 4 });
    assert.equal(saved.car, null);
    assert.deepEqual(saved.job, { active: null, last: { type: 'taxi', state: 'paid' } });
  }
});

test('platné památky a poloha zůstanou čitelné, neznámý formát se nepoužije', () => {
  const s = parseSave('{"v":2,"found":["Radnice",7],"x":21,"z":-13,"money":"?"}');
  assert.deepEqual([s.found, s.x, s.z, s.money], [['Radnice'], 21, -13, 500]);
  for (const raw of [null, '[', 'null', '{"v":3}', '[]']) assert.equal(parseSave(raw), null);
});

test('uložený identifikátor aktivity přežije načtení a starší zápis má bezpečný výchozí stav', () => {
  assert.equal(parseSave('{"v":2,"activity":"skodaland-minigolf"}').activity, 'skodaland-minigolf');
  assert.equal(parseSave('{"v":2,"activity":{"x":50}}').activity, null);
  assert.equal(parseSave('{"v":1}').activity, null);
});

test('zprůhlednění má bezpečnou výchozí hodnotu a pamatuje si výslovné vypnutí', () => {
  for (const raw of ['{"v":1}', '{"v":2,"cameraOcclusionEnabled":null}', '{"v":2,"cameraOcclusionEnabled":0}']) {
    assert.equal(parseSave(raw).cameraOcclusionEnabled, true);
  }
  assert.equal(parseSave('{"v":2,"cameraOcclusionEnabled":false}').cameraOcclusionEnabled, false);
});

test('vrstvy 2D mapy se načtou bezpečně a starší uložení bez nich nezpůsobí chybu', () => {
  assert.equal(Object.hasOwn(parseSave('{"v":1}'), 'mapLayers'), false);
  const parsed = parseSave('{"v":2,"mapLayers":{"landmarks":false,"bikes":true,"transit":"bad"}}');
  assert.deepEqual(parsed.mapLayers, {
    landmarks: false,
    activities: true,
    transit: true,
    bikes: true,
    vehicles: true,
    police: true,
    exploration: true,
  });
});

test('prozkoumanost území se načte bezpečně a poškozená data se vyhodnotí jako null', () => {
  assert.equal(Object.hasOwn(parseSave('{"v":1}'), 'explored'), false);
  assert.deepEqual(parseSave('{"v":2,"explored":{"cols":4,"rows":2,"bits":"AA=="}}').explored, {
    cols: 4,
    rows: 2,
    bits: 'AA==',
  });
  assert.equal(parseSave('{"v":2,"explored":{"cols":130,"rows":77,"bits":"AA=="}}').explored, null);
  assert.equal(parseSave('{"v":2,"explored":{"cols":-1,"rows":10,"bits":"AA=="}}').explored, null);
  assert.equal(parseSave('{"v":2,"explored":"bad"}').explored, null);
});

test('styl 2D mapy má bezpečnou výchozí hodnotu a starší uložení bez něj funguje', () => {
  assert.equal(Object.hasOwn(parseSave('{"v":1}'), 'mapStyle'), false);
  assert.equal(parseSave('{"v":2,"mapStyle":"aerial"}').mapStyle, 'aerial');
  assert.equal(parseSave('{"v":2,"mapStyle":"jiny"}').mapStyle, 'vector');
});
