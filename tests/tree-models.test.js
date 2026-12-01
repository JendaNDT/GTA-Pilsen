import test from 'node:test';
import assert from 'node:assert/strict';
import { treeType, treeSeason, treeModel, foliageBacklight } from '../src/world/tree-models.js';
import {
  foliageEffectsAllowed,
  getFoliageEffects,
  setFoliageEffects,
  treeInstanceTint,
} from '../src/world/vegetation.js';
import { readFileSync } from 'node:fs';

test('olistění z OSM má přednost a chybějící druh odpovídá ploše', () => {
  assert.equal(treeType(1, 'forest', 0), 0);
  assert.equal(treeType(2, 'garden', 0), 1);
  assert.equal(treeType(undefined, 'garden', 0.8), 3);
  assert.equal(treeType(undefined, 'scrub', 0.8), 2);
  assert.equal(treeType(undefined, 'forest', 0.1), 1);
  assert.equal(treeType(undefined, 'forest', 0.9), 0);
  const map = JSON.parse(readFileSync(new URL('../public/data/tree-types.json', import.meta.url)));
  assert.ok(map.trees.length > 6000 && map.land.length > 50);
});
test('čtyři období se mění podle kalendáře a opadavé modely zachovávají větve', () => {
  for (const [month, expected] of [
    [1, 3],
    [3, 0],
    [7, 1],
    [10, 2],
    [12, 3],
  ]) {
    assert.equal(treeSeason(Date.UTC(2026, month - 1, 15) / 86400000), expected);
  }
  for (let type = 0; type < 4; type++) {
    const model = treeModel(type),
      leaf = model.attributes.foliage,
      shell = model.attributes.crownShell;
    assert.ok(leaf.count > 0 && leaf.count / 3 <= 230);
    const woody = Array.from(leaf.array).filter((x) => !x).length;
    assert.ok(woody > 0 && woody < leaf.count);
    assert.equal(leaf.count, model.attributes.position.count);
    assert.equal(shell.count, leaf.count);
    for (let k = 0; k < leaf.count; k++) {
      const s = shell.getX(k);
      assert.ok(s >= 0 && s <= 1, 'crownShell leží v rozsahu 0 až 1');
      if (!leaf.getX(k)) assert.equal(s, 0, 'dřevo nemá okrajovou průsvitnost');
    }
    model.dispose();
  }
});
test('koruny mají oblé normály mířící od středu, kmen zůstává beze změny', () => {
  const model = treeModel(0);
  const { position, normal, foliage } = model.attributes;
  let outward = 0,
    leaves = 0;
  for (let k = 0; k < position.count; k++) {
    if (!foliage.getX(k)) continue;
    leaves++;
    const length = Math.hypot(normal.getX(k), normal.getY(k), normal.getZ(k));
    assert.ok(Math.abs(length - 1) < 1e-4, 'normála má jednotkovou délku');
    // listy leží nad kmenem, normála od středu koruny míří ven z modelu
    const outwardDot =
      normal.getX(k) * position.getX(k) + normal.getY(k) * (position.getY(k) - 5) + normal.getZ(k) * position.getZ(k);
    if (outwardDot > 0) outward++;
  }
  assert.ok(outward / leaves > 0.8, 'většina normál koruny míří ven');
  // sousední plochy sdílejí vrchol se stejnou normálou → stínování bez hran
  const byPoint = new Map();
  let shared = 0,
    smooth = 0;
  for (let k = 0; k < position.count; k++) {
    if (!foliage.getX(k)) continue;
    const key = [position.getX(k), position.getY(k), position.getZ(k)].map((v) => v.toFixed(4)).join();
    const n = [normal.getX(k), normal.getY(k), normal.getZ(k)];
    if (byPoint.has(key)) {
      shared++;
      const m = byPoint.get(key);
      if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] > 0.9) smooth++;
    } else byPoint.set(key, n);
  }
  assert.ok(shared > 0 && smooth / shared > 0.9, 'sdílené vrcholy mají téměř stejnou normálu');
  model.dispose();
});

test('jehličnan má správnou orientaci všech větvových ploch a stupňovitá patra', () => {
  const model = treeModel(1);
  const { position, normal, foliage } = model.attributes;
  let foliageTris = 0;
  let outwardTris = 0;
  for (let i = 0; i < position.count; i += 3) {
    if (!foliage.getX(i)) continue;
    foliageTris++;
    const ax = position.getX(i),
      ay = position.getY(i),
      az = position.getZ(i);
    const bx = position.getX(i + 1) - ax,
      by = position.getY(i + 1) - ay,
      bz = position.getZ(i + 1) - az;
    const cx = position.getX(i + 2) - ax,
      cy = position.getY(i + 2) - ay,
      cz = position.getZ(i + 2) - az;
    const fx = by * cz - bz * cy,
      fy = bz * cx - bx * cz,
      fz = bx * cy - by * cx;
    const nx = normal.getX(i) + normal.getX(i + 1) + normal.getX(i + 2);
    const ny = normal.getY(i) + normal.getY(i + 1) + normal.getY(i + 2);
    const nz = normal.getZ(i) + normal.getZ(i + 1) + normal.getZ(i + 2);
    if (fx * nx + fy * ny + fz * nz > 0) outwardTris++;
  }
  assert.ok(foliageTris >= 100, 'jehličnan má bohatší stupňovitá patra větví');
  assert.equal(outwardTris, foliageTris, 'všechny plochy jehličnanu míří ven');
  model.dispose();
});

test('prosvítání listoví funguje jen ve dne proti slunci a roste k okraji koruny', () => {
  assert.equal(foliageBacklight(1, 0.3, 1, 1), 0);
  assert.equal(foliageBacklight(1, -0.05, 0, 1), 0);
  assert.equal(foliageBacklight(-0.5, 0.3, 0, 1), 0);
  assert.equal(foliageBacklight(0.9, 0.3, 0, 0), 0);
  const inner = foliageBacklight(0.9, 0.25, 0, 0.3);
  const outer = foliageBacklight(0.9, 0.25, 0, 0.9);
  assert.ok(inner > 0 && outer > inner * 2.5, 'vnější okraj koruny prosvítá výrazněji než střed');
});

test('přepínač efektů listoví a odstíny jednotlivých stromů fungují spolehlivě', () => {
  assert.equal(foliageEffectsAllowed(new URLSearchParams('')), true);
  assert.equal(foliageEffectsAllowed(new URLSearchParams('stromy=puvodni')), false);
  setFoliageEffects(false);
  assert.equal(getFoliageEffects(), false);
  setFoliageEffects(true);
  assert.equal(getFoliageEffects(), true);
  const a = treeInstanceTint(0.12);
  const b = treeInstanceTint(0.79);
  for (const c of [...a, ...b]) assert.ok(c > 0.5 && c < 1.5, 'odstín zůstává v přirozených mezích');
  assert.notDeepEqual(a, b, 'různé stromy mají jemně odlišný odstín');
});
