import { layerAtlas } from './layer-atlas.js';
import * as THREE from 'three/webgpu';
import {
  Fn,
  If,
  float,
  materialReference,
  mix,
  normalWorldGeometry,
  positionWorld,
  smoothstep,
  struct,
  texture,
  transformNormalToView,
  uv,
  vec2,
  vec3,
} from 'three/tsl';
import { CHUNK } from '../config.js';
import { valueNoise } from './material-noise.js';
import { pavingDelta, pavingSample } from './paving.js';
import { PAVING_LAYER } from './paving-layers.js';
import { PLAZA_CODES } from './terrain-classes.js';

const layers = 6;
let atlases;
function textures() {
  if (!atlases) {
    const maps = layerAtlas(
      { directory: 'terrain', columns: 3, rows: 2, layers, sourceSide: 512 },
      { barva: [128, 128, 128], normaly: [128, 128, 255] },
    );
    atlases = { color: maps.barva, normal: maps.normaly };
  }
  return atlases;
}

const sampleType = struct({ gain: 'vec3', normal: 'vec3' });

// Prázdná maska stejného druhu jako masky dlaždic (jeden kanál, nejbližší bod).
let placeholder;
function maskPlaceholder() {
  if (!placeholder) {
    placeholder = new THREE.DataTexture(new Uint8Array([0]), 1, 1, THREE.RedFormat);
    placeholder.needsUpdate = true;
  }
  return placeholder;
}

/** Rozteč fotografie terénu: jedno opakování na 1 / 0,36 = 2,78 m. */
export const DETAIL_SCALE = 0.36;
/** Posun čtení masky šumem (m), aby hranice ploch nebyly rovné ani schodovité. */
export const MASK_JITTER = 0.6;
/** Vlnová délka posunu hranic (m). */
export const JITTER_WAVE = 3;
/** Rozteč bodů, mezi kterými se dva druhy povrchu prolínají (m); pás přechodu má zhruba tuto šířku. */
export const BLEND_LATTICE = 1.2;
/** Druhý vzorek fotografie: měřítko a natočení proti prvnímu, vlnová délka jejich střídání (m). */
export const SECOND_SCALE = 0.43;
export const SECOND_ANGLE = (37 * Math.PI) / 180;
export const MACRO_WAVE = 20;

/**
 * Váhy čtyř rohů buňky mřížky (bilineárně) sečtené podle druhu povrchu: vrací převládající druh A,
 * druhý nejsilnější B a podíl B v prolnutí. Čistá funkce, stejný výpočet dělá shader.
 */
export function blendClasses(codes, fx, fz) {
  const weights = [(1 - fx) * (1 - fz), fx * (1 - fz), (1 - fx) * fz, fx * fz];
  const total = new Map();
  codes.forEach((code, i) => total.set(code, (total.get(code) ?? 0) + weights[i]));
  const sorted = [...total].sort((a, b) => b[1] - a[1]);
  const [a, wa] = sorted[0],
    [b, wb] = sorted[1] ?? [a, 0];
  return { a, b, blend: wb / (wa + wb) };
}

/**
 * Uzly detailu terénu zblízka. mode podle terrainDetailMode(): 'puvodni' čte masku v bodě jako
 * před E106, 'zakladni' v bodě posunutém šumem, 'plny' navíc prolne dva druhy povrchu v pásu
 * kolem hranice a fotografii čte dvakrát v jiném měřítku a natočení, aby se neopakovala.
 */
