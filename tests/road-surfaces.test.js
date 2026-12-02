import assert from 'node:assert/strict';
import test from 'node:test';
import { RC } from '../src/config.js';
import {
  defaultSurface,
  packRoadSurfaces,
  ROAD_SURFACE,
  roadSide,
  sidewalkTagOf,
  SIDEWALK_TAG,
  validRoadSurfaces,
} from '../src/world/road-surfaces.js';
import { worldFixture } from './helpers/world-fixture.js';

const sample = () => ({
  version: 1,
  osm: '2026-12-01T00:00:00Z',
  sources: { roads: 'abcd1234' },
  surface: [1, 4, 0],
  sidewalk: [1 | (3 << 2), 0, 2 | (2 << 2)],
  footway: [0, 0, 1],
  width: [0, 25, 0],
});

test('vrstva povrchu cest má ověřený tvar a rozsahy kódů', () => {
  assert.equal(validRoadSurfaces(sample()), true);
  assert.equal(validRoadSurfaces({ ...sample(), version: 2 }), false);
  assert.equal(validRoadSurfaces({ ...sample(), footway: [0, 0] }), false);
  assert.equal(validRoadSurfaces({ ...sample(), surface: [1, 99, 0] }), false);
  assert.equal(validRoadSurfaces({ ...sample(), sources: {} }), false);
  assert.equal(validRoadSurfaces(null), false);
  assert.equal(packRoadSurfaces(sample(), 4), null, 'jiný počet silnic');
  const packed = packRoadSurfaces(sample(), 3);
  assert.equal(packed.surface[1], ROAD_SURFACE.kostky);
  assert.equal(packed.width[1], 25);
});

test('strany chodníku a výchozí povrch podle druhu cesty', () => {
  // Silnice míří na východ (+x); sever je −z. Vlevo je tedy sever, vpravo jih.
  assert.equal(roadSide(1, 0, 0, -1), -1);
  assert.equal(roadSide(1, 0, 0, 1), 1);
  assert.equal(roadSide(0, 1, 1, 0), -1, 'na jih: vlevo je východ');
  const code = 1 | (3 << 2);
  assert.equal(sidewalkTagOf(code, -1), SIDEWALK_TAG.ano);
  assert.equal(sidewalkTagOf(code, 1), SIDEWALK_TAG.zvlast);
  assert.equal(defaultSurface(RC.TRACK), ROAD_SURFACE.sterk);
  assert.equal(defaultSurface(RC.PATH), ROAD_SURFACE.hlina);
  assert.equal(defaultSurface(RC.FOOTWAY, 2), ROAD_SURFACE.dlazba);
  assert.equal(defaultSurface(RC.FOOTWAY, 0), ROAD_SURFACE.sterk);
  assert.equal(defaultSurface(RC.CYCLEWAY), ROAD_SURFACE.asfalt);
  assert.equal(defaultSurface(RC.PEDESTRIAN), ROAD_SURFACE.dlazba);
  assert.equal(defaultSurface(RC.STEPS), ROAD_SURFACE.beton);
  assert.equal(defaultSurface(RC.RESIDENTIAL), ROAD_SURFACE.asfalt);
});

test('svět načte povrch cest z OSM a Bezručova má kostky s chodníky po obou stranách', async () => {
  const world = await worldFixture();
  assert.ok(world.roadSurfaceTable, 'vrstva odpovídá silnicím hry');
  assert.equal(world.roadSurfaceTable.surface.length, world.rCount);
  const bezrucova = world.roadNames.indexOf('Bezručova');
  const road = [...world.r.name.keys()].find(
    (i) => world.r.name[i] === bezrucova && world.r.cls[i] === RC.RESIDENTIAL && world.rpx[world.rOff[i]] < 0,
  );
  assert.equal(world.roadSurface(road), ROAD_SURFACE.kostky);
  assert.equal(world.sidewalkTag(road, -1), SIDEWALK_TAG.ano);
  assert.equal(world.sidewalkTag(road, 1), SIDEWALK_TAG.ano);
  assert.equal(world.footwayKind(road), 0);
  const sidewalks = [...world.r.cls.keys()].filter((i) => world.footwayKind(i) === 1).length;
  assert.ok(sidewalks > 1000, 'chodníky zakreslené zvlášť: ' + sidewalks);
});
