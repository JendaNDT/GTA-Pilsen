import assert from 'node:assert/strict';
import test from 'node:test';
import {
  bankFor,
  buildRoadGrades,
  corridorWeight,
  gradeBlend,
  gradeCross,
  gradeHeight,
  gradeSurface,
  pinProfile,
  profileAt,
  smoothProfile,
  stripLift,
  CROSS_BANK,
  CROSS_TERRAIN,
  STRIP_LIFT,
} from '../src/world/road-grade.js';

test('vyhlazení odstraní schody po 8 m a zachová rovnoměrné stoupání', () => {
  // svah 6 % se zuby terénu po 8 m (vzorky po 2 m)
  const raw = Array.from({ length: 200 }, (_, i) => 0.06 * 2 * i + (Math.floor(i / 4) % 2 ? 0.12 : -0.12));
  const smooth = smoothProfile(raw);
  let worst = 0;
  for (let i = 20; i < 180; i++) worst = Math.max(worst, Math.abs(smooth[i - 1] - 2 * smooth[i] + smooth[i + 1]));
  let rough = 0;
  for (let i = 20; i < 180; i++) rough = Math.max(rough, Math.abs(raw[i - 1] - 2 * raw[i] + raw[i + 1]));
  assert.ok(worst < rough / 10, `zlom sklonu ${worst} proti ${rough}`);
  // stoupání zůstane
  assert.ok(Math.abs((smooth[150] - smooth[50]) / 200 - 0.06) < 0.002);
  // přímka zůstane přímkou i na koncích
  const line = smoothProfile(Array.from({ length: 50 }, (_, i) => 3 + 0.1 * i));
  for (let i = 0; i < 50; i++) assert.ok(Math.abs(line[i] - (3 + 0.1 * i)) < 1e-9, `přímka u konce ${i}`);
});

test('ukotvení: profil v křižovatce trefí cílovou výšku a dál se oprava ztrácí', () => {
  const flat = new Float64Array(101).fill(10);
  const pinned = pinProfile(flat, 2, [[100, 10.4]]);
  assert.ok(Math.abs(profileAt(pinned, 0, 101, 100) - 10.4) < 1e-9);
  assert.equal(pinned[0], 10); // 100 m daleko už beze změny
  assert.ok(pinned[40] > 10 && pinned[40] < 10.4); // plynulý přechod
  const two = pinProfile(flat, 2, [
    [20, 11],
    [180, 9],
  ]);
  assert.ok(Math.abs(profileAt(two, 0, 101, 100) - 10) < 1e-9); // mezi body lineárně
});

test('pás kolem silnice: plná váha na vozovce a krajnici, potom k nule', () => {
  assert.equal(corridorWeight(2, 3), 1);
  assert.equal(corridorWeight(3.5, 3), 1);
  assert.ok(corridorWeight(5, 3) > 0 && corridorWeight(5, 3) < 1);
  assert.equal(corridorWeight(20, 3), 0);
});

test('profily dvou navazujících silnic mají ve společném bodě stejnou výšku', () => {
  // silnice A z (0,0) do (100,0), silnice B z (100,0) do (100,100); terén se zuby
  const world = {
    rCount: 3,
    rOff: Int32Array.from([0, 2, 4, 6]),
    rpx: Float32Array.from([0, 100, 100, 100, 100, 160]),
    rpz: Float32Array.from([0, 0, 0, 100, 100, 100]),
    rpy: Float32Array.from([0, 0, 0, 0, 7.2, 7.2]),
  };
  const terrain = (x, z) => 0.02 * x + 0.05 * z + (Math.floor((x + z) / 8) % 2 ? 0.1 : -0.1);
  // silnice 2 je most (pevná výška 7,2 m) napojený na konec B
  const grades = buildRoadGrades(
    world,
    (road) => road < 2,
    (road) => road === 2,
    terrain,
  );
  const endA = profileAt(grades.heights, grades.start[0], grades.count[0], 100);
  const startB = profileAt(grades.heights, grades.start[1], grades.count[1], 0);
  assert.ok(Math.abs(endA - startB) < 1e-6, `${endA} proti ${startB}`);
  // napojení na most 0,2 m nad terénem (terén tam má 7 m) se srovná na výšku mostovky
  const endB = profileAt(grades.heights, grades.start[1], grades.count[1], 100);
  assert.ok(Math.abs(endB - 7.2) < 1e-6, `${endB}`);
  assert.equal(grades.start[2], -1);
});

