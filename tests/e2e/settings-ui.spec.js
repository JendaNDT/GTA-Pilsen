import { expect, test } from '@playwright/test';
import { gameUrl } from './game-url.js';
import { waitForGame } from './ready.js';

test('obnovení stránky zachová všechny volby v nastavení', async ({ page }, info) => {
  test.setTimeout(Math.max(info.timeout, process.env.CI ? 600_000 : 180_000));
  await page.goto(gameUrl('/?debug&view=300&adapt=0', { weather: null }));
  await waitForGame(page);
  await page.locator('#btn-settings').click();
  const expected = new Map();
  // Zkouška běží s adapt=0. Ukládání této volby se ověřuje samostatně v resolution-ui.spec.js.
  await expect(page.getByLabel('Dynamické rozlišení')).toBeDisabled();
  await expect(page.getByLabel('Dynamické rozlišení')).not.toBeChecked();
  for (const control of await page.locator('#panel-settings input[type=checkbox]:not(#adaptive-resolution)').all()) {
    const id = await control.getAttribute('id');
    await expect(control).toBeEnabled();
    const next = !(await control.isChecked());
    await control.setChecked(next);
    expected.set(id, next);
  }
  const selects = ['steering', 'graphics-quality', 'weather-mode'];
  for (const id of selects) {
    const control = page.locator('#' + id);
    const current = await control.inputValue();
    const next =
      id === 'graphics-quality'
        ? 'low'
        : await control
            .locator('option')
            .evaluateAll((options, previous) => options.find((option) => option.value !== previous).value, current);
    await control.selectOption(next);
    if (id === 'graphics-quality') await page.waitForFunction(() => !window.__game.graphicsBusy);
    await expect(control).toBeEnabled();
    expected.set(id, next);
  }
  await page.locator('#game-time').fill('13:25');
  await page.locator('#clock-settings button[type=submit]').click();
  await page.reload();
  await waitForGame(page);
  await page.locator('#btn-settings').click();
  for (const [id, value] of expected) {
    const control = page.locator('#' + id);
    if (typeof value === 'boolean') await expect(control).toBeChecked({ checked: value });
    else await expect(control).toHaveValue(value);
  }
  await expect(page.locator('#game-time')).toHaveValue('13:25');
});
