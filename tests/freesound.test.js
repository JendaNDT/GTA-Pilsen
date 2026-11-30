import { attributionLine, checkLicense, verifiedSound } from '../tools/zvuky/freesound.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const sound = (license) => ({
  id: 401556,
  name: 'SFX_Car_Engine_Outside_RPMLow.wav',
  username: 'GiocoSound',
  license,
  url: 'https://freesound.org/people/GiocoSound/sounds/401556/',
  samplerate: 44100,
  duration: 2.11052,
  previews: { 'preview-hq-mp3': 'https://cdn.freesound.org/previews/401/401556_1-hq.mp3' },
});

test('Freesound: CC0 projde bez povinné atribuce', () => {
  const result = verifiedSound(sound('http://creativecommons.org/publicdomain/zero/1.0/'));
  assert.equal(result.licence, 'CC0 1.0');
  assert.equal(result.atribuce, false);
  assert.equal(result.autor, 'GiocoSound');
  assert.equal(result.delka, 2.11);
});

test('Freesound: CC BY 3.0 i 4.0 projde a vyžádá autora', () => {
  for (const version of ['3.0', '4.0']) {
    const result = verifiedSound(sound(`https://creativecommons.org/licenses/by/${version}/`));
    assert.equal(result.licence, `CC BY ${version}`);
    assert.equal(result.atribuce, true);
    assert.equal(result.licenceOdkaz, `https://creativecommons.org/licenses/by/${version}/`);
  }
  assert.throws(
    () => verifiedSound({ ...sound('https://creativecommons.org/licenses/by/4.0/'), username: '' }),
    /autora/,
  );
});

test('Freesound: nekomerční a jiné licence nástroj odmítne', () => {
  for (const license of [
    'http://creativecommons.org/licenses/by-nc/3.0/',
    'https://creativecommons.org/licenses/by-nc/4.0/',
    'http://creativecommons.org/licenses/sampling+/1.0/',
    '',
    undefined,
  ])
    assert.throws(() => checkLicense(license), /není CC0 ani CC BY/);
});

test('Freesound: řádek atribuce uvádí autora, odkaz, licenci a úpravu', () => {
  const line = attributionLine({
    ...verifiedSound(sound('https://creativecommons.org/licenses/by/4.0/')),
    upraveno: true,
  });
  assert.match(line, /GiocoSound/);
  assert.match(line, /freesound\.org\/people\/GiocoSound\/sounds\/401556/);
  assert.match(line, /CC BY 4\.0, upraveno/);
});

test('Freesound: údaje více zvuků zjistí jediný dotaz', async () => {
  const { batchQuery } = await import('../tools/zvuky/freesound.mjs');
  const url = new URL(batchQuery([401556, 401555]));
  assert.equal(url.searchParams.get('filter'), 'id:(401556 OR 401555)');
  assert.equal(url.searchParams.get('page_size'), '2');
  assert.match(url.searchParams.get('fields'), /license/);
  assert.throws(() => batchQuery([]), /1 až 50/);
  assert.throws(() => batchQuery(['1) OR (username:x']), /celá čísla/);
});
