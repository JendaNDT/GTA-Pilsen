// Nahraje 20 s jízdy hráče se stálým postupem a změří práci zvuku na snímek.
// Použití: node tools/zvuky/zaznam_jizdy.mjs [adresa] --output=data-raw/zvuky/zaznam-po [--puvodni]
// Výstup: <output>.wav (mono, 16 bit), <output>.json (měření) a <output>.jpg (spektrogram).
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { wavFile } from './wav.mjs';

const args = process.argv.slice(2);
const output = args.find((arg) => arg.startsWith('--output='))?.slice(9) ?? 'data-raw/zvuky/zaznam';
const url = new URL(args.find((arg) => !arg.startsWith('--')) || 'http://127.0.0.1:4173/');
url.searchParams.set('debug', '');
url.searchParams.set('seed', '1729');
url.searchParams.set('shadows', '0');
if (!url.searchParams.has('quality')) url.searchParams.set('quality', 'low');
if (!url.searchParams.has('hour')) url.searchParams.set('hour', '10');
if (!url.searchParams.has('date')) url.searchParams.set('date', '2026-11-17');

// Pevný postup jízdy v sekundách skutečného času: [začátek, plyn, řízení, ruční brzda].
export const DRIVE_PLAN = [
  [0, 0, 0, false], // volnoběh
  [1.5, 1, null, false], // rozjezd a řazení
  [11, -1, null, false], // prudké brzdění
  [13.5, 1, null, false], // znovu plyn
  [16, 0.6, 1, true], // smyk s ruční brzdou
  [18.5, 0, 0, false], // dojezd
];
const SECONDS = 20;

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH });
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(url.href);
  await page.waitForFunction(() => window.__ready, null, { timeout: 180_000 });
  await page.getByRole('button', { name: 'Hrát', exact: true }).click();
  await page.waitForFunction(() => window.__game.audio.ctx?.state === 'running');
  // Nahrávky aut se stahují až po stisku Hrát. Volba --puvodni nahraje syntetické zvuky.
  await page.evaluate((original) => window.__game.audio.setRecorded(!original), args.includes('--puvodni'));
  await page.waitForFunction(() => {
    const audio = window.__game.audio;
    return !audio.recorded || audio.samplesReady || audio.carSamples.failed;
  });
  await page.evaluate(async () => {
    const game = window.__game,
      world = game.world;
    window.__freeze(true);
    const road = world.nearestRoad(90, 530, 120, 13, 0, {});
    const car = game.player.lastCar;
    car.place(road.x - road.dz * 1.8, road.z + road.dx * 1.8, Math.atan2(road.dx, road.dz));
    game._enterCar(car);
    const focus = game.focus;
    for (let i = 0; i < 400; i++) {
      const built = game.chunks.update(focus.x, focus.z, game.camera.far / 1.35, 40, focus.y);
      if (!built && !game.chunks.pending && !game.world.structures?.loading) break;
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    window.__setInput(0, 0);
    window.__step(1 / 60);
  });
  const result = await page.evaluate(
    async ({ plan, seconds }) => {
      const game = window.__game,
        audio = game.audio,
        ctx = audio.ctx;
      // Měření práce zvuku: doba jednoho volání GameAudio.update().
      const times = [];
      const update = audio.update;
      audio.update = function (dt) {
        const start = performance.now();
        update.call(this, dt);
        times.push(performance.now() - start);
      };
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
      const ahead = {};
      const trace = [];
      const start = performance.now();
      let handbrake = false,
        simulated = 0;
      // Vykreslování zůstává zastavené. Simulace dohání skutečný čas po krocích 1/60 s,
      // aby zvuk běžel stejně rychle jako na rychlém počítači.
      for (;;) {
        await new Promise((resolve) => setTimeout(resolve, 8));
        const t = (performance.now() - start) / 1000;
        if (t >= seconds) break;
        const step = plan.findLast((entry) => entry[0] <= t);
        const focus = game.focus;
        let steer = step[2];
        if (steer === null) {
          const rd = game.world.nearestRoad(
            focus.x + Math.sin(focus.yaw) * 7,
            focus.z + Math.cos(focus.yaw) * 7,
            8,
            13,
            0,
            ahead,
          );
          steer = 0;
          if (rd) {
            const yaw = Math.atan2(rd.x - rd.dz * 1.3 - focus.x, rd.z + rd.dx * 1.3 - focus.z);
            const angle = Math.atan2(Math.sin(focus.yaw - yaw), Math.cos(focus.yaw - yaw));
            steer = Math.max(-0.48, Math.min(0.48, angle * 1.5));
          }
        }
        window.__setInput(steer, step[1]);
        if (step[3] !== handbrake) {
          handbrake = step[3];
          window.dispatchEvent(new KeyboardEvent(handbrake ? 'keydown' : 'keyup', { code: 'Space', key: ' ' }));
        }
        // Řazení a otáčky se čtou z vozu, který hráč řídí.
        for (let i = 0; i < 6 && simulated < t; i++, simulated += 1 / 60) game.update(1 / 60);
        trace.push([+t.toFixed(2), Math.round(focus.rpm ?? 0), focus.gear ?? 0, +Math.abs(focus.speed).toFixed(1)]);
      }
      window.__setInput(0, 0);
      window.__freeze(false);
      audio.update = update;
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
      const mean = times.reduce((sum, value) => sum + value, 0) / times.length;
      return {
        sampleRate: ctx.sampleRate,
        pcm: btoa(binary),
        trace,
        audioUpdate: {
          calls: times.length,
          meanMs: +mean.toFixed(4),
          p95Ms: +times[Math.floor(times.length * 0.95)].toFixed(4),
          maxMs: +times.at(-1).toFixed(4),
        },
        loops: audio.loops.size,
        recorded: audio.samplesReady,
      };
    },
    { plan: DRIVE_PLAN, seconds: SECONDS },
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
  const report = {
    url: url.href,
    recorded: result.recorded,
    sampleRate: result.sampleRate,
    seconds: pcm.length / result.sampleRate,
    audioUpdate: result.audioUpdate,
    maxGear: Math.max(...result.trace.map((row) => row[2])),
    maxRpm: Math.max(...result.trace.map((row) => row[1])),
    maxSpeed: Math.max(...result.trace.map((row) => row[3])),
    errors,
    trace: result.trace.filter((_, i) => i % 10 === 0),
  };
  await writeFile(output + '.json', JSON.stringify(report, null, 1));
  console.log(JSON.stringify({ ...report, trace: undefined }, null, 1));
} finally {
  await browser.close();
}
