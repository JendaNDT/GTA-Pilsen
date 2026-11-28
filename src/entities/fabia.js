// Vlastní plechy a optika Fabie II. Rozměry jsou v lokálních metrech vozu.
import { carPanel as face } from './car-panels.js';
import { SURFACE } from '../world/material-table.js';

const paint = [1, 1, 1],
  gasket = [0.023, 0.026, 0.028],
  chrome = [0.47, 0.5, 0.52];
const reflector = [0.23, 0.26, 0.28],
  bulb = [1, 0.97, 0.89];

// Všechny díly přídě sledují tutéž křivku od masky až k přednímu blatníku.
function nose(side, u, y, offset = 0) {
  const angle = (Math.PI / 2) * u;
  const lower = Math.max(0, 0.46 - y) * 0.19;
  return [side * (0.85 - lower + offset) * Math.sin(angle), y, 1.53 + (0.42 - lower + offset) * Math.cos(angle)];
}

function joinHeight(u) {
  return 0.871 - 0.057 * Math.max(0, (u - 0.74) / 0.26);
}

function crown(u) {
  return 0.795 + 0.074 * u * u - 0.055 * Math.max(0, (u - 0.74) / 0.26);
}

export function fabiaHood(body, panels) {
  const start = body.p.length / 3;
  for (const side of [-1, 1]) {
    const point = (u, t) => {
      const [x, y, z] = nose(side, u, crown(u));
      const back = 0.954 - 0.006 * u;
      return [x, y + (back - y) * t + 0.009 + Math.sin(t * Math.PI) * (0.021 - 0.012 * u), z + (1.035 - z) * t];
    };
    for (const [a, b] of [
      [0, 0.22],
      [0.22, 0.33],
      [0.33, 0.46],
      [0.46, 0.59],
    ]) {
      for (const [t, v] of [
        [0, 0.45],
        [0.45, 1],
      ]) {
        face(body, [point(a, t), point(b, t), point(b, v), point(a, v)], [0, 1, 0], paint);
      }
    }
  }
  panels.hood = { batch: 'body', start, count: body.p.length / 3 - start };
}

export function fabiaFrontLip(det) {
  for (const side of [-1, 1]) {
    noseBand(
      det,
      side,
      [
        [0, 0.318],
        [0.61, 0.333],
        [0.623, 0.349],
        [0, 0.334],
      ],
      0.007,
      gasket,
    );
  }
}

export function fabiaNose(body, det) {
  for (const side of [-1, 1]) {
    const outward = [side, 0, 1];
    for (let i = 0; i < 10; i++) {
      const u = i / 10,
        v = (i + 1) / 10;
      for (const [bottom, top] of [
        [0.301, 0.46],
        [0.46, null],
      ]) {
        face(
          body,
          [
            nose(side, u, bottom),
            nose(side, v, bottom),
            nose(side, v, top ?? crown(v)),
            nose(side, u, top ?? crown(u)),
          ],
          outward,
          paint,
        );
      }
      // Kapota se zvedá od chromované masky k navazujícímu příčnému řezu.
      const a = nose(side, u, crown(u)),
        b = nose(side, v, crown(v));
      const backA = [a[0], joinHeight(u), 1.525],
        backB = [b[0], joinHeight(v), 1.525];
      face(body, [a, b, backB, backA], [0, 1, 0], paint);
    }
    // Černé sání s tenkým lemem a mlhovka zasazená do lakovaného nárazníku.
    noseBand(
      det,
      side,
      [
        [0, 0.657],
        [0.255, 0.663],
        [0.288, 0.792],
        [0, 0.795],
      ],
      0.006,
      chrome,
      SURFACE.metal,
    );
    noseBand(
      det,
      side,
      [
        [0, 0.67],
        [0.247, 0.677],
        [0.272, 0.783],
        [0, 0.785],
      ],
      0.009,
      gasket,
    );
    for (const u of [0.038, 0.088, 0.139, 0.191, 0.239]) {
      nosePatch(
        det,
        side,
        [
          [u, 0.678],
          [u + 0.005, 0.678],
          [u + 0.014, 0.774],
          [u + 0.008, 0.774],
        ],
        0.013,
        reflector,
      );
    }
    noseBand(
      det,
      side,
      [
        [0, 0.344],
        [0.375, 0.35],
        [0.397, 0.423],
        [0, 0.42],
      ],
      0.005,
      gasket,
    );
    noseBand(
      det,
      side,
      [
        [0.43, 0.409],
        [0.64, 0.429],
        [0.67, 0.485],
        [0.45, 0.482],
      ],
      0.006,
      gasket,
    );
    oval(det, side, 0.568, 0.451, 0.033, 0.019, 0.011, chrome);
  }
}

function nosePatch(parts, side, points, offset, color, surface) {
  face(
    parts,
    points.map(([u, y]) => nose(side, u, y, offset)),
    [side, 0, 1],
    color,
    surface,
  );
}

