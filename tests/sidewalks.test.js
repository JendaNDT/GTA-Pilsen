import assert from 'node:assert/strict';
import test from 'node:test';
import { RC, RF } from '../src/config.js';
import {
  CURB_HEIGHT,
  CURB_ONLY,
  CURB_WIDTH,
  SIDEWALK_CLASSES,
  SIDEWALK_RAISED,
  SIDEWALK_SURF,
  sidewalkFacing,
  sidewalkHeight,
  sidewalkProfile,
  sidewalkQuads,
  sidewalkSections,
  sidewalkTramRange,
  sidewalkWidth,
  wallDistance,
} from '../src/world/sidewalks.js';
import { SURF } from '../src/world/world.js';

test('chodník mají městské ulice, ne rampy, mosty, obytné zóny ani volná krajina', () => {
  assert.equal(sidewalkWidth(RC.RESIDENTIAL, 0, 1), 2);
  assert.equal(sidewalkWidth(RC.SECONDARY, 0, 2), 2.5);
  assert.equal(sidewalkWidth(RC.RESIDENTIAL, 0, 0), 0);
  assert.equal(sidewalkWidth(RC.LIVING, 0, 2), 0);
  assert.equal(sidewalkWidth(RC.MOTORWAY, 0, 2), 0);
  assert.equal(sidewalkWidth(RC.PRIMARY_LINK, 0, 2), 0);
  assert.equal(sidewalkWidth(RC.TERTIARY, RF.BRIDGE, 2), 0);
  assert.equal(SIDEWALK_SURF, SURF);
  for (const [name, value] of Object.entries(SIDEWALK_CLASSES)) assert.equal(value, RC[name], name);
  assert.equal(SIDEWALK_RAISED, RF.BRIDGE | RF.TUNNEL | RF.SHARED_DECK);
});

test('obrubník je 10 cm nad asfaltem a chodník se svažuje k terénu jen v mezích', () => {
  const level = sidewalkProfile(10, 10.15, 2);
  assert.ok(Math.abs(level.curb - (10 + CURB_HEIGHT)) < 1e-9);
  assert.ok(Math.abs(level.outer - 10.15) < 1e-9);
  assert.equal(level.skirt, false);
  // terén u domu o metr výš: chodník stoupá nejvýš 8 %, dál pokračuje svah terénu
  const uphill = sidewalkProfile(10, 11, 2);
  assert.ok(uphill.outer < 10.3 && uphill.outer > level.curb);
  // terén o metr níž: chodník klesá nejvýš 6 % a pod okrajem je sokl
  const downhill = sidewalkProfile(10, 9, 2);
  assert.ok(downhill.outer > 9.9 && downhill.skirt);
  assert.ok(Math.abs(sidewalkHeight(level, 2, 0.1) - level.curb) < 1e-9);
  assert.ok(Math.abs(sidewalkHeight(level, 2, 2) - level.outer) < 1e-9);
});

test('chodník končí u stěny domu', () => {
  // stěna 1,4 m od obrubníku ve směru +x
  const walls = (x0, z0, x1, z1, visit) => visit(1.4, -5, 1.4, 5);
  assert.ok(Math.abs(wallDistance(0, 0, 1, 0, 2.5, walls) - 1.4) < 1e-9);
  assert.equal(wallDistance(0, 0, -1, 0, 2.5, walls), 2.5);
});

