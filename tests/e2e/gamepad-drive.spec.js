import { expect, test } from '@playwright/test';
import { gameUrl } from './game-url.js';
import { installPad, PAD, samplePad, tapPad } from './gamepad-input.js';

test('ovladač obslouží chůzi, kameru a auto a odpojení pustí plyn', { tag: '@zaklad' }, async ({ page }) => {
  await installPad(page);
  await page.goto(gameUrl('/?debug&quality=low&adapt=0&seed=1729'));
  await page.waitForFunction(() => window.__ready);
  await page.getByRole('button', { name: 'Hrát', exact: true }).click();

  await tapPad(page, PAD.north);
  await expect.poll(() => page.evaluate(() => window.__game.camInfo.heading)).toBe(Math.PI);
  const position = await page.evaluate(() => window.__game.player.z);
  await samplePad(page, { axes: [0, -0.75, 0, 0] });
  await expect.poll(() => page.evaluate(() => window.__game.player.z)).toBeLessThan(position - 0.55);
  const zoom = await page.evaluate(() => window.__game.overheadZoom);
  await samplePad(page, { mask: PAD.rightBumper });
  await expect.poll(() => page.evaluate(() => window.__game.overheadZoom)).toBeLessThan(zoom - 0.035);
  await samplePad(page);
  await tapPad(page, PAD.north);
  const yaw = await page.evaluate(() => window.__game.camYaw);
  await samplePad(page, { axes: [0, 0, 0.6, 0] });
  await expect.poll(() => page.evaluate((before) => Math.abs(window.__game.camYaw - before), yaw)).toBeGreaterThan(0.1);
  await samplePad(page);
  await tapPad(page, PAD.rightStick);

  await page.evaluate(() => {
    const g = window.__game,
      p = g.player,
      c = p.lastCar;
    c.place(p.x + 1.8, p.z, p.yaw, p.y);
    c.mode = 'parked';
  });
  await tapPad(page, PAD.south);
  await expect.poll(() => page.evaluate(() => window.__game.mode)).toBe('car');
  await page.evaluate(() => {
    const g = window.__game;
    window.__drivePad = [];
    const drive = g.driver.drive.bind(g.driver);
    g.driver.drive = (dt, throttle, ...args) => {
      window.__drivePad.push(throttle);
      return drive(dt, throttle, ...args);
    };
  });
  await samplePad(page, { rt: 0.6 });
  await expect.poll(() => page.evaluate(() => window.__drivePad.at(-1))).toBeCloseTo((0.6 - 0.05) / 0.95);
  await samplePad(page, { lt: 0.4 });
  await expect.poll(() => page.evaluate(() => window.__drivePad.at(-1))).toBeCloseTo(-(0.4 - 0.05) / 0.95);
  await samplePad(page, { rt: 1 });
  await expect.poll(() => page.evaluate(() => window.__drivePad.at(-1))).toBe(1);
  await samplePad(page, { connected: false });
  await expect.poll(() => page.evaluate(() => window.__drivePad.at(-1))).toBe(0);
  await page.keyboard.down('KeyW');
  await expect.poll(() => page.evaluate(() => window.__drivePad.at(-1))).toBe(1);
  await page.keyboard.up('KeyW');
  await samplePad(page);
  await tapPad(page, PAD.south);
  await expect.poll(() => page.evaluate(() => window.__game.mode)).toBe('foot');
});
