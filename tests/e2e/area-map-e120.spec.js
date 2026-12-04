import { expect, test } from '@playwright/test';
import { gameUrl } from './game-url.js';
import { waitForGame } from './ready.js';

test('E120 – vrstvy 2D mapy se přepínají, ukládají a skrývají klikatelnost prvků', async ({ page }) => {
  await page.goto(gameUrl('/?debug&quality=low&adapt=0&hour=10'));
  await waitForGame(page);
  await page.getByRole('button', { name: 'Hrát', exact: true }).click();

  await page.evaluate(() => {
    __freeze(true);
    __game.toggleMap(true);
  });

  const landmarksChip = page.locator('#bigmap-layers button[data-layer="landmarks"]');
  const bikesChip = page.locator('#bigmap-layers button[data-layer="bikes"]');
  const vehiclesChip = page.locator('#bigmap-layers button[data-layer="vehicles"]');

  await expect(landmarksChip).toHaveAttribute('aria-pressed', 'true');
  await expect(bikesChip).toHaveAttribute('aria-pressed', 'true');
  await expect(vehiclesChip).toHaveAttribute('aria-pressed', 'true');

  // Klik na vrtulník u náměstí Republiky funguje při zapnuté vrstvě vozidel.
  await page.evaluate(() => {
    const h = __game.helis.find((heli) => heli.name.includes('náměstí Republiky'));
    __game.areaMap.view.home(h.x, h.z);
    __game.areaMap.render();
  });
  const box = await page.locator('#bigmap-canvas').boundingBox();
  await page.locator('#bigmap-canvas').click({ position: { x: box.width / 2, y: box.height / 2 } });
  await expect(page.locator('#map-name')).toHaveText('Vrtulník · náměstí Republiky');

  // Vypnutí vrstvy vozidel vyčistí výběr vrtulníku a zabrání jeho dalšímu vybrání kliknutím.
  await vehiclesChip.click();
  await expect(vehiclesChip).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#map-selection')).toBeHidden();
  await page.locator('#bigmap-canvas').click({ position: { x: box.width / 2, y: box.height / 2 } });
  await expect(page.locator('#map-name')).not.toHaveText('Vrtulník · náměstí Republiky');

  // Vypnutí vrstvy památek se uloží a přežije obnovení stránky.
  await landmarksChip.click();
  await expect(landmarksChip).toHaveAttribute('aria-pressed', 'false');

  await page.reload();
  await waitForGame(page);
  await page.getByRole('button', { name: 'Pokračovat', exact: true }).click();
  await page.evaluate(() => {
    __freeze(true);
    __game.toggleMap(true);
  });
  await expect(page.locator('#bigmap-layers button[data-layer="landmarks"]')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#bigmap-layers button[data-layer="vehicles"]')).toHaveAttribute('aria-pressed', 'false');
});

test(
  'E120 – hledání ulic bez diakritiky, rychlé kategorie a vlastní zaparkované auto',
  { tag: '@zaklad' },
  async ({ page }) => {
    await page.goto(gameUrl('/?debug&quality=low&adapt=0&hour=10'));
    await waitForGame(page);
    await page.getByRole('button', { name: 'Hrát', exact: true }).click();

    await page.evaluate(() => {
      __freeze(true);
      const g = __game;
      g.garage.owned = { model: 'hatch', health: 100, damage: {}, dirt: 0, upgrades: { brakes: false, tires: false } };
      g.garage.active = g.player.lastCar;
      g.toggleMap(true);
    });

    // Vyhledání ulice bez diakritiky (ve skutečných datech existuje Americká v Plzni i v další obci).
    const search = page.getByRole('searchbox');
    await search.fill('americka');
    const streetResult = page.locator('#bigmap-results button', { hasText: 'Americká · ulice (Plzeň)' });
    await expect(streetResult).toBeVisible();
    await streetResult.click();
    await expect(page.locator('#map-name')).toHaveText('Americká · ulice (Plzeň)');

    // Rychlá kategorie Vrtulníky bez psaní.
    await page.locator('#bigmap-categories button[data-category="helis"]').click();
    const heliBtn = page.locator('#bigmap-results button', { hasText: 'Heliport FN Lochotín' });
    await expect(heliBtn).toBeVisible();
    await heliBtn.click();
    await expect(page.locator('#map-name')).toHaveText('Heliport FN Lochotín');

    // Rychlá kategorie Aktivity bez psaní.
    await page.locator('#bigmap-categories button[data-category="activities"]').click();
    await expect(page.locator('#bigmap-results button', { hasText: 'Bowling U Papírny' })).toBeVisible();

    // Rychlá kategorie Garáž ukáže vlastní zaparkované auto i garáž.
    await page.locator('#bigmap-categories button[data-category="garage"]').click();
    const ownCarBtn = page.locator('#bigmap-results button', { hasText: 'Moje auto' });
    await expect(ownCarBtn).toBeVisible();
    await ownCarBtn.click();
    await expect(page.locator('#map-name')).toHaveText('Moje auto');
    await page.getByRole('button', { name: 'Navigovat sem' }).click();
    await expect(page.locator('#bigmap')).toBeHidden();
    expect(await page.evaluate(() => __game.jobs.waypoint?.name)).toBe('Moje auto');
  },
);

test('E120 – na telefonu (390 × 780) zůstává mapa přehledná a lišta vrstev nezakrývá plátno', async ({
  browser,
  baseURL,
}) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
  try {
    const page = await ctx.newPage();
    await page.goto(gameUrl(baseURL + '/?debug&quality=low&adapt=0&hour=10'));
    await waitForGame(page);
    await page.getByRole('button', { name: 'Hrát', exact: true }).tap();
    await page.evaluate(() => {
      __freeze(true);
      __game.toggleMap(true);
    });
    const sheet = await page.locator('#map-sheet').boundingBox();
    const bar = await page.locator('#bigmap-bar').boundingBox();
    expect(sheet.height).toBeGreaterThan(420);
    expect(bar.y + bar.height).toBeLessThanOrEqual(sheet.y + 1);
    await page.locator('#bigmap-categories button[data-category="activities"]').tap();
    await expect(page.locator('#bigmap-results button', { hasText: 'Škodaland' })).toBeVisible();
  } finally {
    await ctx.close();
  }
});
