import test from 'node:test';
import assert from 'node:assert/strict';
import { WalkingNetwork } from '../src/world/walking-network.js';
import { canJoin } from '../src/world/walking-map.js';

function finish(search) {
  let result;
  do {
    result = search.next();
  } while (!result.done);
  return result.value;
}

test('pěší síť překročí řeku po lávce a nespojí silnici pod ní', () => {
  const clear = (a, b) => Math.hypot(a.x - b.x, a.z - b.z, a.y - b.y) < 1;
  const n = new WalkingNetwork(clear);
  const west = n.vertex(-30, 0, 0),
    east = n.vertex(30, 0, 0);
  const left = n.vertex(-30, 45, 4),
    right = n.vertex(30, 45, 4);
  n.segment(west, left);
  n.segment(left, right);
  n.segment(right, east);
  const low = n.vertex(0, 45, -2),
    road = n.vertex(0, 75, -2);
  n.segment(low, road);
  const path = finish(n.route(west, east));
  assert.ok(path.includes(45));
  assert.deepEqual(path.slice(-2), [east.x, east.z]);
  assert.deepEqual(finish(n.route(east, west)).slice(-2), [west.x, west.z]);
  assert.equal(finish(n.route(west, road)), null);
});

test('cíl za neporušeným plotem se nepřipojí vzdušnou čarou', () => {
  const rail = {
    id: 'plot',
    x: 12,
    y: 0,
    z: 10,
    height: 1.2,
    corners: [
      [11.9, 0, 8],
      [12.1, 0, 8],
      [12.1, 0, 12],
      [11.9, 0, 12],
    ],
  };
  let state = 'intact';
  const world = {
    minX: 0,
    minZ: 0,
    cols: 1,
    rows: 1,
    bridgeEdges: new Map(),
    streetFixtures: new Map([[0, [rail]]]),
    breakables: { state: () => state },
    isWater: () => false,
    groundY: () => 0,
    collideCircle: () => false,
  };
  const network = new WalkingNetwork((a, b) => canJoin(world, a, b));
  const start = network.vertex(2, 10, 0);
  network.segment(start, network.vertex(10, 10, 0));
  const target = { x: 14, y: 0, z: 10 };
  assert.equal(finish(network.route(start, target)), null);
  state = 'broken';
  assert.deepEqual(finish(network.route(start, target)).slice(-2), [14, 10]);
});

test('pohlcená pěšina netvoří souběžnou trasu, odsazená zůstává průchozí (E110)', async () => {
  const { worldFixture } = await import('./helpers/world-fixture.js');
  const { WalkingMap } = await import('../src/world/walking-map.js');
  const { buildSidewalkSides, sidewalkMatches, SIDE_KIND } = await import('../src/world/sidewalk-sides.js');
  const { sidewalkWidth } = await import('../src/world/sidewalks.js');
  const world = await worldFixture({ fresh: true });
  // Dosavadní chodníky jako v husté zástavbě (2 m) u všech ulic, které je mají.
  const base = Float32Array.from({ length: world.rCount }, (_, i) =>
    sidewalkWidth(world.r.cls[i], world.r.flags[i], 1),
  );
  const sides = buildSidewalkSides(world, base);
  world.walkingWidths = sides.widths;
  world.sidewalkSides = sides.sides;
  // Úseky pěšin podél Veleslavínovy (389, chodník u obrubníku) a Habrmannovy (221, za trávou).
  const matches = sidewalkMatches(world, base);
  const pointsOf = (road) =>
    [0, 1]
      .flatMap((q) => (matches.get(road * 2 + q) ?? []).map((item) => item.point))
      .filter((k, i, a) => a.indexOf(k) === i);
  assert.ok([sides.kinds[389 * 2], sides.kinds[389 * 2 + 1]].includes(SIDE_KIND.attached));
  assert.ok([sides.kinds[221 * 2], sides.kinds[221 * 2 + 1]].includes(SIDE_KIND.separate));
  const attached = pointsOf(389).filter((k) => sides.absorbed.has(k));
  const separate = pointsOf(221).filter((k) => !sides.absorbed.has(k));
  assert.ok(attached.length && separate.length);
  // Hrana sítě na ose úseku pěšiny k: oba konce leží do 5 cm od úsečky.
  const onSegment = (p, k) => {
    const ax = world.rpx[k],
      az = world.rpz[k],
      dx = world.rpx[k + 1] - ax,
      dz = world.rpz[k + 1] - az;
    const t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(ax + dx * t - p.x, az + dz * t - p.z) < 0.05;
  };
  const edgesAlong = (network, k) => {
    let count = 0;
    for (const levels of network.vertices.values())
      for (const p of levels) for (const q of p.neighbours) if (onSegment(p, k) && onSegment(q, k)) count++;
    return count;
  };
  const build = (x, z) => {
    const map = new WalkingMap(world, { x, z }, { x, z });
    for (let step = map.build.next(); !step.done; step = map.build.next());
    return map.network;
  };
  const at = (k) => [(world.rpx[k] + world.rpx[k + 1]) / 2, (world.rpz[k] + world.rpz[k + 1]) / 2];
  world.absorbedPaths = sides.absorbed;
  const withMap = build(...at(attached[0]));
  world.absorbedPaths = new Set();
  const withoutMap = build(...at(attached[0]));
  assert.ok(edgesAlong(withoutMap, attached[0]) > 0, 'bez pohlcení vede po pěšině trasa');
  assert.equal(edgesAlong(withMap, attached[0]), 0, 'pohlcená pěšina trasu netvoří');
  world.absorbedPaths = sides.absorbed;
  assert.ok(edgesAlong(build(...at(separate[0])), separate[0]) > 0, 'odsazená pěšina zůstává průchozí');
});
