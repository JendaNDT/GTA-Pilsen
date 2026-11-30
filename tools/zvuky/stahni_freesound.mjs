// Stáhne náhledy zvuků z Freesoundu podle tools/zvuky/zdroje.json a ověří jejich licenci.
// Použití: node tools/zvuky/stahni_freesound.mjs [--jen=401556,401555]
// Klíč API doplní síťová brána prostředí. Lokálně ho lze předat v proměnné FREESOUND_KLIC.
// Údaje všech zvuků zjistí jediným hledáním, soubory pak stahuje ze serveru náhledů.
import { batchQuery, verifiedSound } from './freesound.mjs';
import { execFileSync } from 'node:child_process';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';

const SOURCES = new URL('./zdroje.json', import.meta.url);
const TARGET = 'data-raw/zvuky/freesound/';
const args = process.argv.slice(2);
const only = args
  .find((arg) => arg.startsWith('--jen='))
  ?.slice(6)
  .split(',')
  .map(Number);

// Freesound při rychlých dotazech dočasně blokuje celé spojení (403). Nástroj proto
// stahuje přes curl s pauzou mezi soubory a po odmítnutí chvíli počká a zkusí to znovu.
const PAUSE = Number(args.find((arg) => arg.startsWith('--pauza='))?.slice(8) ?? 8) * 1000;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const auth = process.env.FREESOUND_KLIC ? ['-H', `Authorization: Token ${process.env.FREESOUND_KLIC}`] : [];

async function curl(args) {
  for (let attempt = 0; ; attempt++) {
    try {
      return execFileSync('curl', ['-sSfL', ...auth, ...args], { maxBuffer: 1 << 26, stdio: 'pipe' });
    } catch (error) {
      const reason = String(error.stderr ?? error.message).trim();
      if (attempt >= 6 || !/403|429/.test(reason)) throw new Error(`Freesound neodpověděl (${reason}).`);
      console.log(`Freesound nás omezil (${reason}), čekám 3 minuty…`);
      await sleep(180_000);
    }
  }
}

const sources = JSON.parse(await readFile(SOURCES, 'utf8'));
const entries = sources.zvuky.filter((entry) => !only || only.includes(entry.id));
const found = new Map();
for (let i = 0; i < entries.length; i += 50) {
  const ids = entries.slice(i, i + 50).map((entry) => entry.id);
  const page = JSON.parse(await curl([batchQuery(ids)]));
  for (const sound of page.results) found.set(sound.id, sound);
}
await mkdir(TARGET, { recursive: true });
let downloaded = 0;
const missing = [];
for (const entry of entries) {
  const sound = found.get(entry.id);
  if (!sound) {
    missing.push(entry.id);
    continue;
  }
  Object.assign(entry, verifiedSound(sound));
  const file = `${TARGET}${entry.id}.mp3`;
  const exists = await access(file).then(
    () => true,
    () => false,
  );
  if (!exists) {
    await sleep(PAUSE);
    await curl(['-o', file, entry.nahled]);
    downloaded++;
  }
  // Ověřené údaje se ukládají průběžně, přerušené stahování lze spustit znovu.
  await writeFile(SOURCES, JSON.stringify(sources, null, 2) + '\n');
  console.log(`${entry.id} ${entry.licence} ${entry.autor} – ${entry.nazev}`);
}
console.log(`Staženo ${downloaded} nových souborů do ${TARGET}.`);
if (missing.length) throw new Error(`Freesound nevrátil zvuky ${missing.join(', ')}.`);
