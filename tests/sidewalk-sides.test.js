import test from 'node:test';
import assert from 'node:assert/strict';
import { RC } from '../src/config.js';
import {
  buildSidewalkSides,
  classifySidewalkSides,
  CURB_ONLY,
  SIDE_KIND,
  sidewalkMatches,
  sidewalkSidesEnabled,
} from '../src/world/sidewalk-sides.js';
import { CURB_WIDTH } from '../src/world/sidewalks.js';
import { FOOTWAY_KIND, SIDEWALK_TAG } from '../src/world/road-surfaces.js';

/**
 * Umělý svět: ulice 0 vede z (0, 100) do (200, 100), široká 8 m, s chodníkem 2 m. Severně od ní
 * (z < 100) je při jízdě na východ levá strana podle OSM. Další silnice jsou pěšiny
 * { pts, w, kind }. tags = [vlevo, vpravo] štítky chodníku ulice.
 */
function makeWorld(paths, { reverse = false, tags = [0, 0] } = {}) {
  const street = reverse
    ? [
        [200, 100],
        [100, 100],
        [0, 100],
      ]
    : [
        [0, 100],
        [100, 100],
        [200, 100],
      ];
  const roads = [{ pts: street, cls: RC.RESIDENTIAL, w: 8 }, ...paths.map((p) => ({ cls: RC.FOOTWAY, w: 2, ...p }))];
  const rpx = [],
    rpz = [],
    rOff = [0];
  for (const road of roads) {
    for (const [x, z] of road.pts) (rpx.push(x), rpz.push(z));
    rOff.push(rpx.length);
  }
  return {
    rCount: roads.length,
    rOff: Int32Array.from(rOff),
    rpx: Float32Array.from(rpx),
    rpz: Float32Array.from(rpz),
    r: {
      cls: Uint8Array.from(roads.map((r) => r.cls)),
      w: Float32Array.from(roads.map((r) => r.w)),
      flags: new Uint8Array(roads.length),
    },
    minX: -50,
    minZ: -50,
    maxX: 300,
    maxZ: 300,
    tunnelRoads: new Set(),
    roadSurfaceTable: {},
    footwayKind: (i) => roads[i].kind ?? 0,
    roadTaggedWidth: (i) => roads[i].tagged ?? 0,
    sidewalkTag: (i, side) => (i === 0 ? tags[side < 0 ? 0 : 1] : 0),
  };
}

const base = (world) => Float32Array.from({ length: world.rCount }, (_, i) => (i === 0 ? 2 : 0));
const classify = (world) => classifySidewalkSides(world, 0, base(world), sidewalkMatches(world, base(world)));
// Pěšina souběžně se severním okrajem vozovky (z = 96) s osou gap metrů od okraje.
const north = (gap, from = 0, to = 200) => ({
  pts: [
    [from, 96 - gap],
    [(from + to) / 2, 96 - gap],
    [to, 96 - gap],
  ],
});

test('přilehlá pěšina se pohltí do chodníku s šířkou k jejímu vnějšímu okraji', () => {
  // Šířka pěšiny 2 m je zapsaná v mapě.
  const world = makeWorld([{ ...north(1.2), tagged: 2 }]);
  const [left, right] = classify(world);
  assert.equal(left.kind, SIDE_KIND.attached);
  assert.ok(Math.abs(left.width - 2.2) < 1e-4, 'vnější okraj pěšiny je 2,2 m od vozovky');
  assert.equal(right.kind, SIDE_KIND.default);
  assert.equal(right.width, 2);
  const built = buildSidewalkSides(world, base(world));
  assert.ok(Math.abs(built.sides[0] - 2.2) < 1e-4);
  assert.equal(built.sides[1], 2);
  assert.ok(Math.abs(built.widths[0] - 2.2) < 1e-4, 'world.sidewalks je větší z obou stran');
  // Oba úseky pěšiny (body 3 a 4) leží v chodníku.
  assert.deepEqual([...built.absorbed].sort(), [3, 4]);
});

test('bez šířky v mapě se chodník u obrubníku nezúží pod dosavadní šířku', () => {
  const [narrow] = classify(makeWorld([north(0)]));
  assert.equal(narrow.kind, SIDE_KIND.attached);
  assert.equal(narrow.width, 2, 'vnější okraj pěšiny 1 m, dosavadní chodník 2 m');
  const [wide] = classify(makeWorld([north(2.5)]));
  assert.equal(wide.kind, SIDE_KIND.separate, 'vnitřní okraj 1,5 m od vozovky');
  const [tagged] = classify(makeWorld([{ ...north(0), tagged: 1.6 }]));
  assert.ok(Math.abs(tagged.width - 1.5) < 1e-6, 'šířka z mapy 1,6 m dá okraj 0,8 m, omezený na 1,5 m');
});

test('pěšina za travnatým pásem 3 m zůstane, u vozovky je jen obrubník', () => {
  const world = makeWorld([north(4)]);
  const [left] = classify(world);
  assert.equal(left.kind, SIDE_KIND.separate);
  assert.deepEqual(left.paths, [1]);
  const built = buildSidewalkSides(world, base(world));
  assert.equal(built.sides[0], CURB_ONLY);
  assert.equal(built.absorbed.size, 0, 'odsazená pěšina se nepohltí');
});

