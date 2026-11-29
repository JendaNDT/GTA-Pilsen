import { expect, test } from '@playwright/test';
import { gameUrl } from './game-url.js';

test('E21 – auto ulomí lampu, po návratu chybí i světlo a ve čtyři se opraví @webgpu', async ({ page }) => {
  await page.goto(gameUrl('/?debug&quality=low&adapt=0&date=2026-11-09&hour=23'));
  await page.waitForFunction(() => window.__ready);
  await page.getByRole('button', { name: 'Hrát', exact: true }).click();
  await page.evaluate(() => __freeze(true));
  const result = await page.evaluate(() => {
    const g = __game,
      w = g.world,
      manager = g.lampBodies,
      car = g.player.lastCar;
    const load = (x, z) => {
      for (let i = 0; i < 28; i++) g.colliders.update(x, z);
      for (let i = 0; i < 8; i++) g.chunks.update(x, z, 620, 100);
      while (manager.pending.size) manager.step(g.clock.now);
    };
    // Zkušební podlaha a jediný vlastní sloup jsou nad herním terénem.
    const x = car.x + 1800,
      z = car.z,
      y = w.heightAt(x, z) + 100;
    const tileId = w.chunkIndex(x, z);
    const lamp = {
      id: 'lamp/' + tileId + '/zkusebna',
      x,
      y,
      z,
      height: 6.2,
      head: 0.5,
      lightX: x + 3,
      lightZ: z,
      radius: 10,
    };
    w.lampsInTile = (ci) => (ci === tileId ? [{ ...lamp }] : []);
    const { Jolt, bodies } = g.physics;
    const half = new Jolt.Vec3(8, 0.25, 12),
      position = new Jolt.RVec3(x, y - 0.25, z);
    const rotation = new Jolt.Quat(0, 0, 0, 1);
    const settings = new Jolt.BodyCreationSettings(
      new Jolt.BoxShape(half),
      position,
      rotation,
      Jolt.EMotionType_Static,
      0,
    );
    const floor = bodies.CreateBody(settings);
    bodies.AddBody(floor.GetID(), Jolt.EActivation_DontActivate);
    for (const value of [settings, rotation, position, half]) Jolt.destroy(value);
    load(x, z);
    const drawState = () => {
      const tile = g.chunks.chunks.get(Number(lamp.id.split('/')[1]));
      const index = tile.lamps.visuals.findIndex((v) => v.id === lamp.id);
      const pool = tile.lamps.pools.geometry.index.array.subarray(index * 54, (index + 1) * 54);
      const visible = tile.lamps.poles.children.some((mesh) => {
        const matrices = mesh.instanceMatrix.array;
        for (let i = 0; i < mesh.count * 16; i += 16) {
          if (
            matrices[i] > 0 &&
            Math.abs(matrices[i + 12] - lamp.x) < 0.001 &&
            Math.abs(matrices[i + 14] - lamp.z) < 0.001
          )
            return true;
        }
        return false;
      });
      return {
        light: new Set(pool).size > 1,
        visible,
        pole: manager.bodies.has(lamp.id),
        state: w.breakables.state(lamp.id),
      };
    };
    const before = drawState();
    const wantedBefore = g.wanted;
    g._enterCar(car);
    car.place(x, z - 6, 0);
    car.y = y;
    car.gPitch = car.gRoll = 0;
    for (const other of [...g.vehicles.cars]) if (other !== car) g.vehicles.remove(other);
    g.vehicles.spawnTimer = g.peds.timer = Infinity;
    car.speed = 30 / 3.6;
    car.vx = 0;
    car.vz = car.speed;
    for (let i = 0; i < 120; i++) g.update(1 / 60);
    const broken = drawState(),
      pieces = manager.debris.get(lamp.id)?.length ?? 0;
    load(lamp.x + 2200, lamp.z);
    const unloaded = !manager.nearby.has(lamp.id) && !w.breakables.visuals.has(lamp.id);
    load(lamp.x, lamp.z);
    const returned = drawState();
    g.setClock('2026-11-10', 3.99);
    const early = drawState();
    g.setClock('2026-11-10', 4);
    manager.step(g.clock.now);
    bodies.RemoveBody(floor.GetID());
    bodies.DestroyBody(floor.GetID());
    return {
      before,
      broken,
      pieces,
      unloaded,
      returned,
      early,
      wanted: g.wanted > wantedBefore,
      repaired: drawState(),
    };
  });
  const intact = { light: true, visible: true, pole: true, state: 'intact' };
  const broken = { light: false, visible: false, pole: false, state: 'broken' };
  expect(result).toEqual({
    before: intact,
    broken,
    pieces: 2,
    unloaded: true,
    returned: broken,
    wanted: true,
    early: broken,
    repaired: intact,
  });
});

