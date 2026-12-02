import { Fn, If, mix, normalWorldGeometry, renderGroup, smoothstep, uniform, vec3 } from 'three/tsl';

export const snowDepth = uniform(0).setGroup(renderGroup);
export const weatherFog = uniform(0).setGroup(renderGroup);
export const cloudCover = uniform(0.41).setGroup(renderGroup);

/** up: svislá složka normály (oboustranné plochy předají normálu natočenou ke kameře). */
export function snowColor(color, exposure = 1, up = normalWorldGeometry.y) {
  return Fn(() => {
    const result = color.toVar();
    // Za sucha se sklon povrchu ani vliv sněhové pokrývky nevyhodnocují.
    If(snowDepth.greaterThan(0), () => {
      const coverage = smoothstep(0.17, 0.88, up).mul(snowDepth, exposure);
      result.assign(mix(result, vec3(0.79, 0.85, 0.9), coverage));
    });
    return result;
  })();
}
