import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MAP_LAYERS,
  isLayerVisible,
  readMapLayers,
  serializeMapLayers,
  toggleMapLayer,
} from '../src/game/map-layers.js';

test('výchozí vrstvy zapínají vše a sdílená kola řídí podle režimu hráče', () => {
  const layers = readMapLayers();
  assert.equal(MAP_LAYERS.length, 7);
  for (const id of ['landmarks', 'activities', 'transit', 'vehicles', 'police', 'exploration']) {
    assert.equal(isLayerVisible(layers, id, 'foot'), true);
    assert.equal(isLayerVisible(layers, id, 'car'), true);
  }
  assert.equal(layers.bikes, null);
  assert.equal(isLayerVisible(layers, 'bikes', 'foot'), true);
  assert.equal(isLayerVisible(layers, 'bikes', 'bike'), true);
  assert.equal(isLayerVisible(layers, 'bikes', 'car'), false);
  assert.equal(isLayerVisible(layers, 'bikes', 'heli'), false);
  assert.equal(isLayerVisible(layers, 'bikes', 'transit'), false);
});

test('ruční přepnutí kol uloží konkrétní volbu nezávislou na režimu', () => {
  const base = readMapLayers();
  const shownInCar = toggleMapLayer(base, 'bikes', 'car');
  assert.equal(shownInCar.bikes, true);
  assert.equal(isLayerVisible(shownInCar, 'bikes', 'car'), true);
  const hiddenOnFoot = toggleMapLayer(base, 'bikes', 'foot');
  assert.equal(hiddenOnFoot.bikes, false);
  assert.equal(isLayerVisible(hiddenOnFoot, 'bikes', 'foot'), false);
  const toggledLandmarks = toggleMapLayer(base, 'landmarks', 'foot');
  assert.equal(isLayerVisible(toggledLandmarks, 'landmarks', 'foot'), false);
  const hiddenExploration = toggleMapLayer(base, 'exploration', 'foot');
  assert.equal(isLayerVisible(hiddenExploration, 'exploration', 'foot'), false);
});

test('čtení vrstev odolá poškozeným nebo starším datům a zahodí cizí klíče', () => {
  for (const bad of [null, undefined, 'x', [], 42, { landmarks: 'ne', bikes: 1, extra: true }]) {
    const parsed = readMapLayers(bad);
    assert.deepEqual(parsed, {
      landmarks: true,
      activities: true,
      transit: true,
      bikes: null,
      vehicles: true,
      police: true,
      exploration: true,
    });
  }
  const saved = serializeMapLayers({
    landmarks: false,
    bikes: false,
    police: false,
    exploration: false,
    unknown: false,
  });
  assert.deepEqual(saved, {
    landmarks: false,
    activities: true,
    transit: true,
    bikes: false,
    vehicles: true,
    police: false,
    exploration: false,
  });
});
