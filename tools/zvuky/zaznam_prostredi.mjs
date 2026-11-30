// Nahraje zvuky prostředí v pevném pořadí, každý úsek 6 s: město ve dne, město v noci, déšť
// (slabý, pak silný), řeka, jez, vrtulník, kovárna, průjezd auta 6 m od postavy a průjezd
// auta tunelem. Simulace stojí, zvuk se aktualizuje po 1/60 s.
// Použití: node tools/zvuky/zaznam_prostredi.mjs [adresa] --output=data-raw/zvuky/prostredi-po [--puvodni]
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { wavFile } from './wav.mjs';

const args = process.argv.slice(2);
const output = args.find((arg) => arg.startsWith('--output='))?.slice(9) ?? 'data-raw/zvuky/prostredi';
const url = new URL(args.find((arg) => !arg.startsWith('--')) || 'http://127.0.0.1:4173/');
for (const [key, value] of Object.entries({ debug: '', seed: '1729', shadows: '0', quality: 'low' }))
  url.searchParams.set(key, value);

export const SCENES = ['mesto-den', 'mesto-noc', 'dest', 'reka', 'jez', 'vrtulnik', 'kovarna', 'prujezd', 'tunel'];
export const SEGMENT = 6;
// Poloha projíždějícího auta podél přímky (m) v čase t úseku: z −45 m na +45 m rychlostí 15 m/s.
export function passPosition(t) {
  return -45 + 15 * t;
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
    return !audio.recorded || ((audio.ambienceReady ?? true) && audio.samplesReady) || audio.carSamples.failed;
  });
  const result = await page.evaluate(
    async ({ scenes, segment, passSource }) => {
      const passAt = new Function(`return ${passSource}`)();
      const game = window.__game,
        audio = game.audio,
        ctx = audio.ctx,
        world = game.world;
      window.__freeze(true);
      game.vehicles.spawnTimer = 100_000;
      game.peds.timer = 100_000;
      for (const car of [...game.vehicles.cars]) game.vehicles.remove(car);
      for (const v of [...game.transit.vehicles]) game.transit._dispose(v);
      game.transit.vehicles = [];
      const helis = game.helis;
      game.helis = [];
      audio.resetWorld();
      const p = game.player;
      const home = { x: p.x, z: p.z };
      // Nejbližší úsek řeky (největší třída) a jez z mřížky zvuku vody.
      const segments = [...new Set([...audio.water.grid.values()].flat())];
      const river = segments.find((s) => !s.weir && s.kind === 0 && s.length2 > 400);
      const weir = segments.find((s) => s.weir);
      // Nejdelší tunel; poloha na jeho ose podle vzdálenosti od začátku.
      const tunnel = [...world.tunnels].sort((a, b) => b.points.length - a.points.length)[0];
      const along = [0];
      for (let k = 1; k < tunnel.points.length; k++) {
        const a = tunnel.points[k - 1],
          b = tunnel.points[k];
        along.push(along[k - 1] + Math.hypot(b.x - a.x, b.z - a.z));
      }
      const tunnelAt = (distance) => {
        const s = Math.max(0, Math.min(along.at(-1), distance));
        let k = 1;
        while (k < along.length - 1 && along[k] < s) k++;
        const a = tunnel.points[k - 1],
          b = tunnel.points[k],
          f = (s - along[k - 1]) / Math.max(1e-6, along[k] - along[k - 1]);
        return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, y: a.y + (b.y - a.y) * f };
      };
      const inside = tunnelAt(along.at(-1) / 2);
      const heli = { x: 0, y: 0, z: 0, rotor: 30 };
      const car = {
        x: 0,
        y: 0,
        z: 0,
        speed: 15,
        mode: 'ai',
        health: 100,
        dead: false,
        rpm: 2600,
        gear: 3,
        engineLoad: 0.4,
        skid: 0,
        type: { id: 'hatch' },
      };
      const place = (x, z, y = null) => {
        p.place(x, z, y);
        game.focus = p;
      };
      const setup = {
        'mesto-den': () => {
          window.__setClock(null, 12);
          place(home.x, home.z);
        },
        // Noc nastaví herní hodiny, prostředí si ji při vykreslení dopočítá samo.
        'mesto-noc': () => window.__setClock(null, 23),
        dest: () => window.__setClock(null, 12),
        reka: () => {
          game.weather.rain = 0;
          const ux = river.dx / Math.sqrt(river.length2),
            uz = river.dz / Math.sqrt(river.length2);
          place(river.x + river.dx / 2 - uz * 12, river.z + river.dz / 2 + ux * 12);
        },
        jez: () => place(weir.x + 15, weir.z),
        vrtulnik: () => place(home.x, home.z),
        kovarna: () => {
          game.helis = [];
          game.chunks.heritage.forgeWorking = true;
          place(audio.forge.x + 12, audio.forge.z);
        },
        prujezd: () => {
          game.chunks.heritage.forgeWorking = false;
          place(home.x, home.z);
          game.vehicles.cars = [car];
        },
        tunel: () => place(inside.x, inside.z, inside.y),
      };
      const tick = {
        dest: (t) => (game.weather.rain = t < 3 ? 0.3 : 1),
        vrtulnik: (t) => {
          // Stále stejný vrtulník, jen se posouvá; nový objekt by začínal zvuk od nuly.
          const angle = t * 0.5;
          Object.assign(heli, { x: p.x + Math.cos(angle) * 30, y: p.y + 18, z: p.z + Math.sin(angle) * 30 });
          game.helis = [heli];
        },
        prujezd: (t) => {
          car.x = p.x + passAt(t);
          car.z = p.z + 6;
          car.y = world.heightAt(car.x, car.z);
        },
        tunel: (t) => {
          const point = tunnelAt(along.at(-1) / 2 + passAt(t));
          game.vehicles.cars = [car];
          car.x = point.x;
          car.z = point.z;
          car.y = point.y;
        },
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
      const start = performance.now();
      const times = [];
      let current = -1;
      for (;;) {
        await new Promise((resolve) => setTimeout(resolve, 10));
        const t = (performance.now() - start) / 1000;
        const index = Math.floor(t / segment);
        if (index >= scenes.length) break;
        if (index !== current) {
          current = index;
          game.vehicles.cars = [];
          setup[scenes[index]]?.();
        }
        tick[scenes[index]]?.(t - index * segment);
        const before = performance.now();
        audio.timer = 0;
        audio.update(1 / 60);
        times.push(performance.now() - before);
      }
      game.vehicles.cars = [];
      game.helis = helis;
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
        recorded: Boolean(audio.ambienceReady),
        places: {
          river: Boolean(river),
          weir: Boolean(weir),
          tunnel: Math.round(along.at(-1)),
          inTunnel: Boolean(world.tunnelAt(p.x, p.z, p.y)?.tunnel),
        },
        updateMs: {
          mean: times.reduce((a, b) => a + b, 0) / times.length,
          p95: times[Math.floor(times.length * 0.95)],
        },
      };
    },
    { scenes: SCENES, segment: SEGMENT, passSource: passPosition.toString() },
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
    places: result.places,
    updateMs: result.updateMs,
    errors,
  };
  await writeFile(output + '.json', JSON.stringify(report, null, 1));
  console.log(JSON.stringify(report, null, 1));
} finally {
  await browser.close();
}
