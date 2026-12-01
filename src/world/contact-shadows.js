// Krátké kontaktní stíny v obrazovém prostoru: přitisknou kola aut, boty chodců,
// obrubníky a lavičky k zemi tam, kde kaskádová mapa stínů odsadí stín o několik centimetrů.
import { Matrix4, Vector3 } from 'three/webgpu';
import {
  Fn,
  If,
  Loop,
  float,
  getScreenPositionFromClip,
  getViewPosition,
  isBackgroundDepth,
  mix,
  screenCoordinate,
  smoothstep,
  uniform,
  uv,
  vec2,
  vec4,
} from 'three/tsl';
import { clamp01 } from '../util/math.js';
import { env } from './materials.js';
import { cloudCover } from './weather-surfaces.js';

const STEPS = 8;

function smooth(a, b, x) {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** Určuje, zda jsou kontaktní stíny z adresy hry povolené (vypne ?efekty=0 nebo ?kontakty=0). */
export function contactShadowsAllowed(params) {
  return params?.get?.('efekty') !== '0' && params?.get?.('kontakty') !== '0';
}

/** Čistý výpočet síly kontaktních stínů podle výšky slunce, noci a oblačnosti. */
export function contactShadowStrength(sunElevation, night, cloud = 0.41) {
  const sunUp = smooth(0.03, 0.16, sunElevation) * (1 - clamp01(night));
  if (sunUp <= 0) return 0;
  const overcast = 1 - 0.35 * clamp01((cloud - 0.55) / 0.45);
  return 0.46 * sunUp * overcast;
}

export class ContactShadows {
  constructor(depth, camera, environment) {
    this.depth = depth;
    this.camera = camera;
    this.environment = environment;
    this.enabled = true;
    this.sunView = uniform(new Vector3(0, 1, 0));
    this.strength = uniform(0);
    this.proj = uniform(new Matrix4());
    this.invProj = uniform(new Matrix4());
    this._dir = new Vector3();
  }

  update() {
    if (!this.enabled || !this.environment) {
      this.strength.value = 0;
      return;
    }
    const sunDir = this.environment.sunDir;
    const strength = contactShadowStrength(sunDir.y, env.night.value, cloudCover.value);
    this.strength.value = strength;
    if (strength <= 0.001) return;
    this.proj.value.copy(this.camera.projectionMatrix);
    this.invProj.value.copy(this.camera.projectionMatrixInverse);
    this._dir.copy(sunDir).transformDirection(this.camera.matrixWorldInverse).normalize();
    this.sunView.value.copy(this._dir);
  }

  apply(image) {
    const depth = this.depth;
    const sunView = this.sunView;
    const strength = this.strength;
    const proj = this.proj;
    const invProj = this.invProj;
    return Fn(() => {
      const out = image.rgb.toVar();
      If(strength.greaterThan(0.001), () => {
        const d0 = depth.sample(uv()).r.toVar();
        If(isBackgroundDepth(d0).not(), () => {
          const pos = getViewPosition(uv(), d0, invProj).toVar();
          const dist = pos.z.negate().toVar();
          const distFade = smoothstep(50, 24, dist).toVar();
          If(distFade.greaterThan(0.001), () => {
            const distT = smoothstep(4, 34, dist).toVar();
            const stepLen = mix(0.036, 0.092, distT).toVar();
            const bias = mix(0.024, 0.055, distT).toVar();
            const thickness = mix(0.26, 0.44, distT).toVar();
            const jitter = screenCoordinate.xy
              .dot(vec2(0.06711056, 0.00583715))
              .fract()
              .mul(52.9829189)
              .fract()
              .mul(0.55)
              .add(0.45);
            const occ = float(0).toVar();
            Loop(STEPS, ({ i }) => {
              const p = pos.add(sunView.mul(float(i).add(jitter).mul(stepLen))).toVar();
              const clip = proj.mul(vec4(p, 1)).toVar();
              const sampleUV = getScreenPositionFromClip(clip).toVar();
              const inside = clip.w
                .greaterThan(0.01)
                .and(
                  sampleUV.x.greaterThanEqual(0),
                  sampleUV.x.lessThanEqual(1),
                  sampleUV.y.greaterThanEqual(0),
                  sampleUV.y.lessThanEqual(1),
                );
              If(inside, () => {
                const sd = depth.sample(sampleUV).r.toVar();
                If(isBackgroundDepth(sd).not(), () => {
                  const hitZ = getViewPosition(sampleUV, sd, invProj).z;
                  const delta = hitZ.sub(p.z);
                  const hit = smoothstep(bias, bias.add(0.038), delta).mul(
                    smoothstep(thickness, thickness.mul(0.32), delta),
                  );
                  occ.addAssign(hit);
                });
              });
            });
            const softOcc = occ.div(2.4).clamp(0, 1);
            const shade = mix(1, float(1).sub(strength.mul(distFade)), softOcc);
            out.mulAssign(shade);
          });
        });
      });
      return vec4(out, image.a);
    })();
  }
}