export function terrainDetailNodes(camera, mode = 'puvodni', atlas = false) {
  const maps = textures();
  const mask = materialReference('terrainClasses', 'texture');
  if (mode === 'puvodni') return originalNodes(maps, mask, camera);
  // Masku čteme i v jiných bodech než v uzlu sítě. Uzel si před kreslením každé dlaždice vezme
  // její masku z materiálu; kopie pro čtení v jiných bodech sdílí jeho hodnotu.
  const maskTexture = texture(maskPlaceholder()).onObjectUpdate(
    ({ material }) => material?.terrainClasses ?? maskPlaceholder(),
  );
  const full = mode === 'plny';
  const sample = Fn(() => {
    const gain = vec3(1).toVar(),
      n = normalWorldGeometry.toVar(),
      surfaceNormal = vec3(n).toVar();
    const dist = camera.sub(positionWorld).length();
    const fade = smoothstep(80, 120, dist).oneMinus().toVar();
    If(fade.greaterThan(0), () => {
      const ground = positionWorld.xz.toVar();
      // Roh dlaždice odvozený ze souřadnic sítě; čtení masky pak navazuje přes hrany dlaždic.
      const corner = ground.sub(uv().mul(CHUNK)).toVar();
      const wave = ground.div(JITTER_WAVE);
      const jitter = vec2(valueNoise(wave), valueNoise(wave.add(vec2(17.3, 5.1))))
        .sub(0.5)
        .mul(2 * MASK_JITTER);
      // Původní uzel musí zůstat v grafu, jinak by se textura dlaždice nenastavila (násobí se nulou).
      const keep = maskTexture.r.mul(0);
      const codeAt = (point) => maskTexture.sample(point.sub(corner).div(CHUNK)).r.mul(255).round().add(keep);
      // Dlážděné plochy (kód 7 a víc) mají rovnou hranu: do prolnutí přírodních povrchů nevstupují.
      const naturalAt = (point) => {
        const code = codeAt(point);
        return atlas ? code.greaterThanEqual(PLAZA_CODES.beton).select(0, code) : code;
      };
      const macroNoise = valueNoise(ground.div(MACRO_WAVE));
      const macro = smoothstep(0.25, 0.75, macroNoise).toVar();
      const p = positionWorld.mul(DETAIL_SCALE).toVar();
      const tint = vec3(0.5).toVar(),
        delta = vec3(0).toVar();
      const natural = () =>
        full
          ? blendedLayers()
          : layerInto(naturalAt(ground.add(jitter)).toVar(), tint, delta, maps, p, n, macro, false);
      const blendedLayers = () => {
        const cell = ground.add(jitter).div(BLEND_LATTICE).sub(0.5).toVar();
        const base = cell.floor().toVar(),
          f = cell.fract().toVar();
        const tap = (dx, dz) => naturalAt(base.add(vec2(dx + 0.5, dz + 0.5)).mul(BLEND_LATTICE)).toVar();
        const codes = [tap(0, 0), tap(1, 0), tap(0, 1), tap(1, 1)];
        const weights = [
          f.x.oneMinus().mul(f.y.oneMinus()),
          f.x.mul(f.y.oneMinus()),
          f.x.oneMinus().mul(f.y),
          f.x.mul(f.y),
        ].map((w) => w.toVar());
        const total = codes.map((code) =>
          weights.reduce((sum, w, j) => sum.add(codes[j].equal(code).select(w, 0)), float(0)).toVar(),
        );
        const codeA = codes[0].toVar(),
          weightA = total[0].toVar();
        for (let i = 1; i < 4; i++)
          If(total[i].greaterThan(weightA), () => {
            codeA.assign(codes[i]);
            weightA.assign(total[i]);
          });
        const codeB = codeA.toVar(),
          weightB = float(0).toVar();
        for (let i = 0; i < 4; i++)
          If(codes[i].notEqual(codeA).and(total[i].greaterThan(weightB)), () => {
            codeB.assign(codes[i]);
            weightB.assign(total[i]);
          });
        const blend = weightB.div(weightA.add(weightB).max(1e-4)).toVar();
        layerInto(codeA, tint, delta, maps, p, n, macro, true);
        If(blend.greaterThan(0.001), () => {
          const tintB = vec3(0.5).toVar(),
            deltaB = vec3(0).toVar();
          layerInto(codeB, tintB, deltaB, maps, p, n, macro, true);
          tint.assign(mix(tint, tintB, blend));
          delta.assign(mix(delta, deltaB, blend));
        });
      };
      if (atlas) {
        const exact = codeAt(ground).toVar();
        If(exact.greaterThanEqual(PLAZA_CODES.beton), () => {
          // Kód 7 betonová dlažba, 8 žulové kostky; řady podél os světa.
          const paving = pavingSample(exact.sub(PLAZA_CODES.beton).add(PAVING_LAYER.beton), ground);
          tint.assign(paving.tint);
          delta.assign(pavingDelta(paving.normal, vec2(1, 0)));
        }).Else(natural);
      } else natural();
      gain.assign(mix(vec3(1), tint.mul(2), fade.mul(0.85)));
      surfaceNormal.assign(n.add(delta.mul(fade, 0.48)).normalize());
    });
    return sampleType(gain, surfaceNormal);
  })();
  return { gain: sample.get('gain'), normal: transformNormalToView(sample.get('normal')) };
}

/**
 * Barva a odchylka normály jedné vrstvy atlasu pro kód masky (0 = bez detailu). Na svazích
 * přes 35° se fotografie promítá ze tří stran. second: druhý vzorek proti opakování.
 */
