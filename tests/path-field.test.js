import test from 'node:test';
import assert from 'node:assert/strict';
import { RC, RF } from '../src/config.js';
import {
  buildPathField,
  createPathField,
  decodeDistance,
  encodeDistance,
  fieldAt,
  fieldSpacing,
  FIELD_BAND,
  FIELD_EMPTY,
  PATH_CLASSES,
} from '../src/world/path-field.js';
import { ROAD_SURFACE } from '../src/world/road-surfaces.js';
import { worldFixture } from './helpers/world-fixture.js';

const SIZE = 256,
  PIXELS = 129; // rozestup 2 m stačí pro přesnost a test běží rychle

/** Malý svět ze seznamu cest {cls, w, pts, flags, surface, width}. Dlaždice 256 m, 2 × 1. */
function makeWorld(roads, cols = 2, rows = 1) {
  const rpx = [],
    rpz = [],
    cls = [],
    w = [],
    flags = [];
  const pieces = Array.from({ length: cols * rows }, () => []);
  roads.forEach((road, i) => {
    const start = rpx.length;
    for (const [x, z] of road.pts) (rpx.push(x), rpz.push(z));
    cls.push(road.cls ?? RC.FOOTWAY);
    w.push(road.w ?? 2);
    flags.push(road.flags ?? 0);
    for (let cell = 0; cell < pieces.length; cell++) pieces[cell].push(i, start, rpx.length - 1);
  });
  return {
    r: { cls, w, flags },
    rpx: Float32Array.from(rpx),
    rpz: Float32Array.from(rpz),
    rPieces: pieces,
    cols,
    rows,
    minX: 0,
    minZ: 0,
    tunnelRoads: new Set(roads.flatMap((road, i) => (road.tunnel ? [i] : []))),
    roadSurface: (i) => roads[i].surface ?? 0,
    roadTaggedWidth: (i) => roads[i].width ?? 0,
  };
}

function distanceAt(field, x, z) {
  const spacing = fieldSpacing(SIZE, field.pixels);
  return fieldAt(field, Math.round(x / spacing), Math.round(z / spacing));
}

test('kódování vzdálenosti má krok 3,1 cm v rozsahu ±4 m', () => {
  assert.equal(encodeDistance(-4), 0);
  assert.equal(encodeDistance(4), 255);
  assert.equal(encodeDistance(10), 255);
  for (const d of [-3.21, -0.5, 0, 0.013, 1.7, 3.9])
    assert.ok(Math.abs(decodeDistance(encodeDistance(d)) - d) <= 0.016);
});

test('rovná cesta: vzdálenost k okraji s chybou do 3 cm a znaménko uvnitř a vně', () => {
  const world = makeWorld([
    {
      pts: [
        [10, 100],
        [240, 100.3],
      ],
      w: 2,
    },
  ]);
  const field = buildPathField(world, 0, 0, SIZE, PIXELS);
  const spacing = fieldSpacing(SIZE, PIXELS);
  let checked = 0;
  for (let j = 0; j < PIXELS; j++)
    for (let i = 20; i < 100; i++) {
      const x = i * spacing,
        z = j * spacing;
      const axis = 100 + (0.3 * (x - 10)) / 230;
      const expected = Math.abs(z - axis) - 1;
      const { distance, surface } = fieldAt(field, i, j);
      if (expected > FIELD_BAND - 0.02 && expected < FIELD_BAND + 0.02) continue;
      if (expected > FIELD_BAND) {
        assert.equal(distance, 4, 'mimo pás zůstane nejvyšší hodnota');
        continue;
      }
      assert.ok(Math.abs(distance - expected) <= 0.03, `${x} ${z}: ${distance} místo ${expected}`);
      assert.equal(surface, ROAD_SURFACE.sterk, 'chodník mimo město bez údaje má výchozí povrch');
      checked++;
    }
  assert.ok(checked > 100);
  assert.ok(distanceAt(field, 50, 100).distance < 0, 'uvnitř cesty je vzdálenost záporná');
  assert.ok(distanceAt(field, 50, 104).distance > 0, 'vně kladná');
});