test('plochy chodníku: líc, obrubník a chodník mezi řezy, čela na koncích, mezera v ústí ulice', () => {
  const section = (x, valid) => ({
    valid,
    cx: x,
    cz: 0,
    ox: 0,
    oz: 1,
    width: 2,
    road: 5,
    terrain: 5.1,
    profile: sidewalkProfile(5, 5.1, 2),
  });
  const parts = [];
  sidewalkQuads(
    [section(0, true), section(4, true), section(8, false), section(12, true), section(16, true)],
    (a, b, c, d, part) => parts.push(part),
  );
  const count = (part) => parts.filter((p) => p === part).length;
  assert.equal(count('face'), 2);
  assert.equal(count('curb'), 2);
  assert.equal(count('walk'), 2);
  assert.equal(count('cap'), 8); // dva úseky, každý se dvěma konci, čelo má dvě plochy
  // osamocený řez a kus kratší než 3 m (zbytky v ostrůvku) se nekreslí
  const lone = [];
  sidewalkQuads(
    [section(0, true), section(4, false), section(8, true), section(10, true), section(14, false)],
    (a, b, c, d, part) => lone.push(part),
  );
  assert.deepEqual(lone, []);
  // líc obrubníku je svislý a sahá pod asfalt
  sidewalkQuads([section(0, true), section(4, true)], (a, b, c, d, part) => {
    if (part !== 'face') return;
    assert.equal(a[0], d[0]);
    assert.ok(a[1] < 5 && d[1] > 5.09);
  });
});

test('natočení ploch pro fyziku', () => {
  const s = { ox: 0, oz: 1 };
  assert.deepEqual(sidewalkFacing('walk', s), [[0, 1, 0]]);
  assert.deepEqual(sidewalkFacing('face', s), [[-0, 0, -1]]);
  assert.equal(sidewalkFacing('cap', s).length, 2);
});

test('řezy chodníku: obě strany, konec u domu a mezera v ústí jiné silnice', () => {
  // přímá ulice podél osy x, šířka 6 m; v x = 40 ústí ulice z jihu; dům 1,2 m od obrubníku na severu mezi x 60–80
  const world = {
    rCount: 2,
    rOff: Int32Array.from([0, 2, 4]),
    rpx: Float32Array.from([0, 100, 40, 40]),
    rpz: Float32Array.from([0, 0, 0, 50]),
    r: {
      w: Float32Array.from([6, 6]),
      cls: Uint8Array.from([RC.RESIDENTIAL, RC.RESIDENTIAL]),
      flags: new Uint8Array(2),
    },
    sidewalks: Float32Array.from([2, 0]),
    roadSurfaceY: () => 10.05,
    heightAt: () => 10.1,
    forWalls: (x0, z0, x1, z1, visit) => visit(60, -4.2, 80, -4.2),
    sidewalkExcluded: () => false,
    insideOtherCarriageway: (road, x, z, pad) => road === 0 && Math.abs(x - 40) <= 3 + pad && z > 0,
    insideSidewalkOf: () => false,
    isWater: () => false,
  };
  const [left, right] = sidewalkSections(world, 0, 0, 1);
  const low = { ...world, sidewalks: null };
  assert.equal(sidewalkSections(low, 0, 0, 1), null);
  assert.deepEqual(sidewalkSections(low, 0, 0, 1, world.sidewalks), [left, right]);
  assert.equal(left.length, right.length);
  assert.ok(left.length >= 13); // řezy nejvýš po 8 m
  const at = (list, x) => list.reduce((best, s) => (Math.abs(s.cx - x) < Math.abs(best.cx - x) ? s : best));
  // levá strana (z < 0) u domu: chodník jen do stěny
  assert.ok(Math.abs(at(left, 72).width - 1.2) < 1e-6);
  assert.equal(at(left, 20).width, 2);
  // pravá strana (z > 0) v ústí ulice nemá chodník, jinde ano
  assert.equal(at(right, 40).valid, false);
  assert.equal(at(right, 20).valid, true);
  assert.equal(at(left, 40).valid, true);
  assert.ok(Math.abs(at(right, 20).profile.curb - (10.05 + CURB_HEIGHT)) < 1e-9);
  assert.ok(at(right, 20).cz > 2.99);
  assert.ok(CURB_WIDTH < at(right, 20).width);
});