test('ručně doladěný terén zůstane v profilu beze změny', () => {
  const world = {
    rCount: 1,
    rOff: Int32Array.from([0, 2]),
    rpx: Float32Array.from([0, 200]),
    rpz: Float32Array.from([0, 0]),
    rpy: new Float32Array(2),
  };
  // podjezd: v úseku 90–110 m je terén o 2 m níž
  const terrain = (x) => (x >= 90 && x <= 110 ? -2 : 0);
  const keep = (x) => x >= 90 && x <= 110;
  const grades = buildRoadGrades(
    world,
    () => true,
    () => false,
    terrain,
    2,
    keep,
  );
  assert.ok(Math.abs(profileAt(grades.heights, 0, grades.count[0], 100) + 2) < 1e-6);
  const smoothOnly = buildRoadGrades(
    world,
    () => true,
    () => false,
    terrain,
  );
  assert.ok(profileAt(smoothOnly.heights, 0, smoothOnly.count[0], 100) > -1.9, 'bez ochrany by se podjezd zploštil');
});

test('u konce mostu se profil nenapojuje a platí tam původní terén', () => {
  // silnice A končí u mostu (silnice 1) s mostovkou o 0,3 m výš než terén
  const world = {
    rCount: 2,
    rOff: Int32Array.from([0, 2, 4]),
    rpx: Float32Array.from([0, 100, 100, 140]),
    rpz: Float32Array.from([0, 0, 0, 0]),
    rpy: Float32Array.from([0, 0, 5.3, 5.3]),
  };
  const terrain = (x) => 0.05 * x;
  const nearEnd = (x, z) => Math.hypot(x - 100, z) < 15;
  const kept = buildRoadGrades(
    world,
    (road) => road === 0,
    (road) => road === 1,
    terrain,
    2,
    nearEnd,
  );
  // bez ochrany by se konec srovnal na mostovku
  const pinned = buildRoadGrades(
    world,
    (road) => road === 0,
    (road) => road === 1,
    terrain,
  );
  assert.ok(Math.abs(profileAt(pinned.heights, 0, pinned.count[0], 100) - 5.3) < 1e-6);
  // s ochranou zůstane terén (5,0 m) a výška profilu tam není k dispozici
  assert.ok(Math.abs(profileAt(kept.heights, 0, kept.count[0], 100) - 5) < 1e-6);
  assert.ok(Number.isNaN(gradeHeight(kept, 0, 95)));
  assert.ok(Math.abs(gradeHeight(kept, 0, 50) - 2.5) < 1e-6);
  assert.ok(Number.isNaN(gradeHeight(kept, 1, 10)));
});

test('u nenapojeného konce a chráněného místa přechází profil plynule do terénu', () => {
  // A (0–100) navazuje na B (100–200); B končí u silnice C bez profilu, A začíná slepě.
  // Kolem x = 20 je na A ručně upravený terén (2 = chránit i 10 m za ním).
  const world = {
    rCount: 3,
    rOff: Int32Array.from([0, 2, 4, 6]),
    rpx: Float32Array.from([0, 100, 100, 200, 200, 260]),
    rpz: Float32Array.from([0, 0, 0, 0, 0, 0]),
    rpy: new Float32Array(6),
  };
  const terrain = (x) => (Math.floor(x / 8) % 2 ? 0.2 : 0);
  const keep = (x) => (x > 14 && x < 20 ? 2 : 0);
  const grades = buildRoadGrades(
    world,
    (road) => road < 2,
    () => false,
    terrain,
    2,
    keep,
    (road) => road === 2,
  );
  assert.equal(gradeBlend(grades, 0, 100), 1); // křižovatka A–B: plně na profilu
  assert.equal(gradeBlend(grades, 1, 0), 1);
  assert.equal(gradeBlend(grades, 1, 100), 0); // napojení na C bez profilu: terén
  assert.ok(gradeBlend(grades, 1, 95) > 0 && gradeBlend(grades, 1, 95) < 1);
  assert.equal(gradeBlend(grades, 1, 50), 1);
  assert.ok(Number.isNaN(gradeHeight(grades, 0, 25))); // 10 m za chráněným místem stále terén
  assert.ok(gradeBlend(grades, 0, 35) > 0 && gradeBlend(grades, 0, 35) < 1);
  assert.equal(gradeBlend(grades, 0, 45), 1);
  assert.ok(gradeBlend(grades, 0, 0) < 0.5); // 4 m před chráněným místem přechod
  // povrch: na profilu jen s plnou vahou, v přechodu a v chráněném místě terén
  assert.equal(gradeSurface(grades, 1, 95, 3), 3);
  assert.equal(gradeSurface(grades, 0, 20, 3), 3);
  assert.equal(gradeSurface(grades, 1, 50, 3), gradeHeight(grades, 1, 50));
});

