// Přehraje v pevném pořadí jednorázové zvuky (nárazy, rozbíjení, klakson, dveře, šplouchnutí)
// tři metry vpravo od postavy a nahraje je.
// Použití: node tools/zvuky/zaznam_efektu.mjs [adresa] --output=data-raw/zvuky/efekty-po [--puvodni]
// Výstup: <output>.wav (mono, 16 bit), <output>.json (pořadí a časy) a <output>.jpg (spektrogram).
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { wavFile } from './wav.mjs';

const args = process.argv.slice(2);
const output = args.find((arg) => arg.startsWith('--output='))?.slice(9) ?? 'data-raw/zvuky/efekty';
const url = new URL(args.find((arg) => !arg.startsWith('--')) || 'http://127.0.0.1:4173/');
for (const [key, value] of Object.entries({ debug: '', seed: '1729', shadows: '0', quality: 'low' }))
  url.searchParams.set(key, value);

// [čas v s, metoda GameAudio, síla nebo materiál]
export const EFFECT_PLAN = [
  [0.5, 'crash', 3],
  [2.0, 'crash', 10],
  [3.5, 'crash', 20],
  [5.5, 'crash', 10],
  [7.0, 'metal', 8],
  [8.5, 'metal', 18],
  [10.0, 'glass', 10],
  [11.5, 'stone', 12],
  [13.0, 'ped', 5],
  [14.5, 'fall', 8],
  [16.0, 'splash', 1],
  [17.5, 'horn', 1],
  [19.0, 'horn', 1],
  [20.5, 'door', 1],
  [22.0, 'door', 1],
];
const SECONDS = 24;

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(url.href);
  await page.waitForFunction(() => window.__ready, null, { timeout: 180_000 });
  await page.getByRole('button', { name: 'Hrát', exact: true }).click();
  await page.waitForFunction(() => window.__game.audio.ctx?.state === 'running');
  await page.evaluate((original) => window.__game.audio.setRecorded(!original), args.includes('--puvodni'));
  await page.waitForFunction(() => {
    const audio = window.__game.audio;
    return !audio.recorded || audio.effectsReady || audio.effectSamples.failed;
  });
  const result = await page.evaluate(
    async ({ plan, seconds }) => {
      const game = window.__game,
        audio = game.audio,
        ctx = audio.ctx;
      window.__freeze(true);
      game.vehicles.spawnTimer = 100_000;
      game.peds.timer = 100_000;
      for (const car of [...game.vehicles.cars]) game.vehicles.remove(car);
      audio.resetWorld();
      const p = game.player;
      // Zdroj tři metry vpravo od pohledu kamery, aby zvuk nebyl tlumený jako vlastní auto.
      const source = () => ({ x: p.x + Math.cos(game.camYaw) * -3, y: p.y, z: p.z + Math.sin(game.camYaw) * 3 });
      const tap = ctx.createScriptProcessor(4096, 2, 1);
      const chunks = [];
      tap.onaudioprocess = (event) => {
        const left = event.inputBuffer.getChannelData(0),
          right = event.inputBuffer.getChannelData(1);
        const mono = new Float32Array(left.length);
        for (let i = 0; i < mono.length; i++) mono[i] = (left[i] + right[i]) / 2;
        chunks.push(mono);
      };
      const sink = ctx.createGain();
      sink.gain.value = 0;
      audio.master.connect(tap).connect(sink).connect(ctx.destination);
      const start = performance.now();
      const times = [];
      let next = 0;
      for (;;) {
        await new Promise((resolve) => setTimeout(resolve, 10));
        const t = (performance.now() - start) / 1000;
        if (t >= seconds) break;
        while (next < plan.length && plan[next][0] <= t) {
          const [, kind, value] = plan[next++];
          const before = performance.now();
          if (kind === 'crash') audio.crash(value, source());
          else if (kind === 'metal' || kind === 'glass' || kind === 'stone') audio.crash(value, source(), kind);
          else if (kind === 'ped') audio.crash(value, source(), 'body');
          else if (kind === 'fall') audio.crash(value, source(), 'fall');
          else audio[kind](source());
          times.push(performance.now() - before);
        }
        audio.timer = 0;
        audio.update(1 / 60);
      }
      tap.disconnect();
      const length = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
      const pcm = new Int16Array(length);
      let offset = 0;
      for (const chunk of chunks)
        for (let i = 0; i < chunk.length; i++) pcm[offset++] = Math.max(-1, Math.min(1, chunk[i])) * 32767;
      let binary = '';
      const bytes = new Uint8Array(pcm.buffer);
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      times.sort((a, b) => a - b);
      return {
        sampleRate: ctx.sampleRate,
        pcm: btoa(binary),
        recorded: audio.effectsReady,
        effectMs: { mean: times.reduce((a, b) => a + b, 0) / times.length, max: times.at(-1) },
      };
    },
    { plan: EFFECT_PLAN, seconds: SECONDS },
  );
  await mkdir(dirname(output), { recursive: true });
  const pcm = new Int16Array(new Uint8Array(Buffer.from(result.pcm, 'base64')).buffer);
  await writeFile(output + '.wav', wavFile(pcm, result.sampleRate));
  execFileSync('ffmpeg', [
    '-y',
    '-loglevel',
    'error',
    '-i',
    output + '.wav',
    '-lavfi',
    'showspectrumpic=s=1200x400:legend=1:scale=log:stop=12000',
    '-q:v',
    '4',
    output + '.jpg',
  ]);
  const report = { url: url.href, recorded: result.recorded, effectMs: result.effectMs, plan: EFFECT_PLAN, errors };
  await writeFile(output + '.json', JSON.stringify(report, null, 1));
  console.log(JSON.stringify({ ...report, plan: undefined }, null, 1));
} finally {
  await browser.close();
}