// Široký pás se dělí podél nárazníku, aby tětiva neprošla lakovaným plechem.
function noseBand(parts, side, [a, b, c, d], offset, color, surface) {
  const mix = (p, q, t) => p.map((v, i) => v + (q[i] - v) * t);
  for (let i = 0; i < 6; i++) {
    nosePatch(
      parts,
      side,
      [mix(a, b, i / 6), mix(a, b, (i + 1) / 6), mix(d, c, (i + 1) / 6), mix(d, c, i / 6)],
      offset,
      color,
      surface,
    );
  }
}

function oval(parts, side, u, y, ru, ry, offset, color, steps = 10) {
  const points = Array.from({ length: steps }, (_, i) => {
    const angle = (i * 2 * Math.PI) / steps;
    return [u + ru * Math.cos(angle), y + ry * Math.sin(angle)];
  });
  nosePatch(parts, side, points, offset, color, SURFACE.metal);
}

// Pásy kopírují zakřivení blatníku. Spodní stříbrná plocha a tmavší horní lem
// dávají i při zhasnutých světlech čitelnou hloubku pod krytem.
export function fabiaLampHousings(det) {
  const sections = [
    [0.298, 0.652, 0.712],
    [0.32, 0.649, 0.75],
    [0.393, 0.655, 0.786],
    [0.51, 0.666, 0.81],
    [0.63, 0.691, 0.823],
    [0.731, 0.735, 0.826],
    [0.781, 0.794, 0.819],
  ];
  for (const side of [-1, 1]) {
    for (let i = 1; i < sections.length; i++) {
      const [u, low, high] = sections[i - 1],
        [v, low2, high2] = sections[i];
      const strip = (a, b, color, offset) =>
        nosePatch(
          det,
          side,
          [
            [u, low + (high - low) * a],
            [v, low2 + (high2 - low2) * a],
            [v, low2 + (high2 - low2) * b],
            [u, low + (high - low) * b],
          ],
          offset,
          color,
          SURFACE.glass,
        );
      strip(0, 0.09, gasket, 0.009);
      strip(0.09, 0.25, chrome, 0.01);
      strip(0.25, 0.86, reflector, 0.011);
      strip(0.86, 0.94, chrome, 0.011);
      strip(0.94, 1, gasket, 0.011);
    }
    for (const [u, y, ru, ry] of [
      [0.383, 0.714, 0.054, 0.04],
      [0.516, 0.744, 0.077, 0.054],
    ]) {
      // Šikmé plošky paraboly zachytí světlo odlišně podél horní a spodní hrany.
      const edge = (i, scale) => {
        const angle = (i * Math.PI) / 6;
        return [u + ru * scale * Math.cos(angle), y + ry * scale * Math.sin(angle)];
      };
      for (let i = 0; i < 12; i++) {
        const shade = 0.44 - 0.225 * Math.sin(((i + 0.5) * Math.PI) / 6);
        nosePatch(
          det,
          side,
          [edge(i, 1), edge(i + 1, 1), edge(i + 1, 0.34), edge(i, 0.34)],
          0.021,
          [shade * 0.95, shade, shade * 1.02],
          SURFACE.metal,
        );
      }
    }
    nosePatch(
      det,
      side,
      [
        [0.65, 0.742],
        [0.713, 0.769],
        [0.736, 0.8],
        [0.676, 0.789],
      ],
      0.018,
      [0.56, 0.29, 0.075],
      SURFACE.lamp,
    );
  }
}

export function fabiaIndicator(parts, side) {
  const rim = (i) => [0.695 + 0.033 * Math.cos((i * Math.PI) / 6), 0.778 + 0.016 * Math.sin((i * Math.PI) / 6)];
  for (let i = 0; i < 12; i++) {
    nosePatch(parts, side, [[0.695, 0.778], rim(i), rim(i + 1)], 0.027, [1, 0.38, 0.01], SURFACE.lamp);
  }
}

export function fabiaBulbs(det) {
  for (const side of [-1, 1]) {
    for (const [u, y] of [
      [0.383, 0.714],
      [0.516, 0.744],
    ]) {
      // Šest výsečí na žárovku patří k rozsvěcené části paraboly.
      for (let i = 0; i < 6; i++) {
        const rim = (j) => [u + 0.014 * Math.cos((j * Math.PI) / 3), y + 0.012 * Math.sin((j * Math.PI) / 3)];
        nosePatch(det, side, [[u, y], rim(i), rim(i + 1)], 0.032, bulb, SURFACE.lamp);
      }
    }
  }
}

function doorHandle(body, det, side, x, y, z) {
  const outline = [
    [-0.081, 0],
    [-0.063, -0.018],
    [0.039, -0.021],
    [0.072, -0.009],
    [0.071, 0.011],
    [0.048, 0.02],
    [-0.061, 0.02],
  ];
  const outside = (p) => [side * (x + 0.006), y + p[1], z + p[0]];
  face(det, outline.map(outside), [side, 0, 0], gasket);
  const grip = [
    [-0.065, 0.002],
    [-0.048, -0.006],
    [0.048, -0.007],
    [0.065, 0],
    [0.048, 0.014],
    [-0.048, 0.014],
  ];
  const back = grip.map(([dz, dy]) => [side * (x + 0.014), y + dy, z + dz]);
  const top = grip.map(([dz, dy]) => [side * (x + 0.029), y + dy * 0.73 + 0.003, z + dz * 0.9]);
  face(body, top, [side, 0, 0], paint);
  for (let i = 0; i < top.length; i++) {
    const j = (i + 1) % top.length;
    face(body, [back[i], back[j], top[j], top[i]], [side, 0, 0], paint);
  }
}

