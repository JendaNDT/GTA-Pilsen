import { balanceReport, rmsDb, situationLevel } from '../tools/zvuky/hlasitost.mjs';
import assert from 'node:assert/strict';
import { test } from 'node:test';

const RATE = 1000;
function sine(seconds, amplitude) {
  return Array.from({ length: seconds * RATE }, (_, i) => amplitude * Math.sin((2 * Math.PI * 50 * i) / RATE));
}

test('hlasitost: sinus o amplitudě 1 má −3 dB, ticho −120 dB', () => {
  assert.ok(Math.abs(rmsDb(sine(1, 1), 0, RATE) + 3.01) < 0.05);
  assert.equal(rmsDb([], 0, 10), -120);
});

test('hlasitost: plynulý zvuk měří medián, událost nejhlasitější úsek', () => {
  const pcm = [...sine(2, 0.1), ...sine(0.5, 1), ...sine(2, 0.1)];
  const steady = situationLevel(pcm, RATE, 0, 4.5, 'plynule');
  const event = situationLevel(pcm, RATE, 0, 4.5, 'udalost');
  assert.ok(Math.abs(steady + 23) < 0.5, `${steady}`);
  assert.ok(Math.abs(event + 3) < 0.5, `${event}`);
});

test('hlasitost: odchylky od cílové tabulky vůči vlastnímu autu', () => {
  const report = balanceReport({ 'vlastni-auto': -30, tramvaj: -33, mesto: -50 }, { tramvaj: -4, mesto: -16 });
  assert.deepEqual(report.tramvaj, { relative: -3, target: -4, off: 1 });
  assert.deepEqual(report.mesto, { relative: -20, target: -16, off: -4 });
});
