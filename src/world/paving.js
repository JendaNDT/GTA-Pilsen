// Dlažba z atlasu fotografií (E107): chodníky, obrubníky, náměstí, pěší zóny a plochy PLAZA.
// Barvu určuje hra (barva vrcholů nebo plochy), fotografie přidá jen kresbu kamenů a spár.
// Vzor nemizí podle velikosti bodu obrazu: o plynulé zjemnění se starají mipmapy a anizotropní
// filtrování atlasu. Za PAVING_FAR se fotografie nečte a zůstane průměrná barva.
import * as THREE from 'three/webgpu';
import {
  attribute,
  dot,
  faceDirection,
  float,
  Fn,
  If,
  int,
  mix,
  normalWorldGeometry,
  positionWorld,
  smoothstep,
  struct,
  texture,
  transformNormalToView,
  vec2,
  vec3,
  vec4,
  vertexColor,
} from 'three/tsl';
import { layerAtlas } from './layer-atlas.js';
import { SURFACE } from './material-table.js';
import { valueNoise } from './material-noise.js';
import { snowColor } from './weather-surfaces.js';
import { PAVING_FAR, PAVING_LAYER, PAVING_SIZE } from './paving-layers.js';

let maps;
export function pavingMaps() {
  maps ??= layerAtlas(
    { directory: 'paving', columns: 3, rows: 2, layers: PAVING_SIZE.length, sourceSide: 512 },
    { barva: [128, 128, 128], normaly: [128, 128, 255] },
  );
  return maps;
}

function layerSize(layer) {
  if (typeof layer === 'number') return float(PAVING_SIZE[layer]);
  let size = float(PAVING_SIZE[0]);
  for (let i = 1; i < PAVING_SIZE.length; i++) size = layer.equal(i).select(PAVING_SIZE[i], size);
  return size;
}

/**
 * Vzorek dlažby vrstvy layer (číslo nebo uzel) v místních metrech local (x podél řad, y napříč).
 * Vrací tint s průměrem 0,5 (méně barevný než fotografie) a odchylku normály v souřadnicích řad.
 */
export function pavingSample(layer, local) {
  const atlas = pavingMaps();
  const coordinate = local.div(layerSize(layer));
  const index = typeof layer === 'number' ? int(layer) : layer.toInt();
  const color = texture(atlas.barva, coordinate).depth(index).rgb;
  const normal = texture(atlas.normaly, coordinate).depth(index).xy.mul(2).sub(1);
  const luma = dot(color, vec3(0.299, 0.587, 0.114));
  return { tint: mix(vec3(luma), color, 0.45), normal };
}

/** Odchylka normály ze souřadnic řad do světa; axis = směr řad (x, z) jako jednotkový vektor. */
export function pavingDelta(normal, axis) {
  const across = vec2(axis.y.negate(), axis.x);
  const d = axis.mul(normal.x).add(across.mul(normal.y));
  return vec3(d.x, 0, d.y);
}

const walkSurface = struct({ color: 'vec3', roughness: 'float', normal: 'vec3' });

/**
 * Materiál chodníku z WalkBuf: dlažba nebo asfaltový chodník na pochozí ploše, žulový obrubník se
 * spárami po 1 m, zrno na svislých plochách. Za deště vodorovné plochy ztmavnou a lesknou se,
 * sníh se drží jen navrchu. env = sdílené uniformy z materials.js (kamera, mokro).
 */
export function makeSidewalkMaterial(env) {
  const meters = attribute('walkMeters', 'vec2'),
    info = attribute('walkInfo', 'vec4');
  const surface = Fn(() => {
    const base = vertexColor().rgb.toVar();
    // Plochy chodníku mají různé pořadí rohů; normálu natočíme ke kameře.
    const n = normalWorldGeometry.mul(faceDirection).toVar();
    const up = n.y.max(0).toVar();
    const color = base.toVar(),
      delta = vec3(0).toVar(),
      roughness = float(SURFACE.paving.roughness).toVar();
    const layer = info.x.round().toVar(),
      part = info.y.round().toVar();
    const near = env.cam.sub(positionWorld).length().lessThan(PAVING_FAR);
    If(layer.greaterThanEqual(0).and(near), () => {
      const sample = pavingSample(layer, meters);
      color.assign(base.mul(sample.tint.mul(2)));
      delta.assign(pavingDelta(sample.normal, info.zw).mul(0.45));
    });
    If(part.equal(1), () => {
      // Žulový obrubník: zrno a spáry mezi kameny po 1 m (spára mizí, když je užší než bod obrazu).
      const grain = valueNoise(positionWorld.xz.mul(9)).sub(0.5);
      const pixel = meters.x.fwidth().max(0.002);
      const gap = meters.x.add(0.5).fract().sub(0.5).abs();
      const joint = smoothstep(pixel, pixel.mul(2).add(0.006), gap).oneMinus();
      color.assign(base.mul(grain.mul(0.22).add(1), joint.mul(-0.4).add(1)));
      roughness.assign(0.78);
    });
    If(part.equal(0), () => {
      const grain = valueNoise(positionWorld.xz.add(positionWorld.y).mul(7)).sub(0.5);
      color.assign(base.mul(grain.mul(0.15).add(1)));
    });
    const wet = env.wetPaving.mul(up);
    color.mulAssign(wet.mul(-0.22).add(1));
    roughness.assign(mix(roughness, 0.32, wet));
    return walkSurface(snowColor(color, 1, up), roughness, n.add(delta.mul(up)).normalize());
  })();
  return new THREE.MeshStandardNodeMaterial({
    ...SURFACE.paving,
    side: THREE.DoubleSide,
    colorNode: vec4(surface.get('color'), 1),
    roughnessNode: surface.get('roughness'),
    normalNode: transformNormalToView(surface.get('normal')),
  });
}

/**
 * Materiál pěších zón: plochý pás jako asfalt (bez zápisu hloubky, v pořadí kreslení silnic)
 * s žulovými kostkami v řadách podél ulice (roadMeters). Barvu vrcholů čte sám, aby sníh nebyl šedý.
 */
export function makePedestrianMaterial(env) {
  const meters = attribute('roadMeters', 'vec2');
  const surface = Fn(() => {
    const base = vertexColor().rgb.toVar();
    const color = base.toVar();
    const near = env.cam.sub(positionWorld).length().lessThan(PAVING_FAR);
    If(near, () => {
      color.assign(base.mul(pavingSample(PAVING_LAYER.kostky, meters).tint.mul(2)));
    });
    color.mulAssign(env.wetPaving.mul(-0.22).add(1));
    return walkSurface(snowColor(color), mix(float(SURFACE.paving.roughness), 0.32, env.wetPaving), vec3(0, 1, 0));
  })();
  return new THREE.MeshStandardNodeMaterial({
    ...SURFACE.paving,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -6,
    colorNode: vec4(surface.get('color'), 1),
    roughnessNode: surface.get('roughness'),
    normalNode: transformNormalToView(vec3(0, 1, 0)),
  });
}
