import { expect, test } from '@playwright/test';
import { gameUrl } from './game-url.js';
import { waitForGame } from './ready.js';

test(
  'E121 – karta ukazuje stav památky, rekord minihry, odjezdy MHD a náhled trasy bez změny aktivního cíle',
  { tag: '@zaklad' },
  async ({ page }) => {
    await page.goto(gameUrl('/?debug&quality=low&adapt=0&date=2026-11-09&hour=8.3'));
    await waitForGame(page);
    await page.getByRole('button', { name: 'Hrát', exact: true }).click();

    await page.evaluate(() => {
      __freeze(true);
      const g = __game;
      for (const l of g.jobs.landmarks) l.found = false;
      const radnice = g.jobs.landmarks.find((l) => l.name === 'Radnice');
      const muzeum = g.jobs.landmarks.find((l) => l.name === 'Západočeské muzeum');
      if (radnice) radnice.found = true;
      if (muzeum) muzeum.found = true;
      g.stats.bowlingBest = 148;
      g.jobs.setWaypoint(0, 80, 'Původní cíl', true);
      g.toggleMap(true);
    });

    // Ukazatel postupu památek v hlavičce.
    await expect(page.locator('#map-progress')).toHaveText('Památky 2 / 53');

    // Objevená památka ukáže štítek Objeveno, zajímavost a náhled trasy.
    const search = page.getByRole('searchbox');
    await search.fill('Radnice');
    await page.locator('#bigmap-results button', { hasText: /^Radnice$/ }).click();
    await expect(page.locator('#map-badge')).toHaveText('Objeveno');
    await expect(page.locator('#map-detail')).toContainText('Renesanční radnice');
    await expect(page.locator('#map-distance')).toContainText(/Pěšky|Trasa/);
    expect(await page.evaluate(() => Boolean(__game.areaMap.preview?.found))).toBe(true);

    // Neobjevená památka ukáže štítek Neobjeveno a výzvu.
    await search.fill('Velka synagoga');
    await page.locator('#bigmap-results button', { hasText: 'Velká synagoga' }).click();
    await expect(page.locator('#map-badge')).toHaveText('Neobjeveno');
    await expect(page.locator('#map-detail')).toContainText('Ještě neobjeveno');

    // Aktivita ukáže uložený osobní rekord.
    await page.locator('#bigmap-categories button[data-category="activities"]').click();
    await page.locator('#bigmap-results button', { hasText: 'Bowling U Papírny' }).click();
    await expect(page.locator('#map-badge')).toHaveText('Bowling · rekord 148 bodů');

    // Zastávka MHD ukáže nejbližší odjezdy podle jízdního řádu.
    await search.fill('Namesti Republiky');
    await page.locator('#bigmap-results button', { hasText: 'Náměstí Republiky · stanoviště' }).first().click();
    await expect(page.locator('#map-badge')).toHaveText('Zastávka MHD');
    await expect(page.locator('#map-departures li').first()).toBeVisible();
    const depCount = await page.locator('#map-departures li').count();
    expect(depCount).toBeGreaterThanOrEqual(1);
    expect(depCount).toBeLessThanOrEqual(3);

    // Výběr různých míst nesměl změnit původní aktivní cíl.
    expect(await page.evaluate(() => __game.jobs.waypoint)).toEqual({ x: 0, z: 80, name: 'Původní cíl' });
  },
);

test('E121 – bohatá karta s odjezdy MHD zůstává čitelná na telefonu (390 × 780)', async ({ browser, baseURL }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
  try {
    const page = await ctx.newPage();
    await page.goto(gameUrl(baseURL + '/?debug&quality=low&adapt=0&date=2026-11-09&hour=8.3'));
    await waitForGame(page);
    await page.getByRole('button', { name: 'Hrát', exact: true }).tap();
    await page.evaluate(() => {
      __freeze(true);
      __game.toggleMap(true);
    });
    await page.getByRole('searchbox').fill('Namesti Republiky');
    await page.locator('#bigmap-results button', { hasText: 'Náměstí Republiky · stanoviště' }).first().tap();
    await expect(page.locator('#map-departures li').first()).toBeVisible();
    const sheet = await page.locator('#map-sheet').boundingBox();
    const card = await page.locator('#map-selection').boundingBox();
    expect(card.y).toBeGreaterThan(sheet.y + 80);
    expect(card.x + card.width).toBeLessThanOrEqual(390);
    await expect(page.locator('#map-go')).toBeVisible();
  } finally {
    await ctx.close();
  }
});
