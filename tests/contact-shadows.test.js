import test from 'node:test';
import assert from 'node:assert/strict';
import { contactShadowsAllowed, contactShadowStrength } from '../src/world/contact-shadows.js';

test('parametry kontakty=0 a efekty=0 vypnou kontaktní stíny', () => {
  assert.equal(contactShadowsAllowed(new URLSearchParams('')), true);
  assert.equal(contactShadowsAllowed(new URLSearchParams('kontakty=0')), false);
  assert.equal(contactShadowsAllowed(new URLSearchParams('efekty=0')), false);
});

test('kontaktní stíny mizí v noci a pod obzorem, ve dne sílí a zataženo je změkčí', () => {
  assert.equal(contactShadowStrength(-0.05, 0, 0.2), 0);
  assert.equal(contactShadowStrength(0.4, 1, 0.2), 0);
  const sunny = contactShadowStrength(0.45, 0, 0.15);
  const cloudy = contactShadowStrength(0.45, 0, 0.95);
  assert.ok(sunny > 0.4 && sunny <= 0.5, 'za slunného dne mají přirozenou sílu');
  assert.ok(cloudy > 0.2 && cloudy < sunny, 'při zatažené obloze jsou měkčí než za slunce');
});