test('slepý konec zůstává na profilu', () => {
  const world = {
    rCount: 1,
    rOff: Int32Array.from([0, 2]),
    rpx: Float32Array.from([0, 100]),
    rpz: new Float32Array(2),
    rpy: new Float32Array(2),
  };
  const grades = buildRoadGrades(
    world,
    () => true,
    () => false,
    (x) => 0.05 * x,
    2,
    () => 0,
    () => false,
  );
  assert.equal(gradeBlend(grades, 0, 0), 1);
  assert.equal(gradeBlend(grades, 0, 100), 1);
});

test('pás silnice se u mostovky a na začátku zvedá plynule', () => {
  // silnice A (0–100) končí na mostě (silnice 1) ve stejné výšce, začátek A je slepý
  const world = {
    rCount: 2,
    rOff: Int32Array.from([0, 2, 4]),
    rpx: Float32Array.from([0, 100, 100, 140]),
    rpz: new Float32Array(4),
    rpy: Float32Array.from([0, 0, 5.1, 5.1]),
  };
  const grades = buildRoadGrades(
    world,
    (road) => road === 0,
    (road) => road === 1,
    (x) => 0.05 * x,
    2,
    () => 0,
    () => false,
  );
  assert.ok(Math.abs(profileAt(grades.heights, 0, grades.count[0], 100) - 5.1) < 1e-6);
  assert.equal(stripLift(grades, 0, 100), 0); // u mostovky bez schodu
  assert.equal(stripLift(grades, 0, 50), STRIP_LIFT);
  assert.ok(stripLift(grades, 0, 97) > 0 && stripLift(grades, 0, 97) < STRIP_LIFT);
  assert.equal(stripLift(grades, 0, 0), STRIP_LIFT); // slepý začátek: pás rovnou
});

test('křižovatka se pozná, pouhé pokračování silnice ne', () => {
  // A (0,0)–(100,0) pokračuje rovně silnicí B do (200,0); v (100,0) odbočuje C na sever
  const world = {
    rCount: 3,
    rOff: Int32Array.from([0, 2, 4, 6]),
    rpx: Float32Array.from([0, 100, 100, 200, 100, 100]),
    rpz: Float32Array.from([0, 0, 0, 0, 0, -80]),
    rpy: new Float32Array(6),
  };
  const flat = () => 1;
  const all = buildRoadGrades(
    world,
    () => true,
    () => false,
    flat,
    2,
    () => 0,
    () => false,
  );
  assert.deepEqual(
    all.junctions.map(({ roads }) => roads.sort()),
    [[0, 1, 2]],
  );
  const [junction] = all.junctions;
  assert.equal(junction.dirs.length, 3);
  const straight = buildRoadGrades(
    world,
    (road) => road < 2,
    () => false,
    flat,
    2,
    () => 0,
    () => false,
  );
  assert.equal(straight.junctions.length, 0);
});

test('příčný sklon kopíruje svah vedle silnice a má horní mez', () => {
  // silnice na východ, terén stoupá k jihu (+z) o 3 %, jinde o 10 %
  const world = {
    rCount: 2,
    rOff: Int32Array.from([0, 2, 4]),
    rpx: Float32Array.from([0, 200, 0, 200]),
    rpz: Float32Array.from([0, 0, 500, 500]),
    rpy: new Float32Array(4),
  };
  const terrain = (x, z) => (z < 250 ? 0.03 * z : 0.1 * z);
  const grades = buildRoadGrades(
    world,
    () => true,
    () => false,
    terrain,
    undefined,
    null,
    null,
    { cross: true },
  );
  // normála (−dz, dx) = +z: bod na jižní straně leží o 3 % výš
  assert.ok(Math.abs(gradeCross(grades, 0, 100) - 0.03) < 1e-3, `${gradeCross(grades, 0, 100)}`);
  assert.ok(Math.abs(gradeCross(grades, 1, 100) - CROSS_TERRAIN) < 1e-9);
  // bez volby zůstane silnice napříč rovná
  const flat = buildRoadGrades(
    world,
    () => true,
    () => false,
    terrain,
  );
  assert.equal(gradeCross(flat, 0, 100), 0);
});