test('obrubník ustoupí za tramvajové lože a při kolmém křížení ponechá průchod', () => {
  const track = (ax, az, bx, bz, y = null) => ({
    rail: { pts: [ax, az, bx, bz], flags: 0, y },
    minX: Math.min(ax, bx),
    minZ: Math.min(az, bz),
    maxX: Math.max(ax, bx),
    maxZ: Math.max(az, bz),
  });
  const parallel = track(30, 4.4, -10, 4.4);
  const beside = sidewalkTramRange([parallel], 0, 3, 0, 1, 2.5);
  assert.ok(Math.abs(beside.start - 2.75) < 1e-9);
  assert.equal(beside.width, 2.5);
  const outside = sidewalkTramRange([parallel, track(-10, 8.2, 30, 8.2)], 0, 3, 0, 1, 2.5);
  assert.ok(Math.abs(outside.width - 1.1) < 1e-9);
  assert.deepEqual(sidewalkTramRange([parallel], 0, -3, 0, -1, 2.5), { start: 0, width: 2.5 });

  const crossing = track(0, 0, 0, 50);
  assert.equal(sidewalkTramRange([crossing], 0, 3, 0, 1, 2.5).width, 0);
  assert.deepEqual(sidewalkTramRange([crossing], 2, 3, 0, 1, 2.5), { start: 0, width: 2.5 });
  assert.deepEqual(sidewalkTramRange([track(-10, 4.4, 30, 4.4, [10, 10])], 0, 3, 0, 1, 2.5), { start: 0, width: 2.5 });

  const world = {
    rOff: [0, 2],
    rpx: [0, 20],
    rpz: [0, 0],
    r: { w: [6] },
    tramTracks: [parallel],
    sidewalks: [2.5],
    roadSurfaceY: () => 10.05,
    heightAt: () => 10,
    forWalls: (_x0, _z0, _x1, _z1, visit) => visit(0, 7.5, 20, 7.5),
    sidewalkExcluded: () => false,
    insideOtherCarriageway: () => false,
    insideSidewalkOf: () => false,
    isWater: () => false,
  };
  const [left, right] = sidewalkSections(world, 0, 0, 1);
  assert.ok(left.every((s) => s.valid && s.cz === -3 && s.width === 2.5));
  assert.ok(right.every((s) => s.valid && Math.abs(s.cz - 5.75) < 1e-9 && Math.abs(s.width - 1.75) < 1e-9));
});

test('staničení řezů navazuje přes hranice dlaždic a dlažba má souřadnice podél i napříč', async () => {
  const { WalkBuf } = await import('../src/world/solid-buffer.js');
  // Lomená ulice o třech bodech; dvě dlaždice kreslí každá svůj úsek.
  const world = {
    rCount: 1,
    rOff: Int32Array.from([0, 3]),
    rpx: Float32Array.from([0, 30, 60]),
    rpz: Float32Array.from([0, 0, 40]),
    r: { w: Float32Array.from([6]), cls: Uint8Array.from([RC.RESIDENTIAL]), flags: new Uint8Array(1) },
    sidewalks: Float32Array.from([2]),
    roadSurfaceY: () => 10.05,
    heightAt: () => 10.1,
    forWalls: () => {},
    sidewalkExcluded: () => false,
    insideOtherCarriageway: () => false,
    insideSidewalkOf: () => false,
    isWater: () => false,
  };
  const [first] = sidewalkSections(world, 0, 0, 1),
    [second] = sidewalkSections(world, 0, 1, 2);
  // Staničení roste bez skoků a na společném řezu (bod 30, 0) je v obou dlaždicích stejné.
  for (let i = 1; i < first.length; i++) assert.ok(first[i].along > first[i - 1].along);
  assert.ok(Math.abs(first.at(-1).along - 30) < 1e-6);
  assert.ok(Math.abs(second[0].along - 30) < 1e-6);
  assert.ok(Math.abs(second.at(-1).along - 80) < 1e-6);
  const buf = new WalkBuf();
  sidewalkQuads(first, (a, b, c, d, part, section, next) => {
    const after = next ?? section;
    buf.walkQuad([a, b, c, d], [section, after, after, section], [1, 1, 1], 1, part === 'walk' ? 0 : -1, 2);
  });
  const meters = buf.geometry().getAttribute('walkMeters');
  let minAcross = Infinity,
    maxAcross = -Infinity;
  for (let i = 0; i < meters.count; i++) {
    minAcross = Math.min(minAcross, meters.getY(i));
    maxAcross = Math.max(maxAcross, meters.getY(i));
  }
  // Napříč od líce obrubníku (0) po vnější okraj chodníku (2 m).
  assert.ok(Math.abs(minAcross) < 1e-6);
  assert.ok(Math.abs(maxAcross - 2) < 1e-6);
  const info = buf.geometry().getAttribute('walkInfo');
  assert.equal(info.count, meters.count);
  // Směr řad je jednotkový a na rovném úseku vede podél osy x.
  assert.ok(Math.abs(Math.abs(info.getZ(0)) - 1) < 1e-6);
});

