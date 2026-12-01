import test from 'node:test';
import assert from 'node:assert/strict';
import { cloudPhase, cloudStepLight } from '../src/world/cloud-layer.js';

test('fázová funkce mraků výrazně zesiluje směrem ke slunci a zůstává omezená', () => {
  const away = cloudPhase(-1);
  const side = cloudPhase(0);
  const toward = cloudPhase(1);
  assert.ok(away > 0 && away < side, 'od slunce je rozptyl nejnižší');
  assert.ok(toward > side * 2, 'směrem ke slunci vzniká zářící okraj');
  assert.ok(toward <= 2.8, 'maximum zůstává bezpečně omezené');
});

test('přímé světlo v mraku slábne s hustotou, v noci mizí a horní část je světlejší', () => {
  const thin = cloudStepLight(0.15, 0.7, 0.95, 0);
  const thick = cloudStepLight(1.4, 0.7, 0.95, 0);
  const night = cloudStepLight(0.15, 0.7, 0.95, 1);
  const bottom = cloudStepLight(0.3, 0.1, 0.5, 0);
  const top = cloudStepLight(0.3, 0.9, 0.5, 0);
  assert.ok(thin.direct > thick.direct * 3, 'hustý mrak vrhá vlastní stín');
  assert.equal(night.direct, 0, 'v noci přímé sluneční světlo mizí');
  assert.ok(top.ambient > bottom.ambient, 'vršek mraku je světlejší než spodek');
});
