// Stáhne náhledy zvuků z Freesoundu podle tools/zvuky/zdroje.json a ověří jejich licenci.
// Použití: NODE_USE_ENV_PROXY=1 node tools/zvuky/stahni_freesound.mjs [--jen=401556,401555]
// Klíč API doplní síťová brána prostředí. Lokálně ho lze předat v proměnné FREESOUND_KLIC.
// Údaje všech zvuků zjistí jediným hledáním, soubory pak stahuje ze serveru náhledů.
import { batchQuery, verifiedSound } from './freesound.mjs';
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';

const SOURCES = new URL('./zdroje.json', import.meta.url);
const TARGET = 'data-raw/zvuky/freesound/';
const args = process.argv.slice(2);
const only = args
  .find((arg) => arg.startsWith('--jen='))
  ?.slice(6)
  .split(',')
  .map(Number);

const headers = { 'User-Agent': 'plzen-naplno-zvuky/1.0' };
if (process.env.FREESOUND_KLIC) headers.Authorization = `Token ${process.env.FREESOUND_KLIC}`;

async function get(url, type = 'json') {
  const response = await fetch(url, { headers });
  if (!response.ok)
    throw new Error(
      `Freesound ${url.split('?')[0]} odpověděl ${response.status}.` +
        (response.status === 403 ? ' Server nás nejspíš dočasně omezil, zkus to za několik minut.' : ''),
    );
  return type === 'json' ? response.json() : Buffer.from(await response.arrayBuffer());
}

const sources = JSON.parse(await readFile(SOURCES, 'utf8'));
const entries = sources.zvuky.filter((entry) => !only || only.includes(entry.id));
const found = new Map();
for (let i = 0; i < entries.length; i += 50) {
  const ids = entries.slice(i, i + 50).map((entry) => entry.id);
  const page = await get(batchQuery(ids));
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
    await writeFile(file, await get(entry.nahled, 'bytes'));
    downloaded++;
  }
  console.log(`${entry.id} ${entry.licence} ${entry.autor} – ${entry.nazev}`);
}
await writeFile(SOURCES, JSON.stringify(sources, null, 2) + '\n');
console.log(`Staženo ${downloaded} nových souborů do ${TARGET}.`);
if (missing.length) throw new Error(`Freesound nevrátil zvuky ${missing.join(', ')}.`);
