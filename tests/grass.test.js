import test from 'node:test';
import assert from 'node:assert/strict';
import { grassPatch, grassGreenness } from '../src/world/grass.js';
import { LC } from '../src/config.js';

test('trsy se při návratu nemění a vynechají okraj louky, cestu, vodu i dům', () => {
  const w = {
    l: { cls: [LC.MEADOW] },
    chunkIndex: () => 0,
    landContains: (i, x, z) => x < 15,
    buildingAt: (x, z) => (z > 13 ? 1 : -1),
    isWater: (x, z) => x < 3,
    heightAt: () => 5,
    onCarriageway: (x, z, y, pad, maxClass) => {
      assert.equal(maxClass, 99);
      return z < 3;
    },
  };
  const manager = { world: w, landIndex: { polys: [[0]] } };
  const sample = () => grassPatch(manager, 0, 0, () => null);
  const rows = sample();
  assert.deepEqual(rows, sample());
  assert.ok(rows.length > 40);
  for (let k = 0; k < rows.length; k += 4) {
    assert.ok(rows[k] >= 3 && rows[k] < 15 && rows[k + 2] >= 3 && rows[k + 2] <= 13);
    assert.equal(rows[k + 1], 5);
  }
  assert.ok(grassGreenness(48, 130, 45) > grassGreenness(142, 110, 87));
});

test('trs nestojí do 0,3 m od okraje pěšiny a šířka z mapy má přednost (E109)', async () => {
  const { worldFixture } = await import('./helpers/world-fixture.js');
  const { pathWidths, TRODDEN_EDGE } = await import('../src/world/path-field.js');
  const world = await worldFixture();
  const widths = pathWidths(world);
  assert.equal(TRODDEN_EDGE, 0.3);
  // Pěšina 13277 má ve hře šířku 1 m, podle mapy 0,3 m.
  const road = 13277,
    p = world.rOff[road];
  assert.equal(widths[road], Math.fround(world.roadTaggedWidth(road)));
  const ax = world.rpx[p],
    az = world.rpz[p],
    dx = world.rpx[p + 1] - ax,
    dz = world.rpz[p + 1] - az,
    length = Math.hypot(dx, dz);
  const at = (offset) => {
    const x = ax + dx / 2 + (-dz / length) * offset,
      z = az + dz / 2 + (dx / length) * offset;
    return world.onCarriageway(x, z, world.heightAt(x, z), TRODDEN_EDGE, 99, undefined, widths);
  };
  assert.ok(at(0.4), '0,25 m od okraje podle mapy trs nestojí');
  assert.ok(!at(0.6), '0,45 m od okraje už ano');
  const x = ax + dx / 2 + (-dz / length) * 0.6,
    z = az + dz / 2 + (dx / length) * 0.6;
  assert.ok(world.onCarriageway(x, z, world.heightAt(x, z), TRODDEN_EDGE, 99), 'bez E109 platí šířka hry');
});

test('trsy předají šířky pěšin z mapy a odstup sešlapaného okraje', () => {
  const widths = Object.assign(new Float32Array(1), { maxHalf: 1 });
  const calls = [];
  const w = {
    l: { cls: [LC.MEADOW] },
    chunkIndex: () => 0,
    landContains: () => true,
    buildingAt: () => -1,
    isWater: () => false,
    heightAt: () => 5,
    onCarriageway: (...args) => calls.push(args) && false,
  };
  grassPatch({ world: w, landIndex: { polys: [[0]] }, pathWidths: widths }, 0, 0, () => null);
  assert.ok(calls.length > 0);
  for (const args of calls) {
    assert.equal(args[3], 0.3);
    assert.equal(args[6], widths);
  }
});

test('trsy v obytné ploše jen na zeleni z ortofota, s hustotou 0,35 (E112)', async () => {
  const { URBAN_DENSITY } = await import('../src/world/grass.js');
  assert.equal(URBAN_DENSITY, 0.35);
  const w = {
    l: { cls: [LC.RESIDENTIAL] },
    chunkIndex: () => 0,
    landContains: () => true,
    buildingAt: () => -1,
    isWater: () => false,
    heightAt: () => 5,
    onCarriageway: () => false,
  };
  const cells = (greenery) => {
    const out = [];
    for (let c = 0; c < 6; c++)
      out.push(
        ...grassPatch(
          {
            world: w,
            landIndex: { polys: [[0]] },
            greenery,
            orthophotoEnabled: true,
            // Zeleň jen v západní polovině každé buňky (x mod 16 < 8).
            groundCover: (x) => (((x % 16) + 16) % 16 < 8 ? 255 : 0),
          },
          c,
          0,
          () => null,
        ),
      );
    return out;
  };
  const rows = cells(true);
  assert.ok(rows.length > 0, 'na zeleni trsy rostou');
  for (let k = 0; k < rows.length; k += 4) assert.ok(((rows[k] % 16) + 16) % 16 < 8, `trs ${rows[k]} stojí na zeleni`);
  // Hustota: 49 míst v buňce, polovina na zeleni, z nich asi 35 %.
  const share = rows.length / 4 / (6 * 49 * 0.5);
  assert.ok(share > 0.2 && share < 0.5, `podíl ${share}`);
  assert.equal(cells(false).length, 0, 'bez zeleně (?zelen=0) v zástavbě tráva neroste jako dřív');
});