test('oblouková cesta: vzdálenost k okraji s chybou do 3 cm', () => {
  const pts = [];
  for (let k = 0; k <= 200; k++) {
    const a = (k / 200) * Math.PI;
    pts.push([128 + 60 * Math.cos(a), 128 + 60 * Math.sin(a)]);
  }
  const world = makeWorld([{ pts, w: 3, cls: RC.PATH, surface: ROAD_SURFACE.hlina }]);
  const field = buildPathField(world, 0, 0, SIZE, 257);
  const spacing = fieldSpacing(SIZE, 257);
  let checked = 0;
  for (let j = 140; j < 257; j++)
    for (let i = 0; i < 257; i++) {
      const x = i * spacing - 128,
        z = j * spacing - 128;
      const expected = Math.abs(Math.hypot(x, z) - 60) - 1.5;
      if (expected > FIELD_BAND - 0.02) continue;
      const { distance, surface } = fieldAt(field, i, j);
      assert.ok(Math.abs(distance - expected) <= 0.03, `${x} ${z}: ${distance} místo ${expected}`);
      assert.equal(surface, ROAD_SURFACE.hlina);
      checked++;
    }
  assert.ok(checked > 300);
});

test('na křížení rozhoduje bližší okraj a jeho povrch', () => {
  const world = makeWorld([
    {
      pts: [
        [0, 100],
        [256, 100],
      ],
      w: 2,
      surface: ROAD_SURFACE.asfalt,
      cls: RC.CYCLEWAY,
    },
    {
      pts: [
        [100, 0],
        [100, 256],
      ],
      w: 4,
      surface: ROAD_SURFACE.sterk,
      cls: RC.TRACK,
    },
  ]);
  const field = buildPathField(world, 0, 0, SIZE, PIXELS);
  // Bod (96, 102): k okraji stezky 1 m vně, k okraji polní cesty 2 m vně.
  const near = distanceAt(field, 96, 102);
  assert.ok(Math.abs(near.distance - 1) <= 0.03);
  assert.equal(near.surface, ROAD_SURFACE.asfalt);
  // Bod (100, 110): na ose polní cesty, stezka 9 m daleko.
  const inside = distanceAt(field, 100, 110);
  assert.ok(Math.abs(inside.distance + 2) <= 0.03);
  assert.equal(inside.surface, ROAD_SURFACE.sterk);
  // Uprostřed křížení je hlubší vnitřek polní cesty (−2 m) proti stezce (−1 m).
  assert.equal(distanceAt(field, 100, 100).surface, ROAD_SURFACE.sterk);
});

test('mosty, tunely a silnice se do mapy nedostanou', () => {
  const world = makeWorld([
    {
      pts: [
        [0, 50],
        [256, 50],
      ],
      flags: RF.BRIDGE,
    },
    {
      pts: [
        [0, 150],
        [256, 150],
      ],
      tunnel: true,
    },
    {
      pts: [
        [0, 200],
        [256, 200],
      ],
      cls: RC.RESIDENTIAL,
      w: 6,
    },
  ]);
  assert.ok(!PATH_CLASSES.has(RC.RESIDENTIAL) && !PATH_CLASSES.has(RC.PEDESTRIAN));
  const field = buildPathField(world, 0, 0, SIZE, PIXELS);
  assert.ok(field.empty);
  for (let k = 0; k < field.data.length; k += 2) assert.equal(field.data[k], FIELD_EMPTY);
});

test('sousední dlaždice mají na společné hraně stejné hodnoty', () => {
  const world = makeWorld([
    {
      pts: [
        [200, 30],
        [256, 80],
        [310, 140],
      ],
      w: 2.4,
      cls: RC.CYCLEWAY,
    },
    {
      pts: [
        [240, 200],
        [270, 190],
      ],
      w: 1.4,
      cls: RC.PATH,
    },
  ]);
  const left = buildPathField(world, 0, 0, SIZE, PIXELS);
  const right = buildPathField(world, 256, 0, SIZE, PIXELS);
  let crossed = 0;
  for (let j = 0; j < PIXELS; j++) {
    const a = fieldAt(left, PIXELS - 1, j),
      b = fieldAt(right, 0, j);
    assert.deepEqual(a, b, `řádek ${j}`);
    if (a.distance < 0) crossed++;
  }
  assert.ok(crossed > 0, 'cesta hranici opravdu protíná');
});

test('šířka z mapy má přednost před výchozí', () => {
  const world = makeWorld([
    {
      pts: [
        [0, 100],
        [256, 100],
      ],
      w: 2,
      width: 5,
    },
  ]);
  const field = buildPathField(world, 0, 0, SIZE, PIXELS);
  assert.ok(Math.abs(distanceAt(field, 50, 100).distance + 2.5) <= 0.03);
  assert.ok(distanceAt(field, 50, 102).distance < 0, '2 m od osy je ještě na cestě');
});