test('pěšina jen přes polovinu délky ulice chodník nemění', () => {
  const [left] = classify(makeWorld([north(1.2, 0, 90)]));
  assert.equal(left.kind, SIDE_KIND.default);
  assert.ok(left.cover > 0.4 && left.cover < 0.6);
});

test('přechod ani ostrůvek se do souběžných pěšin nepočítá', () => {
  for (const kind of [FOOTWAY_KIND.prechod, FOOTWAY_KIND.ostruvek]) {
    const [left] = classify(makeWorld([{ ...north(1.2), kind }]));
    assert.equal(left.kind, SIDE_KIND.default);
  }
});

test('šikmá pěšina bez druhu se nepočítá, chodník podle mapy (footway=sidewalk) ano', () => {
  const slanted = {
    pts: [
      [0, 92],
      [200, 60],
    ],
  };
  assert.equal(classify(makeWorld([slanted]))[0].kind, SIDE_KIND.default);
  const [left] = classify(makeWorld([{ ...north(1.2), kind: FOOTWAY_KIND.chodnik }]));
  assert.equal(left.kind, SIDE_KIND.attached);
});

test('štítek „bez chodníku“ chodník na straně zruší i se souběžnou pěšinou', () => {
  const world = makeWorld([north(1.2)], { tags: [SIDEWALK_TAG.ne, 0] });
  const [left, right] = classify(world);
  assert.equal(left.kind, SIDE_KIND.none);
  assert.equal(right.kind, SIDE_KIND.default);
  const built = buildSidewalkSides(world, base(world));
  assert.deepEqual([...built.sides.slice(0, 2)], [0, 2]);
  assert.equal(built.absorbed.size, 0);
});

test('štítek „zvlášť“ bez nalezené pěšiny ponechá dnešní chodník', () => {
  const [left, right] = classify(makeWorld([], { tags: [SIDEWALK_TAG.zvlast, SIDEWALK_TAG.zvlast] }));
  assert.equal(left.kind, SIDE_KIND.default);
  assert.equal(right.kind, SIDE_KIND.default);
});

test('u opačně orientované ulice je severní pěšina vpravo', () => {
  const world = makeWorld([north(1.2)], { reverse: true });
  const [left, right] = classify(world);
  assert.equal(left.kind, SIDE_KIND.default);
  assert.equal(right.kind, SIDE_KIND.attached);
});

test('obě strany jen s obrubníkem: šířka ulice pro zpětnou slučitelnost je šířka obrubníku', () => {
  const south = {
    pts: [
      [0, 108],
      [200, 108],
    ],
  };
  const world = makeWorld([north(4), south]);
  const built = buildSidewalkSides(world, base(world));
  assert.deepEqual([...built.sides.slice(0, 2)], [CURB_ONLY, CURB_ONLY]);
  assert.equal(built.widths[0], Math.fround(CURB_WIDTH));
});

test('chodníky podle mapy potřebují vrstvu povrchu cest a vypne je ?chodnikyMapa=0', () => {
  assert.equal(sidewalkSidesEnabled({ roadSurfaceTable: {} }), true);
  assert.equal(sidewalkSidesEnabled({ roadSurfaceTable: {} }, '0'), false);
  assert.equal(sidewalkSidesEnabled({ roadSurfaceTable: null }), false);
});

test('pěšina za tramvajovým pásem zůstane přilehlým chodníkem s šířkou za kolejemi', () => {
  const world = makeWorld([{ ...north(3.6), tagged: 2 }]);
  // Tramvajová kolej 1,2 m severně od okraje vozovky (z = 94,8) posune chodník o 2,55 m.
  world.tramTracks = [
    {
      rail: { flags: 0, pts: [0, 94.8, 200, 94.8] },
      minX: 0,
      maxX: 200,
      minZ: 94.8,
      maxZ: 94.8,
    },
  ];
  const [left] = classify(world);
  assert.equal(left.kind, SIDE_KIND.attached);
  assert.ok(left.width >= 2 && left.width <= 2.3, `šířka za kolejemi vyšla ${left.width}`);
  const built = buildSidewalkSides(world, base(world));
  assert.ok(built.sides[0] >= 2);
  assert.deepEqual([...built.absorbed].sort(), [3, 4]);
});

test('většina přilehlé délky zachová chodník i při odskoku krátkého konce ulice', () => {
  // 130 m přímo u obrubníku, 70 m dál za zálivem (průměr inner > 1 m, ale většina leží u obrubníku).
  const world = makeWorld([north(1.2, 0, 130), north(4.0, 130, 200)]);
  const [left] = classify(world);
  assert.equal(left.kind, SIDE_KIND.attached);
  assert.ok(left.width >= 2 && left.width <= 2.3);
  const built = buildSidewalkSides(world, base(world));
  assert.ok(built.sides[0] >= 2);
  assert.equal(built.absorbed.has(3), true, 'přilehlá pěšina se pohltí');
  assert.equal(built.absorbed.has(6), false, 'odsazený úsek zůstane samostatný');
});