// E111: rychlá cesta a blízký prstenec nad testovacím světem.
async function fixtureManager() {
  const { worldFixture } = await import('./helpers/world-fixture.js');
  const { buildLandIndex } = await import('../src/world/ground-texture.js');
  const { pathWidths } = await import('../src/world/path-field.js');
  const world = await worldFixture();
  return { world, landIndex: buildLandIndex(world, { at: () => false }), pathWidths: pathWidths(world) };
}

test('rychlá cesta dává na 50 buňkách stejné trsy jako plná kontrola (E111)', async () => {
  const { GRASS_RINGS, cellObstacles, OPEN_BLOCK } = await import('../src/world/grass.js');
  const manager = await fixtureManager();
  // Smetanovy sady, louka u Klabavy, trávník na Lochotíně, okraj lesa u Klabavy, Borský park.
  const places = [
    [-264, 254],
    [12096, -1004],
    [-934, -2305],
    [12221, -1107],
    [-1090, 1160],
  ];
  let open = 0,
    checked = 0,
    clumps = 0;
  for (let n = 0; n < 50; n++) {
    const [x, z] = places[n % places.length];
    const cx = Math.floor(x / 16) + ((n * 7) % 5) - 2,
      cz = Math.floor(z / 16) + ((n * 3) % 5) - 2;
    const obstacles = cellObstacles(manager, cx * 16, cz * 16);
    for (let b = 0; b < 16; b += OPEN_BLOCK)
      for (let a = 0; a < 16; a += OPEN_BLOCK) {
        const area = obstacles.area(cx * 16 + a, cz * 16 + b, cx * 16 + a + OPEN_BLOCK, cz * 16 + b + OPEN_BLOCK);
        if (area === undefined) checked++;
        else open++;
      }
    for (const ring of [GRASS_RINGS.far, GRASS_RINGS.near]) {
      const fast = grassPatch(manager, cx, cz, () => null, { ring });
      assert.deepEqual(
        fast,
        grassPatch(manager, cx, cz, () => null, { ring, fast: false }),
        `buňka ${cx}, ${cz}`,
      );
      clumps += fast.length / 4;
    }
  }
  assert.ok(open > 100 && checked > 100, `rychlých čtverců ${open}, kontrolovaných ${checked}`);
  assert.ok(clumps > 5000, `trsů ${clumps}`);
});

test('rychlá cesta nepustí silnici, budovu ani okraj plochy do 1 m (E111)', async () => {
  const { cellObstacles, openCellArea } = await import('../src/world/grass.js');
  const manager = await fixtureManager();
  const w = manager.world;
  // Louka u Klabavy je otevřená celá.
  assert.equal(w.l.cls[openCellArea(manager, 12096, -1008)], LC.MEADOW);
  // Buňka s budovou, buňka přes silnici.
  const building = 0,
    bx = w.bMinX[building],
    bz = w.bMinZ[building];
  assert.equal(openCellArea(manager, bx - 8, bz - 8), undefined);
  const p = w.rOff[13277];
  assert.equal(openCellArea(manager, w.rpx[p] - 8, w.rpz[p] - 8), undefined);
  // Čtverec, jehož hranice je 0,9 m od budovy, rychlý není.
  const obstacles = cellObstacles(manager, bx - 24, bz - 8, 24);
  assert.equal(obstacles.area(bx - 5, bz, bx - 0.9, bz + 4), undefined);
});

test('blízký prstenec má hustotu podle plochy v mezích ±10 % (E111)', async () => {
  const { GRASS_RINGS } = await import('../src/world/grass.js');
  const near = GRASS_RINGS.near;
  assert.equal(near.side, 24);
  for (const [cls, expected] of [
    [LC.MEADOW, 1],
    [LC.GRASS, 0.8],
    [LC.PARK, 0.6],
  ]) {
    const w = {
      l: { cls: [cls] },
      chunkIndex: () => 0,
      landContains: () => true,
      buildingAt: () => -1,
      isWater: () => false,
      heightAt: () => 5,
      onCarriageway: () => false,
    };
    let count = 0;
    for (let c = 0; c < 4; c++)
      count += grassPatch({ world: w, landIndex: { polys: [[0]] } }, c, 3, () => null, { ring: near }).length / 4;
    const share = count / (4 * 24 * 24);
    assert.ok(Math.abs(share - expected) <= expected * 0.1, `${cls}: ${share}`);
    // Nejvýš asi 2,25 trsu na m² (louka).
    assert.ok(count / (4 * 256) <= 2.25 * 1.1);
  }
});