function wheelLiner(det, side, x, z, radius) {
  const lining = [0.027, 0.029, 0.03];
  const inner = side * (x - 0.29);
  const archPoint = (i, width) => {
    const angle = (i * Math.PI) / 7;
    return [width, radius + (radius + 0.066) * Math.sin(angle), z + (radius + 0.066) * Math.cos(angle)];
  };
  for (let i = 0; i < 7; i++) {
    const a = archPoint(i, inner),
      b = archPoint(i + 1, inner);
    face(det, [[inner, radius - 0.018, z], a, b], [side, 0, 0], lining);
    face(det, [a, b, archPoint(i + 1, side * (x - 0.024)), archPoint(i, side * (x - 0.024))], [0, -1, 0], lining);
  }
}

export function fabiaDoors(body, det, panels, halfWidth, pillar, chassis) {
  // Řezy zespoda nahoru: prolis plechu, přední spára a výřez kolem zadního kola.
  const rows = [
    [0.354, 0.001, 0.694, pillar + 0.025, -0.703],
    [0.39, 0.008, 0.725, pillar + 0.019, -0.714],
    [0.51, 0.015, 0.747, pillar + 0.009, -0.758],
    [0.666, 0.024, 0.762, pillar, -0.886],
    [0.747, 0.027, 0.79, pillar - 0.003, -1.09],
    [0.831, 0.017, 0.844, pillar - 0.006, -1.36],
    [0.907, 0.005, 0.875, pillar - 0.008, -1.422],
  ];
  for (const side of [-1, 1]) {
    for (const z of [-chassis.wheelZ, chassis.wheelZ]) wheelLiner(det, side, halfWidth, z, chassis.wheelR);
    for (const front of [true, false]) {
      const start = body.p.length / 3;
      const edges = rows.map(([y, depth, lead, split, tail]) => {
        const point = (z) => [side * (halfWidth + depth + 0.003), y, z];
        return [point(front ? lead : split - 0.004), point(front ? split + 0.004 : tail)];
      });
      for (let i = 1; i < edges.length; i++) {
        const [a, b] = edges[i - 1],
          [c, d] = edges[i];
        const normal = (row) => {
          const low = rows[Math.max(0, row - 1)],
            high = rows[Math.min(rows.length - 1, row + 1)];
          const slope = (high[1] - low[1]) / (high[0] - low[0]),
            length = Math.hypot(1, slope);
          return [side / length, -slope / length, 0];
        };
        const points = side > 0 ? [a, b, d, a, d, c] : [a, d, b, a, c, d];
        for (const point of points) {
          const n = normal(point === a || point === b ? i - 1 : i);
          body.vertex(...point, ...n, paint);
        }
        // Jemná hrana spáry kopíruje plech včetně oblouku podběhu.
        for (const [p, q] of front
          ? [
              [a, c],
              [b, d],
            ]
          : [[b, d]]) {
          const dx = side * 0.006;
          face(
            det,
            [
              [p[0] + dx, p[1], p[2] - 0.005],
              [p[0] + dx, p[1], p[2] + 0.005],
              [q[0] + dx, q[1], q[2] + 0.005],
              [q[0] + dx, q[1], q[2] - 0.005],
            ],
            [side, 0, 0],
            gasket,
          );
        }
      }
      // Spodní spára se zvedá k podběhům. Nahoře spoj přechází přes rameno
      // blatníku až k pryžovému těsnění bočních oken.
      const [footA, footB] = edges[0],
        [topA, topB] = edges.at(-1);
      const sill = [footA, [footA[0], 0.348, footA[2] - 0.07], [footB[0], 0.348, footB[2] + 0.07], footB];
      for (let i = 1; i < sill.length; i++) {
        const a = sill[i - 1],
          b = sill[i];
        face(det, [a, b, [b[0], b[1] + 0.007, b[2]], [a[0], a[1] + 0.007, a[2]]], [side, 0, 0], [0.1, 0.095, 0.085]);
      }
      for (const top of front ? [topA, topB] : [topB]) {
        const endZ = top[2] + (top === topA ? 0.004 : front ? 0.001 : -0.058);
        face(
          det,
          [
            [top[0], top[1], top[2] - 0.005],
            [top[0], top[1], top[2] + 0.005],
            [side * 0.802, 0.985, endZ + 0.005],
            [side * 0.802, 0.985, endZ - 0.005],
          ],
          [side, 1, 0],
          gasket,
        );
      }
      const handleZ = front ? pillar + 0.139 : -1.2;
      doorHandle(body, det, side, halfWidth + 0.024, 0.839, handleZ);
      if (front)
        panels[side > 0 ? 'rightDoor' : 'leftDoor'] = { batch: 'body', start, count: body.p.length / 3 - start };
    }
  }
}
