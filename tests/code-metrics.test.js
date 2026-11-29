import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { codeMetrics } from '../tools/code_metrics.mjs';

function project(t) {
  const root = mkdtempSync(join(tmpdir(), 'plzen-metriky-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const folder of ['src', 'tests', 'tests/e2e', 'tools', 'docs/codex']) {
    mkdirSync(join(root, folder), { recursive: true });
  }
  const write = (file, text) => writeFileSync(join(root, file), text);
  write('docs/codex/stav.md', 'Příprava\n');
  return { root, write };
}

test('metriky počítají větvení uvnitř funkcí a ostré hranice složitosti a délky', (t) => {
  const { root, write } = project(t);
  const repeatBranch = 'if (x) x--;\n'.repeat(50);
  const emptyLines = '\n'.repeat(98);
  write(
    'src/strom.js',
    `function hranice(x) {\n${repeatBranch}${'\n'.repeat(48)}}\n` +
      `function delsi(x) {\n${emptyLines}return x;\n}\n` +
      'class Trasa { najdi(x) {\n' +
      'for (; x > 10; x--) {} while (x > 9) x--; do { x--; } while (x > 8);\n' +
      'for (const k in {}) x++; for (const k of []) x++;\n' +
      'try { switch (x) { case 1: break; default: break; } } catch { x = 0; }\n' +
      'const uvnitr = () => (x && 1) ? 2 : 3;\n' +
      'return uvnitr() || (x ?? 1);\n}}\n' +
      `function slozita(x) {\n${repeatBranch}return x ? 1 : 0;\n}\n`,
  );
  write('src/prazdny.js', '');
  write('src/radky.js', '// první\r\n// poslední');

  const metrics = codeMetrics(root);
  const fn = (name) => metrics.longestFunctions.find((entry) => entry.name === name);
  assert.equal(metrics.functionsOver100Lines, 1);
  assert.equal(metrics.functionsOver50Branches, 1);
  assert.equal(fn('hranice').lines, 100);
  assert.equal(fn('hranice').branches, 50);
  assert.equal(fn('delsi').lines, 101);
  assert.equal(fn('slozita').branches, 51);
  assert.equal(fn('Trasa.najdi').branches, 11);
  assert.equal(fn('uvnitr').branches, 2);
  assert.deepEqual(metrics.largestFiles.slice(1), [
    { file: 'src/radky.js', lines: 2 },
    { file: 'src/prazdny.js', lines: 0 },
  ]);
});

test('metriky ve výpisu JSON rozliší skutečný kód od komentářů a podobných názvů', (t) => {
  const { root, write } = project(t);
  write(
    'src/z.js',
    `
    const clamp = THREE.MathUtils.clamp;
    const clamp01 = x => clamp(x, 0, 1);
    const plain = x => x.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
    const text = () => 'etiketa';
    export function escapeHtml(x) { return plain(x); }
    function teren() { const clamp = new Map(); return clamp.size; }
    // Math.random(); const clamp = v => v;
    export const value = 'Math.random()' + Math.random() + Math['random']();
  `,
  );
  write('src/a.js', 'export const clamp = function omez(v) { return Math.min(10, v); };\n');
  const nativeRandom = 'Math.random';
  write(
    'tests/ukazka.test.js',
    `globalThis.matchMedia=()=>({}); ${nativeRandom} = () => 0; ${nativeRandom} = original;\n`,
  );
  write('tests/nezapocitat.test.js', `// globalThis.matchMedia = fake; ${nativeRandom} = value;\n`);
  write('tests/e2e/menu.spec.js', `globalThis.matchMedia = fake; ${nativeRandom} = seeded;\n`);
  write('tools/pomoc.mjs', `${nativeRandom} = seeded;\n`);
  const script = fileURLToPath(new URL('../tools/code_metrics.mjs', import.meta.url));
  const result = JSON.parse(execFileSync(process.execPath, [script, root], { encoding: 'utf8' }));
  assert.deepEqual(result, codeMetrics(root));
  assert.deepEqual(result.definitions, { clamp: 2, clamp01: 1, escapeHtml: 2 });
  assert.equal(result.randomCalls, 2);
  assert.deepEqual(result.randomReplacementFiles, [
    'tests/e2e/menu.spec.js',
    'tests/ukazka.test.js',
    'tools/pomoc.mjs',
  ]);
  assert.deepEqual(result.matchMediaTestFiles, ['tests/ukazka.test.js']);
  assert.equal(result.statusFileBytes, Buffer.byteLength('Příprava\n'));
});

test('metriky sledují vstupní funkci hry i mimo seznam nejdelších funkcí', (t) => {
  const { root, write } = project(t);
  assert.equal(codeMetrics(root).boot, null);
  write('src/main.js', 'async function boot() {\n  if (true) return;\n}\n');
  assert.deepEqual(codeMetrics(root).boot, { file: 'src/main.js', name: 'boot', line: 1, lines: 3, branches: 1 });
});