test('E21 – při poškození a opravě značky a semaforu se společně skryjí a vrátí všechny díly @webgpu', async ({
  page,
}) => {
  await page.goto(gameUrl('/?debug&quality=low&adapt=0&date=2026-11-09&hour=22'));
  await page.waitForFunction(() => window.__ready);
  await page.getByRole('button', { name: 'Hrát', exact: true }).click();
  const result = await page.evaluate(() => {
    __freeze(true);
    const { chunks, world, focus, clock } = __game,
      registry = world.breakables;
    for (let i = 0; i < 18; i++) chunks.update(focus.x, focus.z, 620, 100);
    const check = (type, select) => {
      const fixture = [...world.traffic.chunks.entries()].find(
        ([ci, entries]) => chunks.chunks.get(ci)?.traffic && select(entries),
      );
      if (!fixture) throw new Error('V okolí chybí vybavení typu ' + type);
      const [ci, entries] = fixture,
        id = select(entries).breakableId;
      const meshes = chunks.chunks.get(ci).traffic.group.children;
      const snapshot = () => meshes.map((mesh) => Array.from(mesh.instanceMatrix.array));
      const before = snapshot();
      registry.damage(id, 'broken', clock.now);
      const damaged = snapshot();
      let hidden = 0,
        moved = 0;
      for (const [i, shown] of before.entries()) {
        for (let offset = 0; offset < shown.length; offset += 16) {
          const a = shown.slice(offset, offset + 16),
            b = damaged[i].slice(offset, offset + 16);
          if (a.every((n, j) => n === b[j])) continue;
          if (b.slice(0, 12).every((n) => n === 0)) hidden++;
          if (b.slice(12).some((n, j) => n !== a[12 + j])) moved++;
        }
      }
      registry.repairDue(clock.now + 30 * 3600);
      const restored = snapshot().every((matrices, i) => matrices.every((n, j) => n === before[i][j]));
      return { hidden, moved, restored };
    };
    return {
      sign: check('značka', (entries) => entries.signs[0]),
      signal: check('semafor', (entries) => entries.heads.find((head) => head.kind === 'signal')),
    };
  });
  expect(result).toEqual({
    sign: { hidden: 2, moved: 0, restored: true },
    signal: { hidden: 5, moved: 0, restored: true },
  });
});

test('E21 – náraz ohne značku, vyřadí řízení semaforů a v noci se vybavení vrátí @webgpu', async ({ page }) => {
  await page.goto(gameUrl('/?debug&quality=low&adapt=0&date=2026-11-09&hour=22'));
  await page.waitForFunction(() => window.__ready);
  await page.getByRole('button', { name: 'Hrát', exact: true }).click();
  const result = await page.evaluate(() => {
    __freeze(true);
    const g = __game,
      { world, trafficFurniture: furniture, physics } = g;
    const { Jolt, bodies } = physics;
    const group = { fixtures: ['signal/zkusebna/0'], crossings: [], greenTime: 20, timeOffset: 0, clearance: 2 };
    const signs = [{ x: -6, z: 0, tx: 0, tz: 1, kind: 'stop', breakableId: 'sign/zkusebna/0' }];
    const heads = [{ x: 6, z: 0, tx: 0, tz: 1, kind: 'signal', group, breakableId: group.fixtures[0] }];
    // Samostatný vstup správce vybavení. Poloha ani skupina nepocházejí z mapy.
    const tile = -1;
    furniture.world = { groundY: () => 900, traffic: { chunks: new Map([[tile, { signs, heads }]]) } };
    furniture.load(tile);
    while (furniture.pending.size) furniture.step(g.clock.now);
    const sign = furniture.nearby.get(signs[0].breakableId),
      signal = furniture.nearby.get(heads[0].breakableId);
    const advance = (ticks) => {
      for (let i = 0; i < ticks; i++) physics.step(1 / 60);
    };
    const collide = (fixture, speed) => {
      const position = new Jolt.RVec3(fixture.x, fixture.y + 1, fixture.z - 0.52);
      const rotation = new Jolt.Quat(0, 0, 0, 1);
      const half = new Jolt.Vec3(0.18, 0.21, 0.22);
      const velocity = new Jolt.Vec3(0, 0, speed);
      const setup = new Jolt.BodyCreationSettings(
        new Jolt.BoxShape(half),
        position,
        rotation,
        Jolt.EMotionType_Dynamic,
        1,
      );
      setup.mOverrideMassProperties = Jolt.EOverrideMassProperties_CalculateInertia;
      setup.mMassPropertiesOverride.mMass = 1000;
      const body = bodies.CreateBody(setup),
        id = body.GetID();
      bodies.AddBody(id, Jolt.EActivation_Activate);
      bodies.SetLinearVelocity(id, velocity);
      try {
        for (let i = 0; i < 18; i++) {
          advance(1);
          if (world.breakables.state(fixture.id) !== 'intact') break;
        }
      } finally {
        bodies.RemoveBody(id);
        bodies.DestroyBody(id);
        for (const value of [position, rotation, half, velocity, setup]) Jolt.destroy(value);
      }
    };
    const before = world.traffic.light(signal.entry);
    collide(sign, 5.7);
    advance(360);
    const signTilt = world.breakables.damaged.get(sign.id)?.pose?.qx ?? 0;
    const settled = furniture.records.get(sign.id).body.IsStatic();
    collide(signal, 21);
    const blackout = world.traffic.light(signal.entry);
    const parts = furniture.records.get(signal.id).pieces?.length ?? 0;
    g.setClock('2026-11-10', 4);
    furniture.step(g.clock.now);
    return {
      ready: before !== 'off',
      signTilt,
      settled,
      blackout,
      parts,
      restored: world.traffic.light(signal.entry) !== 'off',
      standing: [sign, signal].every((f) => furniture.records.get(f.id).state === 'intact'),
    };
  });
  expect(result).toMatchObject({
    ready: true,
    settled: true,
    blackout: 'off',
    parts: 2,
    restored: true,
    standing: true,
  });
  expect(result.signTilt).toBeGreaterThan(0.1);
});

