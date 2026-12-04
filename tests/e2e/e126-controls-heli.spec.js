import { expect, test } from '@playwright/test';
import { gameUrl } from './game-url.js';
import { waitForGame } from './ready.js';

test('E126 – dotykový plyn se při otevření mapy spolehlivě uvolní a auto zůstane v klidu', async ({
  browser,
  baseURL,
}) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
  try {
    const page = await ctx.newPage();
    await page.goto(gameUrl(baseURL + '/?debug&quality=low&view=350&adapt=0&date=2026-11-09&hour=10'));
    await waitForGame(page);
    await page.getByRole('button', { name: 'Hrát', exact: true }).tap();

    await page.evaluate(() => {
      __freeze(true);
      const g = __game;
      g._enterCar(g.player.lastCar);
      __step(1 / 60, 4);
    });

    // Simulace stisknutí dotykového plynu (bez touchend) a následného otevření mapy.
    const pressed = await page.evaluate(() => {
      const gas = document.getElementById('tb-gas');
      const rect = gas.getBoundingClientRect();
      const touch = new Touch({
        identifier: 7,
        target: gas,
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
      });
      gas.dispatchEvent(
        new TouchEvent('touchstart', {
          bubbles: true,
          cancelable: true,
          touches: [touch],
          targetTouches: [touch],
          changedTouches: [touch],
        }),
      );
      return gas.classList.contains('on');
    });
    expect(pressed).toBe(true);

    // Otevření mapy musí uvolnit držený plyn i třídu .on.
    await page.locator('#tb-map').tap();
    await page.evaluate(() => __step(1 / 60, 1));
    await expect(page.locator('#bigmap')).toBeVisible();
    expect(await page.locator('#tb-gas').evaluate((node) => node.classList.contains('on'))).toBe(false);

    // Po zavření mapy a několika krocích simulace musí auto zůstat v klidu.
    await page.locator('#bigmap-close').tap();
    await expect(page.locator('#bigmap')).toBeHidden();
    const speedAfter = await page.evaluate(() => {
      __step(1 / 60, 30);
      return Math.abs(__game.car.speed);
    });
    expect(speedAfter).toBeLessThan(0.5);
  } finally {
    await ctx.close();
  }
});

test('E126 – z nakloněného vrtulníku u země lze vyprostit (R) i bezpečně vystoupit (F), ve vzduchu ne', async ({
  page,
}) => {
  await page.goto(gameUrl('/?debug&quality=low&view=350&adapt=0&date=2026-11-09&hour=10'));
  await waitForGame(page);
  await page.getByRole('button', { name: 'Hrát', exact: true }).click();

  // Nastoupit do vrtulníku, převrátit jej u země a vyprostit přes unstuck().
  const recovered = await page.evaluate(() => {
    __freeze(true);
    const g = __game;
    const h = g.helis[0];
    g._enterHeli(h);
    const surface = g.world.surfaceAt(h.x, h.z, h.y + 3);
    h.landed = false;
    h.roll = 1.45;
    h.pitch = 0.35;
    h.y = surface + 0.8;
    h.speed = 0;
    h.vy = 0;
    g.unstuck();
    return { roll: h.roll, pitch: h.pitch, landed: h.landed };
  });
  expect(Math.abs(recovered.roll)).toBeLessThan(0.01);
  expect(Math.abs(recovered.pitch)).toBeLessThan(0.01);
  expect(recovered.landed).toBe(true);

  // Vysoko ve vzduchu výstup zůstává zablokovaný.
  const airborneMode = await page.evaluate(() => {
    const g = __game;
    const h = g.heli;
    const surface = g.world.surfaceAt(h.x, h.z, h.y + 3);
    h.landed = false;
    h.y = surface + 25;
    h.speed = 0;
    h.vy = 0;
    g.doAction();
    return g.mode;
  });
  expect(airborneMode).toBe('heli');

  // Nakloněný vrtulník těsně u země dovolí bezpečný nouzový výstup a uloží hru.
  const exited = await page.evaluate(() => {
    const g = __game;
    const h = g.heli;
    const surface = g.world.surfaceAt(h.x, h.z, h.y + 3);
    h.landed = false;
    h.roll = 1.5;
    h.y = surface + 0.9;
    h.speed = 0;
    h.vy = 0;
    localStorage.removeItem('plzen-naplno-v1');
    g.doAction();
    return {
      mode: g.mode,
      water: g.world.isWater(g.player.x, g.player.z),
      saved: Boolean(localStorage.getItem('plzen-naplno-v1')),
    };
  });
  expect(exited).toEqual({ mode: 'foot', water: false, saved: true });
});
