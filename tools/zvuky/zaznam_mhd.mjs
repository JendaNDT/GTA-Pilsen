// Nahraje zvuk tramvaje, trolejbusu a autobusu v pevném postupu: stání, rozjezd, jízda
// kolem 40 km/h, brzdění, dveře, zvonek nebo klakson. Vůz stojí 8 m vedle postavy.
// Použití: node tools/zvuky/zaznam_mhd.mjs [adresa] --output=data-raw/zvuky/mhd-po [--puvodni]
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { wavFile } from './wav.mjs';

const args = process.argv.slice(2);
const output = args.find((arg) => arg.startsWith('--output='))?.slice(9) ?? 'data-raw/zvuky/mhd';
const url = new URL(args.find((arg) => !arg.startsWith('--')) || 'http://127.0.0.1:4173/');
for (const [key, value] of Object.entries({ debug: '', seed: '1729', shadows: '0', quality: 'low' }))
  url.searchParams.set(key, value);

export const TYPES = ['tram', 'trolleybus', 'bus'];
export const SEGMENT = 11;
// Rychlost vozu v m/s podle času v úseku jednoho vozu.
export function transitSpeed(t) {
  if (t < 1) return 0;
  if (t < 4) return ((t - 1) / 3) * 11;
  if (t < 6) return 11;
  if (t < 8) return ((8 - t) / 2) * 11;
  return 0;
}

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
    return !audio.recorded || ((audio.transitReady ?? true) && audio.effectsReady) || audio.effectSamples.failed;
  });
  const result = await page.evaluate(
    async ({ types, segment, speedSource }) => {
      const speedAt = new Function(`return ${speedSource}`)();
      const game = window.__game,
        audio = game.audio,
        ctx = audio.ctx;
      window.__freeze(true);
      game.vehicles.spawnTimer = 100_000;
      game.peds.timer = 100_000;
      for (const car of [...game.vehicles.cars]) game.vehicles.remove(car);
      for (const v of [...game.transit.vehicles]) game.transit._dispose(v);
      game.transit.vehicles = [];
      audio.resetWorld();
      const p = game.player;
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
      let current = null;
      for (;;) {
        await new Promise((resolve) => setTimeout(resolve, 10));
        const t = (performance.now() - start) / 1000;
        const index = Math.floor(t / segment);
        if (index >= types.length) break;
        const local = t - index * segment;
        if (!current || current.route.type !== types[index]) {
          if (current) audio.remove(current);
          const type = types[index];
          current = {
            x: p.x + Math.cos(game.camYaw) * -8,
            y: p.y,
            z: p.z + Math.sin(game.camYaw) * 8,
            v: 0,
            visible: true,
            isTram: type === 'tram',
            isTatra: type === 'tram',
            doorsOpen: false,
            route: { type },
            events: {},
          };
          game.transit.vehicles = [current];
        }
        current.v = speedAt(local);
        const once = (name, call) => {
          if (current.events[name]) return;
          current.events[name] = true;
          call();
        };
        if (local >= 8.2) once('open', () => ((current.doorsOpen = true), audio.transitDoors(current, true)));
        if (local >= 9.4) once('close', () => ((current.doorsOpen = false), audio.transitDoors(current, false)));
        if (local >= 10) once('signal', () => (current.isTram ? audio.bell(current) : audio.horn(current)));
        const before = performance.now();
        audio.timer = 0;
        audio.update(1 / 60);
        times.push(performance.now() - before);
      }
      if (current) audio.remove(current);
      game.transit.vehicles = [];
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
        recorded: Boolean(audio.transitReady),
        updateMs: {
          mean: times.reduce((a, b) => a + b, 0) / times.length,
          p95: times[Math.floor(times.length * 0.95)],
        },
      };
    },
    { types: TYPES, segment: SEGMENT, speedSource: transitSpeed.toString() },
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
    'showspectrumpic=s=1200x400:legend=1:scale=log:stop=8000',
    '-q:v',
    '4',
    output + '.jpg',
  ]);
  const report = { url: url.href, recorded: result.recorded, updateMs: result.updateMs, errors };
  await writeFile(output + '.json', JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report, null, 1));
} finally {
  await browser.close();
}
