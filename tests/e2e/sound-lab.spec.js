import { expect, test } from '@playwright/test';
import { gameUrl, TEST_DATE } from './game-url.js';
import { waitForGame } from './ready.js';

test('E96 – zkušebna přehraje původní i nahraný zvuk a uloží výběr', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(new URL('zvuky.html', test.info().project.use.baseURL).href);
  await page.getByRole('button', { name: 'Zapnout zvuk' }).click();
  await expect(page.getByRole('status')).toHaveText('Nahrávky jsou připravené.');
  for (const name of ['Původní', 'Nahrávka']) {
    await page.getByRole('button', { name, exact: true }).click();
    await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute('aria-pressed', 'true');
  }
  for (const type of ['suv', 'van', 'sport']) await page.locator('#car-type').selectOption(type);
  await page.locator('#view').selectOption('zevnitr');
  await page.getByRole('button', { name: 'Ukázková jízda (20 s)' }).click();
  await expect(page.locator('#rpm-value')).not.toHaveText('900 ot./min');
  await page.getByRole('button', { name: 'Nastartovat' }).click();
  await page.getByRole('button', { name: 'Náraz auta', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Hraje: naraz-');
  await page.getByRole('button', { name: 'Sklo', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Hraje: sklo-');
  await page.getByRole('button', { name: 'Siréna policie' }).click();
  await expect(page.getByRole('button', { name: 'Siréna policie' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Siréna policie' }).click();
  const rows = page.locator('#candidate-rows tr');
  expect(await rows.count()).toBeGreaterThan(8);
  await rows.first().getByRole('button').first().click();
  await expect(page.getByRole('status')).toContainText('Hraje:');
  await rows.first().getByRole('button', { name: 'ponechat' }).click();
  await expect(page.locator('#summary')).toHaveValue(/Ponechat: \S+/);
  await page.reload();
  await page.getByRole('button', { name: 'Zapnout zvuk' }).click();
  await expect(page.locator('#summary')).toHaveValue(/Ponechat: \S+/);
  expect(errors).toEqual([]);
});

test('E96 – adresa hry s ?zvuky otevře zkušebnu', async ({ page }) => {
  await page.goto(new URL('?zvuky', test.info().project.use.baseURL).href);
  await expect(page).toHaveURL(/zvuky\.html$/);
  await expect(page.getByRole('heading', { name: 'Zvuková zkušebna' })).toBeVisible();
});

async function boot(page) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(gameUrl(`/?debug&view=620&shadows=0&date=${TEST_DATE}`));
  await waitForGame(page);
  await page.getByRole('button', { name: 'Hrát', exact: true }).click();
  await page.waitForFunction(() => window.__game.audio.ctx?.state === 'running');
  await page.waitForFunction(() => window.__game.audio.samplesReady);
  await page.evaluate(() => {
    window.__freeze(true);
    const g = window.__game;
    g.vehicles.spawnTimer = 100_000;
    g.peds.timer = 100_000;
    for (const car of [...g.vehicles.cars]) if (car !== g.player.lastCar) g.vehicles.remove(car);
    g.audio.resetWorld();
  });
  return errors;
}

test('E96 – auto hráče hraje nahrávky motoru podle otáček a kola podle povrchu', async ({ page }) => {
  const errors = await boot(page);
  const result = await page.evaluate(() => {
    const g = window.__game,
      car = g.player.lastCar;
    g._enterCar(car);
    const at = (values) => {
      Object.assign(car, values);
      g.audio.timer = 0;
      g.audio.update(0.1);
      const voice = g.audio.loops.get(car);
      const loudest = voice.mix.reduce((best, entry, i) => (entry.gain > voice.mix[best].gain ? i : best), 0);
      return {
        recorded: voice.recorded,
        own: voice.own,
        layers: voice.layers.map((layer) => layer.rpm),
        tires: Object.keys(voice.tires).sort(),
        soundRpm: voice.soundRpm,
        loudestRpm: voice.layers[loudest].rpm,
        loudestRate: voice.mix[loudest].rate,
        roll: voice.tireLevels.roll,
        surface: g.audio.surfaceKind === 'trava' ? 'sterk' : g.audio.surfaceKind,
        squeal: voice.tireLevels.squeal,
      };
    };
    const idle = at({ speed: 0, rpm: 900, engineLoad: 0, gear: 1, skid: 0 });
    const fast = at({ speed: 20, rpm: 4500, engineLoad: 1, gear: 3, skid: 0 });
    const skid = at({ speed: 20, rpm: 4500, engineLoad: 1, gear: 3, skid: 0.9 });
    g.audio.setRecorded(false);
    g.audio.timer = 0;
    g.audio.update(0.1);
    const original = Boolean(g.audio.loops.get(car)?.motor);
    return { idle, fast, skid, original };
  });
  const { idle, fast, skid } = result;
  expect(idle.recorded).toBe(true);
  expect(idle.own).toBe(true);
  expect(idle.layers.length).toBeGreaterThan(2);
  expect(idle.tires).toEqual(expect.arrayContaining(['asfalt', 'piskani']));
  // Ve volnoběhu hraje nejníže nahraná smyčka, ve 4 500 ot./min smyčka nejbližší přepočteným otáčkám.
  expect(idle.loudestRpm).toBe(Math.min(...idle.layers));
  // Otáčky hry se přepočítají na rozsah nahrávek (soundRpm v engine-mix.js).
  expect(fast.soundRpm).toBeGreaterThan(idle.soundRpm);
  const nearest = fast.layers.reduce((a, b) => (Math.abs(b - fast.soundRpm) < Math.abs(a - fast.soundRpm) ? b : a));
  expect(fast.loudestRpm).toBe(nearest);
  expect(fast.loudestRate).toBeCloseTo(Math.min(2, fast.soundRpm / nearest), 2);
  // Auto stojí na startovním náměstí; hraje vrstva povrchu pod koly, ostatní mlčí.
  expect(idle.roll[idle.surface]).toBe(0);
  expect(fast.roll[fast.surface]).toBeGreaterThan(0.3);
  for (const [kind, level] of Object.entries(fast.roll)) if (kind !== fast.surface) expect(level).toBe(0);
  // Na asfaltu a dlažbě pneumatiky ve smyku pískají naplno, na štěrku a trávě slaběji.
  const paved = skid.surface === 'asfalt' || skid.surface === 'dlazba';
  expect(skid.squeal).toBeCloseTo(0.9 * (paved ? 1 : 0.25), 5);
  expect(result.original).toBe(true);
  expect(errors).toEqual([]);
});

test('E96 – bez balíku nahrávek hra hraje původní zvuky a nehlásí chybu', async ({ page }) => {
  await page.route('**/audio/auta/**', (route) => route.abort());
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(gameUrl(`/?debug&view=620&shadows=0&date=${TEST_DATE}`));
  await waitForGame(page);
  await page.getByRole('button', { name: 'Hrát', exact: true }).click();
  await page.waitForFunction(() => window.__game.audio.carSamples?.failed);
  const voice = await page.evaluate(() => {
    const g = window.__game,
      car = g.player.lastCar;
    window.__freeze(true);
    g._enterCar(car);
    g.audio.timer = 0;
    g.audio.update(0.1);
    const voice = g.audio.loops.get(car);
    return { recorded: voice.recorded, synthetic: Boolean(voice.motor) };
  });
  expect(voice).toEqual({ recorded: false, synthetic: true });
  expect(errors).toEqual([]);
});

test('E97 – nárazy, rozbíjení, klakson, dveře a siréna hrají nahrávky', async ({ page }) => {
  const errors = await boot(page);
  await page.waitForFunction(() => window.__game.audio.effectsReady);
  const result = await page.evaluate(() => {
    const g = window.__game,
      audio = g.audio,
      p = g.player;
    const near = () => ({ x: p.x + 3, y: p.y, z: p.z });
    const play = (call) => {
      call();
      const name = audio.lastEffect;
      for (const effect of [...audio.effects]) audio.stopEffect(effect);
      return name;
    };
    const names = {
      weak: play(() => audio.crash(2, near())),
      strong: [0, 1, 2].map(() => play(() => audio.crash(18, near()))),
      metal: play(() => audio.crash(8, near(), 'metal')),
      glass: play(() => audio.crash(8, near(), 'glass')),
      stone: play(() => audio.crash(8, near(), 'stone')),
      body: play(() => audio.crash(5, near(), 'body')),
      fall: play(() => audio.crash(8, near(), 'fall')),
      splash: play(() => audio.splash(near())),
      horn: play(() => audio.horn(near())),
      door: play(() => audio.door(near())),
    };
    const car = p.lastCar;
    const police = g.vehicles.add(new car.constructor('police', 0x426780));
    police.place(p.x + 12, p.z, 0);
    police.mode = 'police';
    g.wanted = 1;
    audio.timer = 0;
    audio.update(0.1);
    const siren = audio.loops.get(police)?.siren;
    const recordedSiren = Boolean(siren?.recorded);
    g.vehicles.remove(police);
    g.wanted = 0;
    audio.setRecorded(false);
    const original = play(() => audio.crash(18, near()));
    return { names, recordedSiren, original };
  });
  const { names } = result;
  expect(names.weak).toMatch(/^naraz-slaby-/);
  for (const name of names.strong) expect(name).toMatch(/^naraz-silny-/);
  expect(new Set(names.strong).size).toBeGreaterThan(1);
  expect(names.strong[0]).not.toBe(names.strong[1]);
  expect(names.metal).toMatch(/^kov-/);
  expect(names.glass).toMatch(/^sklo-/);
  expect(names.stone).toMatch(/^kamen-/);
  expect(names.body).toMatch(/^telo-/);
  expect(names.fall).toMatch(/^pad-/);
  expect(names.splash).toMatch(/^splouchnuti-/);
  expect(names.horn).toMatch(/^klakson-/);
  expect(names.door).toMatch(/^dvere-/);
  expect(result.recordedSiren).toBe(true);
  // S vypnutou volbou hraje původní syntetický zvuk (lastEffect se nezmění na nahrávku).
  expect(result.original).toBe(names.door);
  expect(errors).toEqual([]);
});

test('E98 – tramvaj, trolejbus a autobus hrají jízdu, dveře, zvonek a klakson z nahrávek', async ({ page }) => {
  const errors = await boot(page);
  await page.waitForFunction(() => window.__game.audio.transitReady);
  const result = await page.evaluate(() => {
    const g = window.__game,
      audio = g.audio,
      p = g.player;
    for (const v of [...g.transit.vehicles]) g.transit._dispose(v);
    const out = {};
    for (const type of ['tram', 'trolleybus', 'bus']) {
      const v = {
        x: p.x + 8,
        y: p.y,
        z: p.z,
        v: 0,
        visible: true,
        isTram: type === 'tram',
        doorsOpen: false,
        route: { type },
      };
      g.transit.vehicles = [v];
      const at = (speed) => {
        v.v = speed;
        audio.timer = 0;
        audio.update(0.1);
        const voice = audio.loops.get(v);
        return { recorded: voice?.recorded, layers: voice?.layers?.map((layer) => layer.druh), mix: voice?.mix };
      };
      const still = at(0);
      const moving = at(11);
      const names = [];
      const play = (call) => {
        call();
        names.push(audio.lastEffect);
        for (const effect of [...audio.effects]) audio.stopEffect(effect);
      };
      // Po otevření dveří autobusu a trolejbusu hraje jako poslední syčení vzduchu.
      play(() => audio.transitDoors(v, true));
      play(() => audio.transitDoors(v, false));
      play(() => (v.isTram ? audio.bell(v) : audio.horn(v)));
      audio.remove(v);
      out[type] = { still, moving, names };
    }
    g.transit.vehicles = [];
    return out;
  });
  for (const type of ['tram', 'trolleybus', 'bus']) {
    const { still, moving, names } = result[type];
    expect(still.recorded, type).toBe(true);
    expect(still.layers, type).toEqual(expect.arrayContaining(['stani', 'jizda']));
    const drive = still.layers.indexOf('jizda');
    expect(moving.mix[drive].gain, type).toBeGreaterThan(still.mix[drive].gain);
    expect(names.join(' '), type).toMatch(/mhd-/);
  }
  expect(result.tram.names.at(-1)).toMatch(/^mhd-zvonek-/);
  expect(result.bus.names.at(-1)).toMatch(/^mhd-klakson-/);
  expect(result.bus.names[0]).toMatch(/^mhd-syceni-/);
  expect(result.tram.names[0]).toMatch(/^mhd-otevreni-/);
  expect(result.tram.names[1]).toMatch(/^mhd-zavreni-/);
  // Tatra a nízkopodlažní článková tramvaj (ForCity) jezdí každá podle své nahrávky.
  const trams = await page.evaluate(() => {
    const g = window.__game,
      audio = g.audio,
      p = g.player;
    const make = (isTatra, dx) => ({
      x: p.x + dx,
      y: p.y,
      z: p.z,
      v: 8,
      visible: true,
      isTram: true,
      isTatra,
      route: { type: 'tram' },
    });
    const vehicles = [make(true, 8), make(false, -8)];
    g.transit.vehicles = vehicles;
    audio.timer = 0;
    audio.update(0.1);
    const out = vehicles.map((v) => audio.loops.get(v)?.layers?.find((layer) => layer.druh === 'jizda')?.name);
    for (const v of vehicles) audio.remove(v);
    g.transit.vehicles = [];
    return out;
  });
  expect(trams).toEqual(['mhd-tramvaj-jizda-t3', 'mhd-tramvaj-jizda-forcity']);
  // S vypnutou volbou „Zvuky z nahrávek“ hraje tramvaj původní syntetický zvuk.
  const fallback = await page.evaluate(() => {
    const g = window.__game,
      audio = g.audio,
      p = g.player;
    audio.setRecorded(false);
    const v = { x: p.x + 8, y: p.y, z: p.z, v: 5, visible: true, isTram: true, route: { type: 'tram' } };
    g.transit.vehicles = [v];
    audio.timer = 0;
    audio.update(0.1);
    const voice = audio.loops.get(v);
    const out = { exists: Boolean(voice), recorded: voice?.recorded };
    audio.remove(v);
    g.transit.vehicles = [];
    audio.setRecorded(true);
    return out;
  });
  expect(fallback).toEqual({ exists: true, recorded: false });
  expect(errors).toEqual([]);
});

test('E99 – město podle denní doby, ozvěna v tunelu a změna tónu projíždějícího auta', async ({ page }) => {
  const errors = await boot(page);
  await page.waitForFunction(() => window.__game.audio.ambienceReady);
  const result = await page.evaluate(() => {
    const g = window.__game,
      audio = g.audio,
      p = g.player,
      world = g.world;
    const step = () => {
      audio.timer = 0;
      audio.update(0.1);
    };
    const out = {};
    // Město ve dne a v noci.
    window.__setClock(null, 12);
    g.env.update(g.camera);
    step();
    out.day = { ...audio.ambience?.mix };
    window.__setClock(null, 23);
    g.env.update(g.camera);
    step();
    out.night = { ...audio.ambience?.mix };
    // Ozvěna jen v tunelu, s vypnutou volbou žádná.
    out.echoOutside = audio.echo.level;
    const tunnel = world.tunnels[0];
    const inside = tunnel.points[Math.floor(tunnel.points.length / 2)];
    const home = { x: p.x, z: p.z };
    p.place(inside.x, inside.z, inside.y);
    step();
    out.echoInside = audio.echo.level;
    audio.setSpatial(false);
    step();
    out.echoOff = audio.echo.level;
    audio.setSpatial(true);
    p.place(home.x, home.z);
    // Auto projíždí 6 m od postavy: při přibližování zní výš, při vzdalování níž.
    const car = {
      x: 0,
      y: p.y,
      z: p.z + 6,
      speed: 15,
      mode: 'ai',
      health: 100,
      dead: false,
      rpm: 2600,
      gear: 3,
      engineLoad: 0.4,
      skid: 0,
      type: { id: 'hatch' },
    };
    g.vehicles.cars = [car];
    // Mezi měřeními musí uplynout aspoň 20 ms, jinak hra radiální rychlost nepočítá.
    const pitchAt = async (x0) => {
      await new Promise((resolve) => setTimeout(resolve, 120));
      car.x = p.x + x0;
      step();
      await new Promise((resolve) => setTimeout(resolve, 120));
      car.x = p.x + x0 + 1.8;
      step();
      return audio.loops.get(car)?.pitch;
    };
    return pitchAt(-30).then(async (approach) => {
      out.approach = approach;
      out.leave = await pitchAt(25);
      audio.setSpatial(false);
      out.flat = await pitchAt(25);
      audio.setSpatial(true);
      g.vehicles.cars = [];
      audio.remove(car);
      // Řeka a vrtulník hrají nahrávky.
      const heli = { x: p.x + 20, y: p.y + 10, z: p.z, rotor: 30 };
      g.helis = [heli];
      step();
      out.rotor = audio.loops.get(heli)?.recorded;
      g.helis = [];
      audio.remove(heli);
      return out;
    });
  });
  expect(result.day['mesto-den']).toBeGreaterThan(0.06);
  expect(result.night['mesto-noc']).toBeGreaterThan(0.03);
  expect(result.night['mesto-den']).toBeLessThan(0.01);
  expect(result.echoOutside).toBe(0);
  expect(result.echoInside).toBeGreaterThan(0.1);
  expect(result.echoOff).toBe(0);
  expect(result.approach).toBeGreaterThan(1.01);
  expect(result.leave).toBeLessThan(0.99);
  expect(result.flat).toBe(1);
  expect(result.rotor).toBe(true);
  expect(errors).toEqual([]);
});

test('E100 – skupiny hlasitosti, posuvník v nastavení, uložení a odměna z nahrávky', async ({ page }) => {
  const errors = await boot(page);
  await page.waitForFunction(() => window.__game.audio.uiReady);
  const result = await page.evaluate(async () => {
    const g = window.__game,
      audio = g.audio;
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const out = { base: audio.groups.hlaseni.gain.value };
    // Posuvník v nastavení mění hlasitost hned a po puštění hru uloží.
    const slider = document.getElementById('volume-prostredi');
    slider.value = '0';
    slider.dispatchEvent(new Event('input'));
    slider.dispatchEvent(new Event('change'));
    await wait(300);
    out.silent = audio.groups.prostredi.gain.value;
    out.label = document.getElementById('volume-prostredi-value').textContent;
    out.saved = JSON.parse(localStorage.getItem('plzen-naplno-v1')).soundVolumes;
    audio.setVolume('prostredi', 1);
    await wait(300);
    out.restored = audio.groups.prostredi.gain.value;
    // Odměna hraje nahrávku do skupiny rozhraní.
    audio.coin();
    out.ui = audio.lastUi;
    audio.setRecorded(false);
    audio.lastUi = null;
    audio.coin();
    out.synthUi = audio.lastUi;
    audio.setRecorded(true);
    return out;
  });
  expect(result.base).toBeCloseTo(0.355, 2);
  expect(result.silent).toBeLessThan(0.001);
  expect(result.label).toBe('0 %');
  expect(result.saved.prostredi).toBe(0);
  expect(result.saved.vozidla).toBe(1);
  expect(result.restored).toBeCloseTo(0.8, 2);
  expect(result.ui).toBe('rozhrani-odmena-pokladna');
  expect(result.synthUi).toBeNull();
  expect(errors).toEqual([]);
});