test('E21 – semafor pro chodce u Americké stojí mimo pruh a jeho výpadek zhasne křižovatku', async ({ page }) => {
  await page.goto(gameUrl('/?debug&quality=low&adapt=0'));
  await page.waitForFunction(() => window.__ready);
  const result = await page.evaluate(() => {
    const g = __game,
      { world, colliders, trafficFurniture } = g;
    __freeze(true);
    for (let i = 0; i < 25; i++) colliders.update(-358.16, 364.15);
    while (trafficFurniture.pending.size) trafficFurniture.step(g.clock.now);
    const fixture = trafficFurniture.nearby.get('signal/5797/20');
    const { x, y, z, entry } = fixture;
    g.chunks.update(x, z, 620, 100);
    const control = world.traffic.controls.find((c) => c.kind === 'signal' && c.group === entry.group);
    world.breakables.damage(fixture.id, 'broken', g.clock.now);
    return {
      light: world.traffic.light(control),
      oldInRoad: world.onCarriageway(entry.x, entry.z, world.groundY(entry.x, entry.z)),
      obstructsRoad: world.onCarriageway(x, z, y, 0.25),
      distance: Math.hypot(x - entry.x, z - entry.z),
      physical: trafficFurniture.records.get(fixture.id).body.IsStatic(),
    };
  });
  expect(result).toMatchObject({ oldInRoad: true, obstructsRoad: false, physical: true, light: 'off' });
  expect(result.distance).toBeGreaterThan(0);
  expect(result.distance).toBeLessThan(5);
});

