import { expect, test } from '@playwright/test';
import { gameUrl } from './game-url.js';
import { waitForGame } from './ready.js';

test(
  'E122 – pohyb odkrývá území, přežije uložení a tlačítka Nejbližší neobjevená a Překvap mě vybírají nové cíle',
  { tag: '@zaklad' },
  async ({ page }) => {
    await page.goto(gameUrl('/?debug&quality=low&adapt=0&date=2026-11-09&hour=9.5'));
    await waitForGame(page);
    await page.getByRole('button', { name: 'Hrát', exact: true }).click();

    const startVisited = await page.evaluate(() => {
      __freeze(true);
      const g = __game;
      g.toggleMap(true);
      return g.exploration.visitedCount;
    });

    await expect(page.locator('#map-explored-progress')).toContainText(/^Území .+ % · Obce \d+ \/ \d+$/);

    // Přesun o 1,5 km na východ odkryje nové buňky a zvýší uloženou prozkoumanost.
    const afterMove = await page.evaluate(() => {
      const g = __game;
      g.player.place(g.focus.x + 1500, g.focus.z);
      g.exploration.record(g.focus.x, g.focus.z, 'foot');
      g.areaMap.render();
      g.save();
      const raw = JSON.parse(localStorage.getItem('plzen-naplno-v1') || '{}');
      return {
        visited: g.exploration.visitedCount,
        exploredBytes: JSON.stringify(raw.explored ?? null).length,
      };
    });
    expect(afterMove.visited).toBeGreaterThan(startVisited);
    expect(afterMove.exploredBytes).toBeLessThan(3000);

    // Vrstva Prozkoumanost jde vypnout a znovu zapnout.
    const expChip = page.locator('#bigmap-layers button[data-layer="exploration"]');
    await expect(expChip).toHaveAttribute('aria-pressed', 'true');
    await expChip.click();
    await expect(expChip).toHaveAttribute('aria-pressed', 'false');
    await expChip.click();
    await expect(expChip).toHaveAttribute('aria-pressed', 'true');

    // Nejbližší neobjevená vybere dosud neobjevenou památku, vycentruje mapu a otevře kartu.
    await page.locator('#map-nearest-unfound').click();
    await expect(page.locator('#map-selection')).toBeVisible();
    await expect(page.locator('#map-badge')).toHaveText('Neobjeveno');
    await expect(page.locator('#map-go')).toBeVisible();
    const nearestInfo = await page.evaluate(() => {
      const sel = __game.areaMap.selected;
      const lm = __game.jobs.landmarks.find((l) => l.name === sel?.name);
      return {
        name: sel?.name ?? '',
        found: lm?.found ?? true,
        centered: Math.hypot(__game.areaMap.view.x - sel.x, __game.areaMap.view.z - sel.z) < 5,
      };
    });
    expect(nearestInfo.name.length).toBeGreaterThan(0);
    expect(nearestInfo.found).toBe(false);
    expect(nearestInfo.centered).toBe(true);

    // Překvap mě dvakrát za sebou nevrátí stejný cíl.
    await page.locator('#map-surprise').click();
    const firstSurprise = await page.locator('#map-name').textContent();
    await expect(page.locator('#map-go')).toBeVisible();
    await page.locator('#map-surprise').click();
    const secondSurprise = await page.locator('#map-name').textContent();
    expect(secondSurprise).not.toBe(firstSurprise);

    // Uložená prozkoumanost přežije obnovení stránky.
    await page.reload();
    await waitForGame(page);
    await page.getByRole('button', { name: 'Pokračovat', exact: true }).click();
    const reloadedVisited = await page.evaluate(() => {
      __freeze(true);
      __game.toggleMap(true);
      return __game.exploration.visitedCount;
    });
    expect(reloadedVisited).toBeGreaterThanOrEqual(afterMove.visited);
  },
);

test('E122 – starší uložení bez explored se převede z památek a ovládání funguje na telefonu (390 × 780)', async ({
  browser,
  baseURL,
}) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
  try {
    const page = await ctx.newPage();
    await page.addInitScript(() => {
      if (!localStorage.getItem('plzen-naplno-v1')) {
        localStorage.setItem(
          'plzen-naplno-v1',
          JSON.stringify({ v: 2, money: 800, x: 0, z: 0, found: ['Hrad Radyně'] }),
        );
      }
    });
    await page.goto(gameUrl(baseURL + '/?debug&quality=low&adapt=0&date=2026-11-09&hour=9.5'));
    await waitForGame(page);
    await page.getByRole('button', { name: 'Pokračovat', exact: true }).tap();

    const migrated = await page.evaluate(() => {
      __freeze(true);
      const g = __game;
      g.toggleMap(true);
      const radyne = g.jobs.landmarks.find((l) => l.name === 'Hrad Radyně');
      return Boolean(radyne && g.exploration.isPointExplored(radyne.x, radyne.z));
    });
    expect(migrated).toBe(true);

    // Přepnutí vrstvy Prozkoumanost a klepnutí na Překvap mě na mobilu.
    const expChip = page.locator('#bigmap-layers button[data-layer="exploration"]');
    await expChip.scrollIntoViewIfNeeded();
    await expChip.tap();
    await expect(expChip).toHaveAttribute('aria-pressed', 'false');
    await expChip.tap();
    await expect(expChip).toHaveAttribute('aria-pressed', 'true');

    await page.locator('#map-surprise').tap();
    await expect(page.locator('#map-selection')).toBeVisible();
    await expect(page.locator('#map-go')).toBeVisible();
    const card = await page.locator('#map-selection').boundingBox();
    expect(card.x + card.width).toBeLessThanOrEqual(390);
  } finally {
    await ctx.close();
  }
});
