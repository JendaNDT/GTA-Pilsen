import assert from 'node:assert/strict';
import { test } from 'node:test';
import { escapeHtml } from '../src/util/html.js';
import { clamp, clamp01 } from '../src/util/math.js';

test('omezení čísla vrátí příslušnou mez a zachová hodnoty uvnitř rozsahu', () => {
  assert.deepEqual(
    [-8, -3, -1.5, 4, 6].map((value) => clamp(value, -3, 4)),
    [-3, -3, -1.5, 4, 4],
  );
  assert.equal(clamp(10, 2, 2), 2);
  assert.equal(clamp(-Infinity, -3, 4), -3);
  assert.equal(clamp(Infinity, -3, 4), 4);
  assert.ok(Number.isNaN(clamp(NaN, -3, 4)));
});

test('omezení podílu použije rozsah od nuly do jedné', () => {
  assert.deepEqual([-1, -0, 0, 0.25, 1, 2].map(clamp01), [0, 0, 0, 0.25, 1, 1]);
});

test('ošetření pro HTML nahradí ampersand, ostré závorky a oba druhy uvozovek', () => {
  assert.equal(
    escapeHtml(`Nádraží & <hala> "Sever" 'Jih'`),
    'Nádraží &amp; &lt;hala&gt; &quot;Sever&quot; &#39;Jih&#39;',
  );
});

test('ošetření pro HTML zachová běžné znaky a převede hodnotu na text', () => {
  assert.equal(escapeHtml('Příští zastávka'), 'Příští zastávka');
  assert.equal(escapeHtml(''), '');
  assert.equal(escapeHtml(42), '42');
  assert.equal(escapeHtml('&&amp;'), '&amp;&amp;amp;');
});
