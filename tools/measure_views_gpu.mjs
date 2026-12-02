// Čas vykreslení pevných pohledů na grafické kartě (WebGPU, časové značky ve frontě jako
// src/game/frame-profiler.js). Porovná několik sestavení hry; verze se v kolech střídají.
// Na počítači s grafickou kartou, například:
//   node tools/measure_views_gpu.mjs pred=http://localhost:4181/ po=http://localhost:4182/
//     --pohledy=tools/ground-views.json --jen=sady-pesina,klabava-pesina --kanal=chrome
// Volby: --kvalita=high (předvolba), --kola=2, --kanal=chrome (nainstalovaný Google Chrome,
// bez volby Chromium z Playwrightu). Obnovovací frekvence displeje čas neovlivní.
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { openReferenceGame, renderReferenceView } from './reference_views.mjs';

const args = process.argv.slice(2);
const option = (name, fallback) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
const versions = args.filter((a) => !a.startsWith('--')).map((a) => a.split(/=(.*)/s).slice(0, 2));
if (!versions.length) throw new Error('Zadej aspoň jedno sestavení: jmeno=adresa.');
const file = JSON.parse(await readFile(option('pohledy', 'tools/ground-views.json'), 'utf8'));
const only = option('jen', '')?.split(',').filter(Boolean);
const views = file.views.filter((v) => !only.length || only.includes(v.id));
const quality = option('kvalita', 'high');
const rounds = Number(option('kola', '2'));
const channel = option('kanal', undefined);

/** Medián času grafické karty pro vykreslení pohledu (ms), 50 měření po 10 zahřívacích. */
function gpuMedian(view) {
  const g = window.__game,
    device = g.renderer.backend.device;
  if (!device.features.has('timestamp-query')) throw new Error('Karta neumí časové značky.');
  const queries = device.createQuerySet({ type: 'timestamp', count: 2 });
  const stamps = device.createBuffer({ size: 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
  const result = device.createBuffer({ size: 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const target = device
    .createTexture({ size: [1, 1], format: 'rgba8unorm', usage: GPUTextureUsage.RENDER_ATTACHMENT })
    .createView();
  const marker = (index) => {
    const encoder = device.createCommandEncoder();
    encoder
      .beginRenderPass({
        colorAttachments: [{ view: target, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 1] }],
        timestampWrites: { querySet: queries, endOfPassWriteIndex: index },
      })
      .end();
    if (index === 1) {
      encoder.resolveQuerySet(queries, 0, 2, stamps, 0);
      encoder.copyBufferToBuffer(stamps, 0, result, 0, 16);
    }
    device.queue.submit([encoder.finish()]);
  };
  return (async () => {
    const times = [];
    for (let i = 0; i < 60; i++) {
      window.__view(...view.camera, ...view.target);
      await device.queue.onSubmittedWorkDone();
      marker(0);
      g.render();
      marker(1);
      await result.mapAsync(GPUMapMode.READ);
      const [first, last] = new BigUint64Array(result.getMappedRange());
      const value = Number(last - first) / 1e6;
      result.unmap();
      if (i >= 10 && value > 0) times.push(value);
    }
    times.sort((a, b) => a - b);
    return times[times.length >> 1];
  })();
}

const browser = await chromium.launch({ channel, headless: false });
const results = {};
try {
  for (let round = 0; round < rounds; round++) {
    for (const [name, address] of round % 2 ? [...versions].reverse() : versions) {
      const page = await browser.newPage({ viewport: file.viewport, deviceScaleFactor: 1 });
      page.setDefaultTimeout(300_000);
      const url = new URL(address);
      url.searchParams.set('weather', 'clear');
      url.searchParams.set('quality', quality);
      await openReferenceGame(page, url.href, file.date);
      for (const view of views) {
        await renderReferenceView(page, view, file.date);
        const ms = await page.evaluate(gpuMedian, view);
        ((results[view.id] ??= {})[name] ??= []).push(ms);
        console.log(`kolo ${round + 1} · ${name} · ${view.id}: ${ms.toFixed(2)} ms`);
      }
      await page.close();
    }
  }
} finally {
  await browser.close();
}
for (const [id, byVersion] of Object.entries(results)) {
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
  const base = mean(Object.values(byVersion)[0]);
  const cells = Object.entries(byVersion).map(
    ([name, list]) => `${name} ${mean(list).toFixed(2)} ms (${((100 * mean(list)) / base - 100).toFixed(1)} %)`,
  );
  console.log(`${id}: ${cells.join(' · ')}`);
}