test('stavba po krocích s termínem dá stejný výsledek jako najednou', () => {
  const pts = Array.from({ length: 60 }, (_, k) => [4 * k + 2, 120 + 30 * Math.sin(k / 6)]);
  const world = makeWorld([{ pts, w: 1.4, cls: RC.PATH }]);
  const whole = buildPathField(world, 0, 0, SIZE, PIXELS);
  const job = createPathField(world, 0, 0, SIZE, PIXELS);
  let clock = 0,
    rounds = 0;
  // Každé čtení času posune hodiny; termín vyprší po prvních úsecích každého kroku.
  while (!job.step(clock, () => clock++)) rounds++;
  assert.ok(rounds >= 2, 'stavba se rozložila do více kroků');
  assert.deepEqual(job.data, whole.data);
});

test('mapa ve hře: Smetanovy sady mají pěšiny s povrchem a stavba je rychlá', async () => {
  const world = await worldFixture();
  const size = 256;
  const tile = (x, z) => [
    world.minX + Math.floor((x - world.minX) / size) * size,
    world.minZ + Math.floor((z - world.minZ) / size) * size,
  ];
  const [sx, sz] = tile(-236, 270);
  const sady = buildPathField(world, sx, sz, size);
  const spacing = fieldSpacing(size, sady.pixels);
  // Pěšina 390 ve Smetanových sadech má podle mapy asfalt (E108).
  const point = fieldAt(sady, Math.round((-233.4 - sx) / spacing), Math.round((270 - sz) / spacing));
  assert.ok(point.distance < 0, 'bod na ose pěšiny je uvnitř');
  assert.equal(point.surface, ROAD_SURFACE.asfalt);

  // 20 dlaždic s nejdelšími cestami, medián času stavby.
  const length = new Map();
  for (let ci = 0; ci < world.cols * world.rows; ci++) {
    const pieces = world.rPieces[ci];
    if (!pieces) continue;
    let total = 0;
    for (let q = 0; q < pieces.length; q += 3) {
      if (!PATH_CLASSES.has(world.r.cls[pieces[q]])) continue;
      for (let p = pieces[q + 1]; p < pieces[q + 2]; p++)
        total += Math.hypot(world.rpx[p + 1] - world.rpx[p], world.rpz[p + 1] - world.rpz[p]);
    }
    length.set(ci, total);
  }
  const busiest = [...length].sort((a, b) => b[1] - a[1]).slice(0, 20);
  const measure = () =>
    busiest.map(([ci]) => {
      const x = world.minX + (ci % world.cols) * size,
        z = world.minZ + Math.floor(ci / world.cols) * size;
      const start = performance.now();
      buildPathField(world, x, z, size);
      return performance.now() - start;
    });
  measure(); // první průchod jen zahřeje překladač JavaScriptu, ve hře už běží
  const times = measure();
  times.sort((a, b) => a - b);
  const median = times[10];
  console.log(
    `mapa vzdáleností: medián ${median.toFixed(2)} ms, nejvýš ${times.at(-1).toFixed(2)} ms ` +
      `(nejdelší cesty v dlaždici ${(busiest[0][1] / 1000).toFixed(1)} km)`,
  );
  // Cíl je 4 ms na počítači autora; mez testu je volnější kvůli pomalejším strojům kontrol.
  assert.ok(median < 12, `medián ${median} ms`);
});

test('mapy cest staví jen střední a vyšší předvolba a vypne je ?pesiny=0', async () => {
  const { pathFieldsEnabled, PATH_SURFACE, PATH_LAYER, PATH_HARD } = await import('../src/world/path-field.js');
  assert.equal(pathFieldsEnabled('plny'), true);
  assert.equal(pathFieldsEnabled('zakladni'), true);
  assert.equal(pathFieldsEnabled('plny', '0'), false, '?pesiny=0 vrací dřívější vzhled');
  assert.equal(pathFieldsEnabled('puvodni'), false, '?teren=puvodni a ?obraz=puvodni');
  assert.equal(pathFieldsEnabled('vypnuto'), false, 'nízká předvolba');
  // Každý kód povrchu z E108 (0–11) má barvu, vrstvu kresby a příznak zpevnění.
  for (const table of [PATH_SURFACE, PATH_LAYER, PATH_HARD]) assert.equal(table.length, 12);
  assert.equal(PATH_LAYER[ROAD_SURFACE.trava], -1, 'tráva nemá kresbu dlažby');
});