test('E21 – po průrazu kovového zábradlí zůstane mezera až do ranní opravy @webgpu', async ({ page }) => {
  await page.goto(gameUrl('/?debug&quality=low&adapt=0&date=2026-11-09&hour=12'));
  await page.waitForFunction(() => window.__ready);
  await page.getByRole('button', { name: 'Hrát', exact: true }).click();
  const result = await page.evaluate(() => {
    __freeze(true);
    const g = __game,
      w = g.world,
      car = g.player.lastCar;
    const load = (x, z) => {
      for (let i = 0; i < 30; i++) g.colliders.update(x, z);
      for (let i = 0; i < 12; i++) g.chunks.update(x, z, 620, 100);
    };
    // Samostatná zkušební mostovka nad mapou má stejný povrch a správce
    // zábradlí jako hra. Žádná silnice, provoz ani sousední most do ní nezasahují.
    const x = car.x + 1200,
      z = car.z,
      y = w.heightAt(x, z) + 80;
    const tile = w.chunkIndex(x, z);
    const edge = {
      id: 'railing/' + tile + '/0',
      tile,
      style: 'open',
      height: 1,
      x,
      y: y + 0.5,
      z: z + 0.045,
      corners: [
        [x - 1.25, y, z],
        [x + 1.25, y, z],
        [x + 1.25, y, z + 0.09],
        [x - 1.25, y, z + 0.09],
      ],
    };
    w.bridgeEdges.set(tile, [edge]);
    const { Jolt, bodies } = g.physics;
    const half = new Jolt.Vec3(8, 0.25, 6),
      pos = new Jolt.RVec3(x, y - 0.25, z - 5.8);
    const rot = new Jolt.Quat(0, 0, 0, 1);
    const settings = new Jolt.BodyCreationSettings(new Jolt.BoxShape(half), pos, rot, Jolt.EMotionType_Static, 0);
    const deck = bodies.CreateBody(settings);
    bodies.AddBody(deck.GetID(), Jolt.EActivation_DontActivate);
    for (const v of [settings, rot, pos, half]) Jolt.destroy(v);
    load(x, z);
    g._enterCar(car);
    car.place(x, z - 4, 0);
    car.y = y;
    car.gPitch = car.gRoll = 0;
    car.speed = car.vz = 18;
    let passed = false;
    for (let i = 0; i < 70; i++) {
      g.update(1 / 60);
      if (car.z > z + 1) passed = true;
    }
    const broken = w.breakables.state(edge.id);
    const piece = g.colliders.roadFurniture.loose.has(edge.id);
    load(edge.x + 2000, edge.z);
    g.colliders.roadFurniture.step(g.clock.now);
    load(edge.x, edge.z);
    const returned = w.breakables.state(edge.id);
    g.setClock('2026-11-10', 4);
    g.colliders.roadFurniture.step(g.clock.now);
    bodies.RemoveBody(deck.GetID());
    bodies.DestroyBody(deck.GetID());
    return {
      passed,
      piece,
      broken,
      returned,
      repaired: w.breakables.state(edge.id),
      visible: w.breakables.visuals.has(edge.id),
    };
  });
  expect(result).toEqual({
    passed: true,
    piece: true,
    broken: 'broken',
    returned: 'broken',
    repaired: 'intact',
    visible: true,
  });
});

test('E21 – garáž po nárazu uloží poškozený díl, načte jej a opraví @webgpu', async ({ page }) => {
  await page.goto(gameUrl('/?debug&quality=low&adapt=0'));
  await page.waitForFunction(() => window.__ready);
  const damaged = await page.evaluate(() => {
    __freeze(true);
    const g = __game;
    g.paused = false;
    g.vehicles.spawnTimer = g.peds.timer = Infinity;
    g.money = 5000;
    g.garage.navigate();
    const { x, z } = g.jobs.waypoint;
    g.player.place(x + 8, z);
    for (const c of [...g.vehicles.cars]) g.vehicles.remove(c);
    g.garage.perform('buy');
    g.garage.perform('retrieve');
    const car = g.garage.active;
    g._enterCar(car);
    const y = car.y + 30;
    car.place(x, z, 0);
    car.y = y;
    car.gPitch = car.gRoll = 0;
    car.vz = car.speed = 32;
    const { Jolt, bodies } = g.physics;
    const half = new Jolt.Vec3(4, 2, 0.25),
      pos = new Jolt.RVec3(x, y + 1, z + 4);
    const q = new Jolt.Quat(0, 0, 0, 1);
    const settings = new Jolt.BodyCreationSettings(new Jolt.BoxShape(half), pos, q, Jolt.EMotionType_Static, 0);
    const wall = bodies.CreateBody(settings);
    bodies.AddBody(wall.GetID(), Jolt.EActivation_DontActivate);
    for (const v of [settings, half, pos, q]) Jolt.destroy(v);
    for (let i = 0; i < 22; i++) g.update(1 / 60);
    const levels = g.garage.snapshot().damage,
      pieces = g.fragments.active.size;
    bodies.RemoveBody(wall.GetID());
    bodies.DestroyBody(wall.GetID());
    car.place(x + 6, z, 0);
    g.update(1 / 60);
    g._exitCar();
    g.player.place(x + 8, z);
    g.garage.perform('store');
    return { levels, pieces, health: g.garage.owned.health, stored: !g.garage.active };
  });
  expect(damaged.stored).toBe(true);
  expect(Object.values(damaged.levels)).toContain(1);
  expect(damaged.pieces).toBeGreaterThan(0);
  expect(damaged.health).toBeLessThan(100);
  await page.reload();
  await page.waitForFunction(() => window.__ready);
  const repair = await page.evaluate(() => {
    __freeze(true);
    const g = __game;
    g.garage.navigate();
    const { x, z } = g.jobs.waypoint;
    g.player.place(x + 8, z);
    for (const c of [...g.vehicles.cars]) g.vehicles.remove(c);
    g.garage.perform('retrieve');
    const restored = g.garage.active;
    const levels = { ...restored.damage };
    const hidden = Object.entries(levels)
      .filter(([, v]) => v === 1)
      .every(([name]) => {
        const { batch, start, count } = restored.mesh.userData.panels[name];
        const positions = restored.mesh.userData.batches[batch].geometry.attributes.position.array;
        return positions.slice(start * 3, (start + count) * 3).every((v) => v === 0);
      });
    g.garage.perform('store');
    const before = g.money,
      price = g.garage.repairPrice;
    g.garage.perform('repair');
    g.garage.perform('retrieve');
    const repaired = g.garage.active;
    return {
      levels,
      hidden,
      health: repaired.health,
      paid: before - g.money,
      price,
      clean: Object.keys(repaired.damage).length === 0 && !repaired.mesh.userData.batches.body.userData.undamaged,
    };
  });
  expect(repair.levels).toEqual(damaged.levels);
  expect(repair).toMatchObject({ hidden: true, health: 100, clean: true });
  expect(repair.paid).toBe(repair.price);
  expect(repair.price).toBeGreaterThan(0);
});