test('velikosti vrstev dlažby odpovídají seznamu podkladů', async () => {
  const { readFile } = await import('node:fs/promises');
  const { PAVING_LAYER, PAVING_SIZE, pavingEnabled } = await import('../src/world/paving-layers.js');
  const sources = JSON.parse(await readFile(new URL('../tools/paving-textures.json', import.meta.url), 'utf8'));
  assert.deepEqual(
    Object.values(sources).map((entry) => entry.rozmer_mm / 1000),
    [...PAVING_SIZE],
  );
  assert.equal(Object.keys(PAVING_LAYER).length, PAVING_SIZE.length);
  assert.equal(pavingEnabled({ roadDetail: true }), true);
  assert.equal(pavingEnabled({ roadDetail: false }), false);
  assert.equal(pavingEnabled({ roadDetail: true }, '0'), false);
  assert.equal(pavingEnabled({ roadDetail: true }, null, true), false);
});

/** Přímá ulice podél osy x (šířka 6 m) se stranami podle mapy (E110): sides = [vlevo, vpravo]. */
function sideWorld(sides) {
  return {
    rCount: 1,
    rOff: Int32Array.from([0, 2]),
    rpx: Float32Array.from([0, 100]),
    rpz: Float32Array.from([0, 0]),
    r: { w: Float32Array.from([6]), cls: Uint8Array.from([RC.RESIDENTIAL]), flags: new Uint8Array(1) },
    sidewalks: Float32Array.from([Math.max(...sides, CURB_WIDTH)]),
    sidewalkSides: Float32Array.from(sides),
    rPieces: [[0, 0, 1]],
    roadSurfaceY: () => 10.05,
    heightAt: () => 10, // terén za obrubníkem ve výšce vozovky
    forWalls: () => {},
    sidewalkExcluded: () => false,
    insideOtherCarriageway: () => false,
    insideSidewalkOf: () => false,
    isWater: () => false,
  };
}

test('strany chodníku podle mapy: vlastní šířka, jen obrubník a strana bez chodníku (E110)', () => {
  const [left, right] = sidewalkSections(sideWorld([3, CURB_ONLY]), 0, 0, 1);
  // Levá strana podle OSM leží při jízdě na východ na severu (z < 0).
  assert.ok(left.every((s) => s.valid && s.cz < 0 && Math.abs(s.width - 3) < 1e-6 && !s.curbOnly));
  assert.ok(right.every((s) => s.valid && s.cz > 0 && s.curbOnly && Math.abs(s.width - CURB_WIDTH) < 1e-6));
  const parts = (sections) => {
    const out = [];
    sidewalkQuads(sections, (a, b, c, d, part) => out.push(part));
    return out;
  };
  const curb = parts(right);
  // Jen obrubník: líc, horní plocha, sokl k terénu za ním a čela obrubníku, bez chodníku.
  assert.ok(!curb.includes('walk'));
  assert.ok(curb.includes('face') && curb.includes('curb') && curb.includes('skirt'));
  assert.equal(curb.filter((p) => p === 'cap').length, 2, 'na každém konci jedno čelo obrubníku');
  assert.ok(parts(left).includes('walk'));
  sidewalkQuads(right, (a, b, c, d) => {
    for (const p of [a, b, c, d]) assert.ok(p[2] <= 3 + CURB_WIDTH + 1e-6, 'nic nesahá za obrubník');
  });
  const [none, other] = sidewalkSections(sideWorld([0, 2]), 0, 0, 1);
  assert.deepEqual(none, [], 'strana bez chodníku nemá řezy');
  assert.ok(other.length > 0 && other.every((s) => Math.abs(s.width - 2) < 1e-6));
});
