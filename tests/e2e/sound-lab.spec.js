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