test('E21 – vymezovací sloupky uzavírek sdílejí polohu s fyzikou a mají vlastní stav', async ({ page }) => {
  await page.goto(gameUrl('/?debug&quality=low&adapt=0'));
  await page.waitForFunction(() => window.__ready);
  const result = await page.evaluate(() => {
    __freeze(true);
    const g = __game,
      w = g.world;
    const tiles = [...w.traffic.chunks].filter(([, entries]) => entries.posts?.length);
    const [tile, entries] = tiles[0],
      post = entries.posts[0];
    for (let i = 0; i < 28; i++) g.colliders.update(post.x, post.z);
    for (let i = 0; i < 20; i++) g.chunks.update(post.x, post.z, 620, 100);
    while (g.trafficFurniture.pending.size) g.trafficFurniture.step(g.clock.now);
    const record = g.trafficFurniture.records.get(post.breakableId);
    const mesh = g.chunks.chunks.get(tile).traffic.group.children.find((m) => {
      if (!m.isInstancedMesh) return false;
      const matrix = m.instanceMatrix.array;
      return Math.abs(matrix[12] - record.fixture.x) < 0.002 && Math.abs(matrix[14] - record.fixture.z) < 0.002;
    });
    const p = record.body.GetPosition();
    const aligned = Math.abs(record.fixture.x - p.GetX()) < 0.002 && Math.abs(record.fixture.z - p.GetZ()) < 0.002;
    w.breakables.damage(post.breakableId, 'broken', g.clock.now);
    const hidden = mesh.instanceMatrix.array[0] === 0;
    return {
      count: tiles.reduce((n, [, entry]) => n + entry.posts.length, 0),
      expected: w.roadClosures.length * 2,
      aligned,
      hidden,
      attached: w.breakables.visuals.has(post.breakableId),
    };
  });
  expect(result.count).toBeGreaterThan(0);
  expect(result.count).toBe(result.expected);
  expect(result).toMatchObject({ aligned: true, hidden: true, attached: true });
});

test('E91 – po odjezdu z náměstí a návratu se připojí stejné rozbitné objekty', async ({ page }) => {
  await page.goto(gameUrl('/?debug&quality=low&adapt=0'));
  await page.waitForFunction(() => window.__ready);
  await page.evaluate(() => window.__freeze(true));
  const visit = async (x, z) => {
    await page.waitForFunction(
      ([x, z]) => {
        const { chunks } = window.__game;
        chunks.update(x, z, 340, 100);
        return !chunks.pending && !chunks.heritage.fetching && [...chunks.chunks.values()].every((ch) => !ch.cityData);
      },
      [x, z],
      { polling: 25 },
    );
    return page.evaluate(() => [...window.__game.world.breakables.visuals.keys()].sort());
  };
  // První přesun uvolní i širší okolí, které načítá pouze startovní obrazovka.
  await visit(2200, 0);
  const before = await visit(0, 0);
  const away = await visit(2200, 0);
  const after = await visit(0, 0);
  expect(before.length).toBeGreaterThan(0);
  expect(away).not.toEqual(before);
  expect(after).toEqual(before);
});