test('klopení: vnitřní strana zatáčky leží níž, u konců klopení mizí', () => {
  // oblouk o poloměru 60 m stáčející se od +x k +z (střed na straně normály)
  const N = 40,
    px = [],
    pz = [];
  for (let i = 0; i <= N; i++) {
    const a = ((Math.PI / 2) * i) / N;
    px.push(60 * Math.sin(a));
    pz.push(60 - 60 * Math.cos(a));
  }
  const world = {
    rCount: 1,
    rOff: Int32Array.from([0, N + 1]),
    rpx: Float32Array.from(px),
    rpz: Float32Array.from(pz),
    rpy: new Float32Array(N + 1),
  };
  const flat = () => 5;
  const length = (60 * Math.PI) / 2;
  const banked = buildRoadGrades(
    world,
    () => true,
    () => false,
    flat,
    undefined,
    null,
    null,
    { cross: true, bank: () => true },
  );
  assert.ok(Math.abs(gradeCross(banked, 0, length / 2) + CROSS_BANK) < 1e-3, `${gradeCross(banked, 0, length / 2)}`);
  assert.ok(Math.abs(gradeCross(banked, 0, 0)) < 1e-6);
  assert.ok(bankFor(1 / 60) < 0 && bankFor(-1 / 60) > 0 && bankFor(0) === 0);
  assert.ok(Math.abs(bankFor(1 / 500)) < CROSS_BANK);
  const plain = buildRoadGrades(
    world,
    () => true,
    () => false,
    flat,
    undefined,
    null,
    null,
    { cross: true, bank: () => false },
  );
  assert.ok(Math.abs(gradeCross(plain, 0, length / 2)) < 1e-9);
  // mezi domy (tady v celé zatáčce) se neklopí
  const town = buildRoadGrades(
    world,
    () => true,
    () => false,
    flat,
    undefined,
    null,
    null,
    { cross: true, bank: () => true, built: () => true },
  );
  assert.ok(Math.abs(gradeCross(town, 0, length / 2)) < 1e-9);
  // dům jen u začátku zatáčky: uprostřed se klopí naplno
  const house = buildRoadGrades(
    world,
    () => true,
    () => false,
    flat,
    undefined,
    null,
    null,
    { cross: true, bank: () => true, built: (x, z) => x < 5 && z < 5 },
  );
  assert.ok(Math.abs(gradeCross(house, 0, length / 2) + CROSS_BANK) < 1e-3);
});

test('navazující silnice mají ve společném bodě stejný příčný sklon (i opačně kreslené)', () => {
  // A z (0,0) do (100,0); B pokračuje do (200,0), C kreslená opačně z (100,300)… do (0,300) a D z (200,300) do (100,300)
  const world = {
    rCount: 4,
    rOff: Int32Array.from([0, 2, 4, 6, 8]),
    rpx: Float32Array.from([0, 100, 100, 200, 100, 0, 200, 100]),
    rpz: Float32Array.from([0, 0, 0, 0, 300, 300, 300, 300]),
    rpy: new Float32Array(8),
  };
  const terrain = (x, z) => (x < 100 ? 0.03 * z : -0.02 * z);
  const grades = buildRoadGrades(
    world,
    () => true,
    () => false,
    terrain,
    undefined,
    null,
    null,
    { cross: true },
  );
  const end = (road) => grades.station[world.rOff[road + 1] - 1];
  // A končí, B začíná: obě mají normálu +z, sklon se shoduje
  assert.ok(Math.abs(gradeCross(grades, 0, end(0)) - gradeCross(grades, 1, 0)) < 1e-6);
  // C začíná v (100,300) směrem na západ (normála −z), D tam končí směrem na západ (normála −z)
  assert.ok(Math.abs(gradeCross(grades, 2, 0) - gradeCross(grades, 3, end(3))) < 1e-6);
  // daleko od napojení zůstane sklon podle svahu
  assert.ok(Math.abs(gradeCross(grades, 0, 10) - 0.03) < 2e-3);
  // E a F začínají ve stejném bodě opačnými směry: normály míří proti sobě, sklon má opačné znaménko
  const pair = {
    rCount: 2,
    rOff: Int32Array.from([0, 2, 4]),
    rpx: Float32Array.from([100, 0, 100, 200]),
    rpz: Float32Array.from([600, 600, 600, 600]),
    rpy: new Float32Array(4),
  };
  const opposite = buildRoadGrades(
    pair,
    () => true,
    () => false,
    terrain,
    undefined,
    null,
    null,
    { cross: true },
  );
  const e = gradeCross(opposite, 0, 0),
    f = gradeCross(opposite, 1, 0);
  assert.ok(Math.abs(e + f) < 1e-6 && Math.abs(e) > 0.01, `${e} ${f}`);
});
