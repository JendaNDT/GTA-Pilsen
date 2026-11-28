import { SolidBuf } from './solid-buffer.js';
import { inLawn } from './sady-layout.js';

// Jedna síť na dlaždici: dlouhé listy kosatců a orobince, při kraji i plovoucí lekníny.
export function bankPlants(world, patches, detail) {
  const buffer = new SolidBuf(),
    spacing = detail ? 1.02 : 1.68;
  for (const outline of patches) {
    const xs = outline.map((p) => p[0]),
      zs = outline.map((p) => p[1]);
    const x0 = Math.min(...xs),
      z0 = Math.min(...zs),
      x1 = Math.max(...xs),
      z1 = Math.max(...zs);
    for (let x = x0 + 0.25; x < x1; x += spacing)
      for (let z = z0 + 0.25; z < z1; z += spacing) {
        const seed = Math.sin(x * 21.7 + z * 14.3);
        const px = x + 0.22 * seed,
          pz = z + 0.21 * Math.cos(x * 8 + z);
        if (!inLawn(outline, px, pz)) continue;
        const y = world.heightAt(px, pz);
        for (let j = 0; j < (detail ? 7 : 4); j++) {
          const a = j * 2.4 + seed * 4,
            dx = Math.cos(a),
            dz = Math.sin(a);
          const h = 0.48 + 0.38 * (1 + Math.sin(j * 14.9 + px));
          const tip = [px + dx * 0.44, y + h, pz + dz * 0.44],
            base = [px + dx * 0.06, y - 0.05, pz + dz * 0.06];
          const mid = [px + dx * 0.2, y + h * 0.58, pz + dz * 0.2];
          buffer.quad(
            base,
            [mid[0] - dz * 0.065, mid[1], mid[2] + dx * 0.065],
            tip,
            [mid[0] + dz * 0.065, mid[1], mid[2] - dx * 0.065],
            j % 2 ? [0.17, 0.3, 0.09] : [0.28, 0.36, 0.12],
          );
        }
        if (detail && seed > 0.55) {
          buffer.box(px, y + 0.92, y + 1.15, pz, 0.033, [0.22, 0.12, 0.05]);
          buffer.box(px, y + 0.1, y + 0.93, pz, 0.016, [0.21, 0.29, 0.1]);
        }
        if (seed < -0.33) {
          const pad = [0.14, 0.29, 0.14],
            lily = [0.89, 0.69, 0.73];
          const a = seed * 5,
            h = y + 0.105;
          for (let j = 0; j < 7; j++) {
            const angle = a + j * 0.78,
              next = angle + 0.78;
            const at = (t) => [px + 0.32 + 0.23 * Math.cos(t), h, pz + 0.18 * Math.sin(t)];
            buffer.quad([px + 0.32, h, pz], at(next), at(angle), [px + 0.32, h, pz], pad);
          }
          if (detail && seed < -0.84)
            for (let j = 0; j < 4; j++) {
              const t = (j * Math.PI) / 2;
              buffer.quad(
                [px + 0.32, h + 0.025, pz],
                [px + 0.32 + 0.037 * Math.cos(t + 1), h + 0.042, pz + 0.037 * Math.sin(t + 1)],
                [px + 0.32 + 0.092 * Math.cos(t), h + 0.095, pz + 0.092 * Math.sin(t)],
                [px + 0.32 + 0.035 * Math.cos(t - 1), h + 0.04, pz + 0.035 * Math.sin(t - 1)],
                lily,
              );
            }
        }
      }
  }
  return buffer.geometry();
}
