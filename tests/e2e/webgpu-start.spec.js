import { waitForGame } from './ready.js';
import { expect, test } from '@playwright/test';
import { gameUrl } from './game-url.js';

test('E15 – hra ve výchozím nastavení spustí WebGPU', { tag: '@webgpu' }, async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (['warning', 'error'].includes(message.type())) errors.push(message.text());
  });
  await page.goto(gameUrl('/?debug&adapt=0&date=2026-11-17&hour=10'));
  await waitForGame(page);
  expect(await page.evaluate(() => window.__game.renderer.backend.isWebGPUBackend)).toBe(true);
  await page.getByRole('button', { name: 'O hře', exact: true }).click();
  await expect(page.locator('#panel-about')).toContainText('Aktuální vykreslování: WebGPU');
  await page.getByRole('button', { name: 'Hrát', exact: true }).click();
  await page.waitForFunction(() => window.__perf.summary().frames >= 4);
  await page.keyboard.press('F9');
  await expect(page.getByRole('textbox', { name: 'Výsledky měření výkonu' })).toHaveValue(/Vykreslování WebGPU/);
  if (await page.evaluate(() => window.__game.renderer.backend.device.features.has('timestamp-query'))) {
    await page.waitForFunction(() => window.__perf.summary().gpuSamples > 0);
  }
  expect(errors).toEqual([]);
});
