import { expect, test } from '@playwright/test';
import { gameUrl } from './game-url.js';
import { waitForGame } from './ready.js';

test(
  'E123 – ranní špička ukazuje živé spoje MHD s výběrem a navigací k příští zastávce a hlídky při pátrání',
  { tag: '@zaklad' },
  async ({ page }) => {
    await page.goto(gameUrl('/?debug&quality=low&adapt=0&date=2026-11-09&hour=8.33'));
    await waitForGame(page);
    await page.getByRole('button', { name: 'Hrát', exact: true }).click();

    const target = await page.evaluate(() => {
      __freeze(true);
      const g = __game;
      g.toggleMap(true);
      const types = new Set(g.transit.vehicles.map((v) => v.route?.type).filter(Boolean));
      const picked =
        g.transit.vehicles.find(
          (v) =>
            v.route?.pts?.length >= 4 &&
            v.event?.trip?.stops?.length >= 2 &&
            v.stopIndex < v.event.trip.stops.length &&
            Number.isFinite(v.visible ? v.meshes?.[0]?.position.x : v.x),
        ) ?? g.transit.vehicles[0];
      const pos = picked.visible ? picked.meshes[0].position : picked;
      const stopIdx = Math.min(picked.stopIndex ?? 0, picked.event.trip.stops.length - 1);
      const stopName = g.transit.timetable.stops[picked.event.trip.stops[stopIdx].stop][0];
      g.areaMap.view.x = pos.x;
      g.areaMap.view.z = pos.z;
      g.areaMap.view.scale = 0.6;
      g.areaMap.render();
      return { count: g.transit.vehicles.length, types: [...types], x: pos.x, z: pos.z, stopName };
    });

    expect(target.count).toBeGreaterThan(10);
    expect(target.types.length).toBeGreaterThanOrEqual(2);

    // Kliknutí na jedoucí spoj MHD otevře kartu spoje s příští zastávkou a trasou linky.
    const canvas = page.locator('#bigmap-canvas');
    const box = await canvas.boundingBox();
    await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });

    await expect(page.locator('#map-selection')).toBeVisible();
    await expect(page.locator('#map-badge')).toContainText('linka');
    await expect(page.locator('#map-detail')).toContainText(target.stopName);
    await expect(page.locator('#map-go')).toHaveText(/Navigovat (k příští zastávce|ke konečné)/);
    expect(
      await page.evaluate(() => Boolean(__game.areaMap.selected?.transitVehicle && __game.areaMap.selected?.routePts)),
    ).toBe(true);

    // Potvrzení navigace nastaví cíl na příští zastávku vybraného spoje a zavře mapu.
    await page.locator('#map-go').click();
    await expect(page.locator('#bigmap')).toBeHidden();
    expect(await page.evaluate(() => __game.jobs.waypoint?.name)).toBe(target.stopName);

    // Vypnutí vrstvy MHD skryje spoje a znemožní jejich vybrání kliknutím.
    await page.evaluate(
      ({ x, z }) => {
        const g = __game;
        g.toggleMap(true);
        g.areaMap.view.x = x;
        g.areaMap.view.z = z;
        g.areaMap.view.scale = 0.6;
        g.areaMap.render();
      },
      { x: target.x, z: target.z },
    );
    const transitChip = page.locator('#bigmap-layers button[data-layer="transit"]');
    await transitChip.click();
    await expect(transitChip).toHaveAttribute('aria-pressed', 'false');
    await canvas.click({ position: { x: box.width / 2, y: box.height / 2 } });
    expect(await page.evaluate(() => Boolean(__game.areaMap.selected?.transitVehicle))).toBe(false);
    await transitChip.click();
    await expect(transitChip).toHaveAttribute('aria-pressed', 'true');

    // Při aktivním pátrání mapa zobrazí pruh pátrání, položku hlídky v legendě a policejní vozy.
    await expect(page.locator('#map-pursuit')).toBeHidden();
    await expect(page.locator('#map-key-patrol')).toBeHidden();
    const patrolCount = await page.evaluate(() => {
      const g = __game;
      g.wanted = 2;
      g.pursuitOffence = { reason: 'Krádež auta', serious: false };
      if (!g.vehicles.cars.some((c) => c.mode === 'police')) {
        g.vehicles.cars.push({ mode: 'police', x: g.focus.x + 80, z: g.focus.z + 40, yaw: 0.7 });
      }
      g.areaMap.render();
      return g.vehicles.cars.filter((c) => c.mode === 'police').length;
    });
    expect(patrolCount).toBeGreaterThanOrEqual(1);
    await expect(page.locator('#map-pursuit')).toHaveText('Pátrání ★★ · Krádež auta');
    await expect(page.locator('#map-key-patrol')).toBeVisible();

    // Po zklidnění pátrání pruh i legenda hlídky zmizí.
    await page.evaluate(() => {
      const g = __game;
      g.wanted = 0;
      g.pursuitOffence = null;
      g.areaMap.render();
    });
    await expect(page.locator('#map-pursuit')).toBeHidden();
    await expect(page.locator('#map-key-patrol')).toBeHidden();
  },
);

test('E123 – štítky linek MHD, karta spoje i stav pátrání zůstávají čitelné na telefonu (390 × 780)', async ({
  browser,
  baseURL,
}) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
  try {
    const page = await ctx.newPage();
    await page.goto(gameUrl(baseURL + '/?debug&quality=low&adapt=0&date=2026-11-09&hour=8.33'));
    await waitForGame(page);
    await page.getByRole('button', { name: 'Hrát', exact: true }).tap();

    await page.evaluate(() => {
      __freeze(true);
      const g = __game;
      g.wanted = 2;
      g.pursuitOffence = { reason: 'Krádež auta', serious: false };
      if (!g.vehicles.cars.some((c) => c.mode === 'police')) {
        g.vehicles.cars.push({ mode: 'police', x: g.focus.x + 60, z: g.focus.z - 40, yaw: 1.4 });
      }
      g.toggleMap(true);
      const picked =
        g.transit.vehicles.find(
          (v) =>
            v.route?.pts?.length >= 4 &&
            v.event?.trip?.stops?.length >= 2 &&
            Number.isFinite(v.visible ? v.meshes?.[0]?.position.x : v.x),
        ) ?? g.transit.vehicles[0];
      const pos = picked.visible ? picked.meshes[0].position : picked;
      g.areaMap.view.x = pos.x;
      g.areaMap.view.z = pos.z;
      g.areaMap.view.scale = 0.55;
      g.areaMap.render();
    });

    await expect(page.locator('#map-pursuit')).toHaveText('Pátrání ★★ · Krádež auta');
    const canvas = page.locator('#bigmap-canvas');
    const box = await canvas.boundingBox();
    await canvas.tap({ position: { x: box.width / 2, y: box.height / 2 } });

    await expect(page.locator('#map-selection')).toBeVisible();
    await expect(page.locator('#map-go')).toHaveText(/Navigovat (k příští zastávce|ke konečné)/);
    const card = await page.locator('#map-selection').boundingBox();
    const pursuit = await page.locator('#map-pursuit').boundingBox();
    expect(card.x + card.width).toBeLessThanOrEqual(390);
    expect(pursuit.x + pursuit.width).toBeLessThanOrEqual(390);
  } finally {
    await ctx.close();
  }
});
