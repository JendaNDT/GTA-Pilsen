import assert from 'node:assert/strict';
import test from 'node:test';
import {
  adaptiveResolutionEnabled,
  automaticQuality,
  graphicsPreferences,
  PROFILES,
  resolutionScale,
} from '../src/game/graphics-quality.js';
import { withBrowserSearch } from './helpers/browser.js';

test('staré a neplatné uložené nastavení použije automatiku', async () => {
  assert.deepEqual(graphicsPreferences(undefined), { choice: 'auto', adaptiveResolution: false, automatic: null });
  assert.deepEqual(graphicsPreferences({ choice: '__proto__', automatic: 'unknown' }), {
    choice: 'auto',
    adaptiveResolution: false,
    automatic: null,
  });
  assert.deepEqual(graphicsPreferences({ choice: 'auto', automatic: 'medium' }), {
    choice: 'auto',
    adaptiveResolution: false,
    automatic: 'medium',
  });
  assert.ok(PROFILES.low.view < PROFILES.medium.view);
  assert.ok(PROFILES.medium.view < PROFILES.high.view);

  const config = await import('../src/config.js');
  assert.deepEqual(config.SAVED_GRAPHICS, { choice: 'auto', adaptiveResolution: false, automatic: null });
  assert.equal(config.DEFAULT_QUALITY, 'high');
  assert.equal(config.QUALITY.name, 'high');
  assert.equal(config.IS_TOUCH, false);
  assert.equal(config.IS_MOBILE, false);
  assert.equal(config.DEBUG, false);

  const fromUrl = await withBrowserSearch(
    '?debug&quality=medium&view=440&shadows=0',
    () => import('../src/config.js?test-adresy'),
  );
  assert.equal(fromUrl.DEBUG, true);
  assert.equal(fromUrl.QUALITY_OVERRIDE, 'medium');
  assert.equal(fromUrl.QUALITY.name, 'medium');
  assert.equal(fromUrl.QUALITY.view, 440);
  assert.equal(fromUrl.QUALITY.shadows, false);
  assert.equal(globalThis.location, undefined);
});

test('staré ruční předvolby drží rozlišení a nová volba se zapíná výslovně', () => {
  const older = graphicsPreferences({ choice: 'ultra' });
  assert.equal(older.choice, 'ultra');
  assert.equal(adaptiveResolutionEnabled(older), false);
  assert.equal(adaptiveResolutionEnabled(graphicsPreferences({ choice: 'ultra', adaptiveResolution: true })), true);
  assert.equal(adaptiveResolutionEnabled(graphicsPreferences({ choice: 'ultra', adaptiveResolution: 'true' })), false);
  const automatic = graphicsPreferences({ choice: 'auto', automatic: 'ultra' });
  assert.equal(adaptiveResolutionEnabled(automatic), true);
  assert.equal(adaptiveResolutionEnabled(automatic, 'ultra'), false);
});

test('automatika používá naměřenou práci snímku a zohlední telefon', () => {
  assert.equal(automaticQuality(false, 2, 4), 'ultra');
  assert.equal(automaticQuality(false, 4, 7), 'high');
  assert.equal(automaticQuality(false, 4, null), 'medium');
  assert.equal(automaticQuality(true, 2, 4), 'medium');
  assert.equal(automaticQuality(false, 9, 4), 'low');
  assert.equal(automaticQuality(true, 4, 14), 'low');
});

test('dynamické rozlišení po krocích sníží náročnost a nepřekročí meze', () => {
  assert.ok(resolutionScale(1, 4, 14) < 1);
  assert.equal(resolutionScale(0.62, 4, 14), 0.6);
  assert.equal(resolutionScale(0.99, 2, 6), 1);
  assert.equal(resolutionScale(0.8, 6, 11), 0.8);
});

test('předvolby omezují počet současně padajících postav', () => {
  assert.deepEqual(
    ['ultra', 'high', 'medium', 'low'].map((name) => PROFILES[name].ragdolls),
    [4, 4, 2, 1],
  );
});

test('blízký prstenec trávy je ve všech předvolbách a nízká je bez trávy (E111)', () => {
  assert.deepEqual(
    ['ultra', 'high', 'medium', 'low'].map((name) => PROFILES[name].grassNear),
    [25, 20, 12, 0],
  );
  for (const name of ['ultra', 'high', 'medium'])
    assert.ok(PROFILES[name].grassNear < PROFILES[name].grassRadius, `${name}: blízký prstenec je uvnitř vzdáleného`);
  assert.equal(PROFILES.low.grassRadius, 0);
});
