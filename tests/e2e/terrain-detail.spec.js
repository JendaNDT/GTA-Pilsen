import { expect, test } from '@playwright/test';
import { gameUrl } from './game-url.js';

// E106: vysoká a ultra mají plné prolnutí vrstev, střední jen posun hranic; shader se musí sestavit ve všech.
for (const quality of ['low', 'medium', 'high', 'ultra']) {
  test('E23 – blízký terén v předvolbě ' + quality + ' @webgpu', async ({ page }) => {
    const errors = [],
      maps = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (msg) => {
      if (/(shader.*error|error.*shader|validation error|invalid shader module)/i.test(msg.text()))
        errors.push(msg.text());
    });
    page.on('response', (response) => {
      if (response.url().includes('/textures/terrain/'))
        maps.push([new URL(response.url()).pathname.split('/').pop(), response.status()]);
    });
    // Pevné datum a hodina: noc, mlha a srážky podle dne mění, které efekty se vykreslí a jejichž chyby zkouška hlídá.
    await page.goto(gameUrl('/?debug&adapt=0&quality=' + quality + '&view=350&date=2026-11-09&hour=10'));
    await page.waitForFunction(() => window.__ready);
    const sample = await page.evaluate(async () => {
      const g = __game,
        w = g.world;
      __freeze(true);
      let chosen;
      for (const tile of g.chunks.chunks.values()) {
        const mask = tile.terrainMat?.terrainClasses;
        if (!mask) continue;
        const { width, data } = mask.image;
        const i = data.findIndex((v) => v > 0);
        if (i < 0) continue;
        const x = tile.cx - 128 + (((i % width) + 0.5) * 256) / width;
        const z = tile.cz - 128 + ((Math.floor(i / width) + 0.5) * 256) / width;
        chosen = { x, z, normal: !!tile.terrainMat.normalNode, layer: data[i] };
        break;
      }
      if (chosen) {
        const { x, z } = chosen,
          y = w.heightAt(x, z);
        __view(x, y + 1.8, z + 3, x, y, z);
        g.render();
        await g.renderer.backend.device?.queue.onSubmittedWorkDone();
      }
      return chosen ?? null;
    });
    if (quality === 'low') {
      expect(sample).toBeNull();
      expect(maps).toEqual([]);
    } else {
      expect(sample?.normal).toBe(true);
      expect(sample.layer).toBeGreaterThanOrEqual(1);
      await expect.poll(() => maps.length).toBe(2);
      expect(maps.sort()).toEqual([
        ['barva.webp', 200],
        ['normaly.webp', 200],
      ]);
    }
    expect(errors).toEqual([]);
  });
}

/**
 * Vykreslí pohled shora na pěšinu ve Smetanových sadech (osa sever–jih u x = −233,4) a vrátí
 * jas řádků obrazu. Kamera je 4,8 m nad pěšinou, okraj pěšiny tak leží asi 5 m od ní.
 */
async function pathEdgeRows(page, extra) {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (msg) => {
    if (/(shader.*error|error.*shader|validation error|invalid shader module)/i.test(msg.text()))
      errors.push(msg.text());
  });
  await page.setViewportSize({ width: 480, height: 320 });
  await page.goto(
    gameUrl('/?debug&adapt=0&exposure=0&quality=high&view=350&date=2026-06-17&hour=11&seed=1729' + extra),
  );
  await page.waitForFunction(() => window.__ready);
  const result = await page.evaluate(async () => {
    const g = window.__game,
      w = g.world;
    window.__freeze(true);
    g.player.place(-203.5, 299.5);
    for (let i = 0; i < 4000 && (g.chunks.update(-233.4, 269.5, 400, 40, 10) || g.chunks.pending); i++)
      await new Promise((resolve) => setTimeout(resolve, 0));
    g.weather.update = () => {};
    Object.assign(g.weather, { snow: 0, wet: 0 });
    g.updateWeather();
    const y = w.heightAt(-233.4, 269.5);
    window.__view(-233.4, y + 4.8, 269.5, -233.4, y, 269.51);
    const renderer = g.renderer,
      { width, height } = renderer.domElement;
    const Target = g.postfx.scenePass.renderTarget.constructor;
    const output = new Target(width, height);
    renderer.setRenderTarget(output);
    g.render();
    const pixels = await renderer.readRenderTargetPixelsAsync(output, 0, 0, width, height);
    renderer.setRenderTarget(null);
    output.dispose();
    const luma = [];
    for (let k = 0; k < width * height; k++)
      luma.push(0.2126 * pixels[4 * k] + 0.7152 * pixels[4 * k + 1] + 0.0722 * pixels[4 * k + 2]);
    const tile = g.chunks.chunks.get(w.chunkIndex(-233.4, 269.5));
    return { width, height, luma, field: Boolean(tile.terrainMat.pathField) };
  });
  return { ...result, errors };
}

/**
 * Jaký díl přechodu jasu z trávníku na pěšinu proběhne na 4 bodech obrazu (medián řádků).
 * Ostrá hrana zvládne většinu přechodu na pár bodech; zbytek patří sešlapanému okraji (0,3 m),
 * který je pozvolný záměrně. Rozmazaný okraj rozloží přechod na desítky bodů. Řádek je průměr
 * pěti sousedních, aby zrno povrchu nerušilo; stín lampy v dolní části obrazu se vynechá.
 */
function edgeShare({ width, height, luma }) {
  const median = (values) => values.sort((a, b) => a - b)[values.length >> 1];
  const shares = [];
  for (let y = Math.floor(height * 0.15); y < height * 0.55; y++) {
    const row = Array.from({ length: width }, (_, x) => {
      let sum = 0;
      for (let k = -2; k <= 2; k++) sum += luma[(y + k) * width + x];
      return sum / 5;
    });
    // Trávník u levého okraje obrazu, pěšina uprostřed.
    const lawn = median(row.slice(Math.floor(width * 0.02), Math.floor(width * 0.1)));
    const path = median(row.slice(Math.floor(width * 0.46), Math.floor(width * 0.54)));
    const span = path - lawn;
    if (Math.abs(span) < 6) continue;
    let step = 0;
    for (let x = Math.floor(width * 0.1); x + 4 < width * 0.46; x++)
      step = Math.max(step, (row[x + 4] - row[x]) / span);
    shares.push(step);
  }
  return { share: shares.length ? median(shares) : 0, rows: shares.length };
}

test('E109 – ostrý okraj pěšiny ve Smetanových sadech, s ?pesiny=0 rozmazaný @webgpu', async ({ page }) => {
  const sharp = await pathEdgeRows(page, '');
  expect(sharp.field).toBe(true);
  const after = edgeShare(sharp);
  const soft = await pathEdgeRows(page, '&pesiny=0');
  expect(soft.field).toBe(false);
  const before = edgeShare(soft);
  console.log(
    `na 4 bodech proběhne ${Math.round(after.share * 100)} % přechodu (${after.rows} řádků), ` +
      `s ?pesiny=0 ${Math.round(before.share * 100)} % (${before.rows} řádků)`,
  );
  expect(after.rows).toBeGreaterThan(20);
  expect(after.share).toBeGreaterThanOrEqual(0.8);
  expect(before.share).toBeLessThan(after.share / 2);
  expect([...sharp.errors, ...soft.errors]).toEqual([]);
});
