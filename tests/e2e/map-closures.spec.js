import { expect, test } from '@playwright/test';
import { gameUrl } from './game-url.js';
import { waitForGame } from './ready.js';

test('značení uzavírek zachová dvě barvy a správnou šířku při opakované kresbě a změně měřítka', async ({ page }) => {
  await page.goto(gameUrl('/?debug&quality=low'));
  await waitForGame(page);
  const sample = await page.evaluate(() => {
    const hud = window.__game.hud;
    let rows = [
      [40, 46, 1, 0, 3],
      [75, 55, 0, 1, 24],
    ];
    const view = Object.create(hud);
    view.world = { roadClosures: rows };
    view.closurePixel = null;
    const canvas = () => {
      const el = document.createElement('canvas');
      el.width = el.height = 120;
      return el.getContext('2d', { willReadFrequently: true });
    };
    const actual = canvas(),
      expected = canvas();
    let lastPath;
    return [1, 1, 2, 0.75, 0.75].map((scale, i) => {
      if (i === 4) {
        rows = [[55, 35, 0, 1, 14]];
        view.world.roadClosures = rows;
      }
      for (const ctx of [actual, expected]) ctx.clearRect(0, 0, 120, 120);
      view._drawClosures(actual, scale);
      expected.beginPath();
      for (const [x, z, dx, dz, width] of rows) {
        const widthHalf = Math.max(width / 2 + 1, 3.4 * scale);
        expected.moveTo(x - dz * widthHalf, z + dx * widthHalf);
        expected.lineTo(x + dz * widthHalf, z - dx * widthHalf);
      }
      expected.lineCap = 'round';
      for (const [width, color] of [
        [4.4, '#161b20'],
        [2.1, '#ff625b'],
      ]) {
        expected.lineWidth = width * scale;
        expected.strokeStyle = color;
        expected.stroke();
      }
      const reference = expected.getImageData(0, 0, 120, 120).data;
      const result = {
        equal: actual.getImageData(0, 0, 120, 120).data.every((x, i) => x === reference[i]),
        reused: lastPath === view.closurePath,
      };
      lastPath = view.closurePath;
      return result;
    });
  });
  expect(sample.map((s) => s.equal)).toEqual([true, true, true, true, true]);
  expect(sample.map((s) => s.reused)).toEqual([false, true, false, false, false]);
});
