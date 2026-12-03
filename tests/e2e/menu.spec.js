import { test, expect } from '@playwright/test';
import { gameUrl } from './game-url.js';
import { openPause, selectGarage, waitForGame } from './ready.js';

async function start(page) {
  await page.goto(gameUrl('/?debug&quality=low&view=300&adapt=0&hour=10'));
  await waitForGame(page);
}

test('úvod, pauza za volantem, pojmenovaný cíl a návrat klávesou Esc', { tag: '@zaklad' }, async ({ page }) => {
  await start(page);
  await expect(page.locator('#btn-play')).toHaveText('Hrát');
  await expect(page.locator('#btn-map')).toBeHidden();
  await expect(page.locator('#btn-reset')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeVisible();
  await page.locator('#btn-play').click();
  await page.evaluate(() => {
    const g = __game,
      car = g.player.lastCar;
    g.player.place(car.x + 2, car.z);
    g.doAction();
  });
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu-title')).toHaveText('Pauza');
  const snapshot = () => page.evaluate(() => [__game.clock.now, __game.focus.x, __game.focus.z, __game.mode]);
  const frozen = await snapshot();
  expect(frozen[3]).toBe('car');
  await page.locator('#btn-settings').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#btn-settings')).toBeFocused();
  await page.locator('#btn-map').click();
  await page.getByRole('searchbox').fill('Dřevěná lávka přes Strouhu');
  await page.getByRole('button', { name: 'Dřevěná lávka přes Strouhu' }).click();
  await page.locator('#map-go').click();
  await expect(page.locator('#menu-objective')).toContainText('Dřevěná lávka přes Strouhu');
  expect(await snapshot()).toEqual(frozen);
  await page.locator('#btn-map').click();
  await page.keyboard.press('Escape');
  await expect(page.locator('#btn-map')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('#hud')).toBeVisible();
  expect(await page.evaluate(() => __game.paused)).toBe(false);
});

test('dotykem z rozvozu na mapu a zpátky, uložená poloha po obnovení', { tag: '@zaklad' }, async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 780, height: 390 }, hasTouch: true, isMobile: true });
  try {
    const page = await context.newPage();
    await start(page);
    await openPause(page);
    await page.locator('#btn-jobs').tap();
    await page.locator('[data-job="car"]').tap();
    await page.locator('#btn-menu').tap();
    await expect(page.locator('#menu-objective')).toContainText('Dhaba Beas');
    await page.locator('#btn-map').tap();
    await page.locator('#bigmap-close').tap();
    await expect(page.locator('#menu-title')).toHaveText('Pauza');
    await page.locator('#btn-play').tap();
    await expect(page.locator('#hud')).toBeVisible();
    await page.reload();
    await waitForGame(page);
    await expect(page.locator('#btn-play')).toHaveText('Pokračovat');
    await expect(page.locator('#menu-location')).toContainText('Poslední poloha');
    await expect(page.locator('#menu-objective')).toBeHidden();
  } finally {
    await context.close();
  }
});

test('položky všech podnabídek mají čitelný text a vejdou se do telefonu', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await start(page);
  // Kontrast počítáme z barev skutečných prvků včetně nativních tlačítek prohlížeče.
  const unreadableButtons = (scope) =>
    scope.locator('button:visible').evaluateAll((buttons) => {
      function light(css) {
        const channels = css
          .match(/[\d.]+/g)
          .slice(0, 3)
          .map((value) => {
            const s = Number(value) / 255;
            return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
          });
        return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
      }
      return buttons
        .filter((button) => {
          const style = getComputedStyle(button);
          const fg = light(style.color),
            bg = light(style.backgroundColor);
          return (
            (Math.max(fg, bg) + 0.05) / (Math.min(fg, bg) + 0.05) < 4.5 ||
            button.scrollWidth > button.clientWidth + 1 ||
            parseFloat(style.fontSize) < 16
          );
        })
        .map((button) => button.textContent.trim());
    });
  const menu = page.locator('#menu'),
    card = page.locator('#menu-card'),
    sheet = page.locator('#menu-sheet');
  for (const viewport of [
    { width: 320, height: 568 },
    { width: 780, height: 360 },
  ]) {
    await page.setViewportSize(viewport);
    expect(await unreadableButtons(menu)).toEqual([]);
    await openPause(page);
    for (const section of ['settings', 'jobs', 'shifts', 'help', 'about', 'save']) {
      if (section === 'shifts') await page.locator('#btn-jobs').click();
      const trigger = page.locator('#btn-' + section);
      await trigger.click();
      await expect(page.locator('#panel-' + section)).toBeVisible();
      expect(await unreadableButtons(sheet)).toEqual([]);
      if (section === 'shifts') {
        const select = page.locator('#shift-offer');
        const option = select.locator('option').last();
        await select.selectOption(await option.getAttribute('value'));
        const [from, to] = (await option.textContent()).split(' · ')[1].split(' → ');
        await expect(page.locator('#shift-direction')).toContainText(from + ' · konec směny ' + to);
      }
      for (const box of [card, sheet]) {
        expect(await box.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
      }
      const last = page
        .locator('#panel-' + section)
        .locator('button:visible,input:visible,a:visible,td:visible,p:visible')
        .last();
      await last.scrollIntoViewIfNeeded();
      await expect(last).toBeInViewport();
      expect((await last.boundingBox()).y).toBeLessThan((await page.locator('#credits').boundingBox()).y);
      await page.locator('#menu-back').click();
      await expect(trigger).toBeFocused();
      if (section === 'shifts') await page.keyboard.press('Escape');
    }
  }
  await page.locator('#btn-photo').click();
  await expect(page.locator('#photo-controls')).toBeVisible();
  expect(await unreadableButtons(page.locator('#photo-controls'))).toEqual([]);
});

test('úvod má čtyři volby a řízení MHD je dostupné v zakázkách', async ({ page }) => {
  await start(page);
  await expect(page.locator('#menu-buttons button:visible')).toHaveText(['Hrát', 'Nastavení', 'Ovládání', 'O hře']);
  await openPause(page);
  await expect(page.getByRole('button', { name: 'Svézt se MHD' })).toHaveCount(0);
  await expect(page.locator('#btn-garage')).toBeHidden();
  await page.locator('#btn-jobs').click();
  await page.getByRole('button', { name: 'Řídit linku MHD' }).click();
  await expect(page.locator('#shift-offer')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#btn-shifts')).toBeFocused();
});

test('garáž na mapě nabízí navigaci z města a po příchodu otevře servis', async ({ page }) => {
  await start(page);
  await selectGarage(page);
  await expect(page.locator('#btn-garage')).toBeHidden();
  await page.locator('#map-go').click();
  const target = await page.evaluate(() => __game.jobs.waypoint);
  expect(target.name).toBe('Garáž u hlavního nádraží');
  await page.locator('#btn-play').click();
  await page.evaluate(({ x, z }) => __game.player.place(x, z), target);
  await page.keyboard.press('m');
  await page.getByRole('searchbox').fill(target.name);
  await page.getByRole('button', { name: target.name, exact: true }).click();
  await page.getByRole('button', { name: 'Otevřít garáž' }).click();
  await expect(page.locator('#panel-garage')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#btn-map')).toBeFocused();
});