function layerInto(code, tint, delta, maps, p, n, macro, second) {
  If(code.greaterThan(0), () => {
    const layer = code
      .sub(1)
      .clamp(0, layers - 1)
      .toInt();
    const plane = (map, coordinate) => texture(map, coordinate).depth(layer).rgb;
    const top = vec2(p.x, p.z.negate()).toVar();
    const cy = plane(maps.color, top).toVar(),
      ny = plane(maps.normal, top).xy.mul(2).sub(1).toVar();
    if (second) {
      const c = Math.cos(SECOND_ANGLE),
        s = Math.sin(SECOND_ANGLE);
      const turned = vec2(top.x.mul(c).sub(top.y.mul(s)), top.x.mul(s).add(top.y.mul(c)))
        .mul(SECOND_SCALE)
        .add(vec2(0.31, 0.17));
      const n2 = plane(maps.normal, turned).xy.mul(2).sub(1);
      // Odchylku normály druhého vzorku vrátíme do natočení prvního.
      const back = vec2(n2.x.mul(c).add(n2.y.mul(s)), n2.y.mul(c).sub(n2.x.mul(s)));
      // Průměr dvou nezávislých vzorků má menší kontrast; vyrovnáme ho podle podílu obou.
      const spread = macro.mul(macro).add(macro.oneMinus().mul(macro.oneMinus())).sqrt();
      cy.assign(mix(cy, plane(maps.color, turned), macro).sub(0.5).div(spread).add(0.5));
      ny.assign(mix(ny, back, macro));
    } else {
      // Střední předvolba: jediný vzorek, velký šum mění jen sílu kontrastu.
      cy.assign(cy.sub(0.5).mul(macro.mul(0.9).add(0.55)).add(0.5));
    }
    tint.assign(cy);
    delta.assign(vec3(ny.x, 0, ny.y.negate()));
    If(n.y.lessThan(Math.cos((35 * Math.PI) / 180)), () => {
      const weights = n.abs().pow(4).toVar();
      weights.divAssign(weights.x.add(weights.y, weights.z).max(0.001));
      const sx = n.x.sign(),
        sz = n.z.sign();
      const xUv = vec2(p.z.mul(sx.negate()), p.y),
        zUv = vec2(p.x.mul(sz), p.y);
      const nx = plane(maps.normal, xUv).xy.mul(2).sub(1),
        nz = plane(maps.normal, zUv).xy.mul(2).sub(1);
      tint.assign(cy.mul(weights.y).add(plane(maps.color, xUv).mul(weights.x), plane(maps.color, zUv).mul(weights.z)));
      delta.assign(
        vec3(ny.x, 0, ny.y.negate())
          .mul(weights.y)
          .add(vec3(0, nx.y, nx.x.mul(sx.negate())).mul(weights.x), vec3(nz.x.mul(sz), nz.y, 0).mul(weights.z)),
      );
    });
  });
}

/** Detail přesně jako před E106 (?teren=puvodni, ?obraz=puvodni). */
function originalNodes(maps, mask, camera) {
  const sample = Fn(() => {
    const gain = vec3(1).toVar(),
      n = normalWorldGeometry.toVar(),
      surfaceNormal = vec3(n).toVar();
    const code = mask.r.mul(255).round().toVar();
    const dist = camera.sub(positionWorld).length();
    const fade = smoothstep(80, 120, dist).oneMinus().toVar();
    If(code.greaterThan(0).and(fade.greaterThan(0)), () => {
      const layer = code
          .sub(1)
          .clamp(0, layers - 1)
          .toInt(),
        p = positionWorld.mul(DETAIL_SCALE).toVar();
      const plane = (map, coordinate) => texture(map, coordinate).depth(layer).rgb;
      const yUv = vec2(p.x, p.z.negate()),
        cy = plane(maps.color, yUv),
        ny = plane(maps.normal, yUv).xy.mul(2).sub(1);
      const tint = cy.toVar(),
        delta = vec3(ny.x, 0, ny.y.negate()).toVar();
      If(n.y.lessThan(Math.cos((35 * Math.PI) / 180)), () => {
        const weights = n.abs().pow(4).toVar();
        weights.divAssign(weights.x.add(weights.y, weights.z).max(0.001));
        const sx = n.x.sign(),
          sz = n.z.sign();
        const xUv = vec2(p.z.mul(sx.negate()), p.y),
          zUv = vec2(p.x.mul(sz), p.y);
        const nx = plane(maps.normal, xUv).xy.mul(2).sub(1),
          nz = plane(maps.normal, zUv).xy.mul(2).sub(1);
        tint.assign(
          cy.mul(weights.y).add(plane(maps.color, xUv).mul(weights.x), plane(maps.color, zUv).mul(weights.z)),
        );
        delta.assign(
          delta
            .mul(weights.y)
            .add(vec3(0, nx.y, nx.x.mul(sx.negate())).mul(weights.x), vec3(nz.x.mul(sz), nz.y, 0).mul(weights.z)),
        );
      });
      gain.assign(mix(vec3(1), tint.mul(2), fade.mul(0.85)));
      surfaceNormal.assign(n.add(delta.mul(fade, 0.48)).normalize());
    });
    return sampleType(gain, surfaceNormal);
  })();
  return { gain: sample.get('gain'), normal: transformNormalToView(sample.get('normal')) };
}

export function terrainMaskTexture(data) {
  const size = Math.sqrt(data.length);
  const mask = new THREE.DataTexture(data, size, size, THREE.RedFormat);
  mask.needsUpdate = true;
  return mask;
}
