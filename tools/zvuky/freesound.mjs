// Čisté funkce pro práci s údaji z API Freesoundu: kontrola licence a atribuce.

export const API = 'https://freesound.org/apiv2/';
export const FIELDS = 'id,name,username,license,url,previews,samplerate,duration,channels,tags,description';

// Jedno hledání vrátí údaje až 50 zvuků najednou. Šetří limit dotazů API.
export function batchQuery(ids) {
  if (!ids.length || ids.length > 50) throw new Error('Hledání podle čísel bere 1 až 50 zvuků.');
  if (!ids.every(Number.isInteger)) throw new Error('Čísla zvuků musí být celá čísla.');
  const filter = encodeURIComponent(`id:(${ids.join(' OR ')})`);
  return `${API}search/text/?filter=${filter}&fields=${FIELDS}&page_size=${ids.length}`;
}

// Přípustné licence projektu (AGENTS.md, pravidlo 8). Ostatní nástroj odmítne.
const LICENSES = [
  {
    pattern: /creativecommons\.org\/publicdomain\/zero\/1\.0\/?$/,
    kind: 'CC0 1.0',
    url: 'https://creativecommons.org/publicdomain/zero/1.0/',
  },
  {
    pattern: /creativecommons\.org\/licenses\/by\/(3\.0|4\.0)\/?$/,
    kind: 'CC BY',
    url: null,
  },
];

export function checkLicense(url) {
  const clean = String(url ?? '').trim();
  for (const license of LICENSES) {
    if (license.pattern.test(clean)) {
      const version = clean.match(/\/(\d\.\d)\/?$/)[1];
      return {
        kind: license.kind === 'CC BY' ? `CC BY ${version}` : license.kind,
        url: license.url ?? `https://creativecommons.org/licenses/by/${version}/`,
        attribution: license.kind === 'CC BY',
      };
    }
  }
  throw new Error(`Licence ${clean || '(chybí)'} není CC0 ani CC BY. Nahrávku nelze použít.`);
}

// Ověřené údaje, které nástroj zapíše zpět do zdroje.json.
export function verifiedSound(sound) {
  if (!sound || !Number.isInteger(sound.id)) throw new Error('Odpověď API neobsahuje číslo zvuku.');
  const license = checkLicense(sound.license);
  if (!sound.username) throw new Error(`Zvuk ${sound.id} nemá uvedeného autora.`);
  const preview = sound.previews?.['preview-hq-mp3'];
  if (!preview) throw new Error(`Zvuk ${sound.id} nemá náhled ve vysoké kvalitě.`);
  return {
    nazev: sound.name,
    autor: sound.username,
    odkaz: sound.url,
    licence: license.kind,
    licenceOdkaz: license.url,
    atribuce: license.attribution,
    vzorkovani: sound.samplerate,
    delka: Math.round(sound.duration * 100) / 100,
    nahled: preview,
  };
}

// Jeden řádek pro README a „O hře“.
export function attributionLine(entry) {
  const author = entry.autor,
    title = entry.nazev;
  return `„${title}“ – ${author}, Freesound ${entry.odkaz} (${entry.licence}${entry.upraveno ? ', upraveno' : ''})`;
}
