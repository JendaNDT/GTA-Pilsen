import { expect, test } from '@playwright/test';
import { gameUrl } from './game-url.js';
import { waitForGame } from './ready.js';

test(
  'E125 – přepnutí Mapa / Letecky vykreslí ortofoto, při oddálení zobrazí poznámku, uvolní paměť a uloží volbu',
  { tag: '@zaklad' },
  async ({ page }) => {
    const errors = [];
    page.on('pageerror', (err) => errors.push(err.message));

    await page.goto(gameUrl('/?debug&quality=low&adapt=0&date=2026-11-09&hour=10'));
    await waitForGame(page);
    await page.getByRole('button', { name: 'Hrát', exact: true }).click();

    await page.evaluate(() => {
      __freeze(true);
      __game.toggleMap(true);
    });

    const styleBtn = page.locator('#map-style');
    const hint = page.locator('#map-aerial-hint');
    await expect(styleBtn).toBeVisible();
    await expect(styleBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(styleBtn).toHaveText('Letecky');
    await expect(hint).toBeHidden();

    // Přepnout na letecký pohled a vyčkat na vykreslení alespoň jednoho bloku ortofota.
    await styleBtn.click();
    await expect(styleBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(styleBtn).toHaveText('Mapa');
    await expect
      .poll(() =>
        page.evaluate(() => ({
          active: __game.areaMap.lastAerialState.active,
          drawn: __game.areaMap.lastAerialState.drawn,
        })),
      )
      .toEqual(expect.objectContaining({ active: true }));
    const drawnClose = await page.evaluate(() => __game.areaMap.lastAerialState.drawn);
    expect(drawnClose).toBeGreaterThanOrEqual(1);
    await expect(hint).toBeHidden();

    // Při oddálení na celou oblast se přepne zpět na přehlednou kreslenou mapu se zprávou a bez stahování.
    await page.locator('#map-overview').click();
    await expect(hint).toBeVisible();
    await expect(hint).toHaveText('Pro letecký pohled přibliž mapu');
    const wideState = await page.evaluate(() => ({
      zoomedOut: __game.areaMap.lastAerialState.zoomedOut,
      active: __game.areaMap.lastAerialState.active,
      inflight: __game.areaMap.aerial.inflight.size,
    }));
    expect(wideState).toEqual({ zoomedOut: true, active: false, inflight: 0 });

    // Po návratu na moji polohu nápověda zmizí a ortofoto se znovu kreslí.
    await page.locator('#map-home').click();
    await expect(hint).toBeHidden();
    await expect.poll(() => page.evaluate(() => __game.areaMap.lastAerialState.active)).toBe(true);

    // Zavření mapy uvolní vlastní 2D bitmapy i případné rozběhlé požadavky.
    await page.evaluate(() => __game.toggleMap(false));
    const afterClose = await page.evaluate(() => ({
      ownCache: __game.areaMap.aerial.cache.size,
      inflight: __game.areaMap.aerial.inflight.size,
    }));
    expect(afterClose).toEqual({ ownCache: 0, inflight: 0 });

    // Volba leteckého podkladu přežije obnovení stránky.
    await page.reload();
    await waitForGame(page);
    await page.getByRole('button', { name: 'Pokračovat', exact: true }).click();
    await page.evaluate(() => {
      __freeze(true);
      __game.toggleMap(true);
    });
    await expect(styleBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(styleBtn).toHaveText('Mapa');

    // Přepnutí zpět na kreslenou mapu.
    await styleBtn.click();
    await expect(styleBtn).toHaveAttribute('aria-pressed', 'false');
    await expect(styleBtn).toHaveText('Letecky');
    expect(errors).toEqual([]);
  },
);

test('E125 – výpadek sítě pro ortofoto nezpůsobí chybu a mobilní ovládání (390 × 780) zůstane použitelné', async ({
  browser,
  baseURL,
}) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
  try {
    const page = await ctx.newPage();
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.route('**/detail/orthophoto/*.webp', (route) => route.abort('failed'));
    await page.goto(gameUrl(baseURL + '/?debug&quality=low&adapt=0&date=2026-11-09&hour=10'));
    await waitForGame(page);
    await page.getByRole('button', { name: 'Hrát', exact: true }).tap();

    await page.evaluate(() => {
      __freeze(true);
      __game.toggleMap(true);
    });

    const styleBtn = page.locator('#map-style');
    await expect(styleBtn).toBeVisible();
    const btnBox = await styleBtn.boundingBox();
    expect(btnBox.x + btnBox.width).toBeLessThanOrEqual(390);
    expect(btnBox.height).toBeGreaterThanOrEqual(42);

    await styleBtn.tap();
    await expect(styleBtn).toHaveAttribute('aria-pressed', 'true');
    await expect
      .poll(() =>
        page.evaluate(() => ({
          failed: __game.areaMap.aerial.failed.size,
          inflight: __game.areaMap.aerial.inflight.size,
        })),
      )
      .toEqual(expect.objectContaining({ inflight: 0 }));

    // Mapa zůstává čitelná a reaguje na oddálení bez jakékoliv chyby JS.
    await page.locator('#map-overview').tap();
    await expect(page.locator('#map-aerial-hint')).toBeVisible();
    const hintBox = await page.locator('#map-aerial-hint').boundingBox();
    expect(hintBox.x + hintBox.width).toBeLessThanOrEqual(390);
    expect(pageErrors).toEqual([]);
  } finally {
    await ctx.close();
  }
});

test('E125 – parametr ?mapaOrtofoto=0 ponechá kreslený podklad bez stahování bloků do 2D mapy', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  await page.goto(gameUrl('/?debug&quality=low&adapt=0&mapaOrtofoto=0&date=2026-11-09&hour=10'));
  await waitForGame(page);
  await page.getByRole('button', { name: 'Hrát', exact: true }).click();

  await page.evaluate(() => {
    __freeze(true);
    __game.toggleMap(true);
  });

  const styleBtn = page.locator('#map-style');
  await styleBtn.click();
  await expect(styleBtn).toHaveAttribute('aria-pressed', 'false');
  await expect(styleBtn).toHaveText('Letecky');
  await expect(page.locator('#map-aerial-hint')).toBeVisible();
  await expect(page.locator('#map-aerial-hint')).toContainText('vypnutý parametrem');
  const state = await page.evaluate(() => ({
    style: __game.mapStyle,
    active: __game.areaMap.lastAerialState.active,
    ownCache: __game.areaMap.aerial.cache.size,
  }));
  expect(state).toEqual({ style: 'vector', active: false, ownCache: 0 });
  expect(pageErrors).toEqual([]);
});
