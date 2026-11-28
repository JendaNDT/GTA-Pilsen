// Tři kašny navazující promenády mají společný profil kamenné obruby.
import * as THREE from 'three/webgpu';

function column(m, x, z, bottom, h, r, group = 2) {
  m.add(new THREE.CylinderGeometry(r * 0.73, r, h, 7).translate(x, bottom + h / 2, z), 0xb9d5da, group);
  m.add(new THREE.SphereGeometry(r * 0.76, 7, 4).translate(x, bottom + h, z), 0xdde8e6, group);
}

function arc(m, a, b, height, r, detail, group) {
  const mid = new THREE.Vector3((a[0] + b[0]) / 2, height, (a[2] + b[2]) / 2);
  const path = new THREE.QuadraticBezierCurve3(new THREE.Vector3(...a), mid, new THREE.Vector3(...b));
  m.add(new THREE.TubeGeometry(path, detail ? 10 : 5, r, detail ? 5 : 3, false), 0xb5d6db, group);
}

function motherAndChild(m, collider) {
  const bronze = 0x484f4d;
  m.disk(0, 0.54, 0, 0.59, 0.52, 0.87, 0xa3a095);
  m.disk(0, 1.03, 0, 0.52, 0.52, 0.13, bronze);
  if (collider) {
    m.disk(0, 2, 0, 0.4, 0.29, 1.81, bronze, 8);
    return;
  }
  const limb = (a, b, r) => m.rod(a, b, r, bronze);
  for (const z of [-0.14, 0.14]) {
    m.oval(0.19, 1.15, z, 0.17, 0.062, 0.09, bronze);
    limb([0.29, 1.19, z], [0.28, 1.63, z], 0.08);
    limb([0.28, 1.63, z], [0.3, 2.0, z], 0.105);
    limb([0.03, 2.52, z], [0.015, 2.24, z * 1.4], 0.079);
    limb([0.015, 2.24, z * 1.4], [-0.2, 2.04, z * 1.3], 0.06);
    limb([-0.32, 1.18, z * 1.7], [-0.24, 1.45, z * 1.05], 0.049);
    limb([-0.24, 1.45, z * 1.05], [-0.32, 1.57, z], 0.065);
    limb([-0.39, 1.84, z * 0.6], [-0.28, 1.94, z * 1.27], 0.047);
    limb([-0.28, 1.94, z * 1.27], [-0.2, 2.04, z * 1.3], 0.043);
  }
  m.oval(0.26, 2.06, 0, 0.2, 0.26, 0.23, bronze);
  m.oval(0.13, 2.34, 0, 0.22, 0.39, 0.22, bronze, 0.4);
  m.oval(-0.08, 2.73, 0, 0.149, 0.184, 0.147, bronze, 0.3);
  m.oval(-0.34, 1.65, 0, 0.106, 0.24, 0.116, bronze, 0.36);
  m.oval(-0.47, 1.91, 0, 0.131, 0.134, 0.128, bronze, -0.3);
}

export function gardenFountain(m, spec, detail, flow, collider) {
  const { rx, rz, id } = spec,
    n = collider ? 20 : detail ? 64 : 32,
    museum = id === 'muzeum',
    matka = id === 'matka';
  const lip = museum ? 0.54 : 0.31,
    top = matka ? 0.2 : 0.37;
  const profile = [
    [rx, -0.85],
    [rx, 0.09],
    [rx - 0.1, top - 0.08],
    [rx - 0.16, top],
    [rx - lip, top],
    [rx - lip - 0.05, 0.12],
  ];
  const ring = new THREE.LatheGeometry(
    profile.map(([x, y]) => new THREE.Vector2(x, y)),
    n,
  );
  m.add(ring.scale(1, 1, rz / rx), museum ? 0xbab7a8 : matka ? 0x9b978d : 0xaaa19b);
  m.add(new THREE.CylinderGeometry(rx - lip, rx - lip, 0.16, n).scale(1, 1, rz / rx).translate(0, 0.035, 0), 0x8d8c80);
  m.add(
    new THREE.CylinderGeometry(rx - lip, rx - lip, 0.035, n).scale(1, 1, rz / rx).translate(0, 0.145, 0),
    0x507f76,
    1,
  );
  if (matka) motherAndChild(m, collider);
  if (id === 'corso') {
    for (const x of [-5.2, 5.2]) {
      m.box(x, 0.49, -0.5, 0.26, 1.04, 0.29, 0x646764);
      if (!collider) m.box(x, 0.81, -0.34, 0.2, 0.28, 0.015, 0x393d3b);
    }
  }
  if (!flow || collider) return;
  if (museum) {
    // Čtyři sektory tvoří různě vysoké vějíře směrem ke středu oválu.
    const count = detail ? 96 : 40;
    for (let j = 0; j < count; j++) {
      const a = (j * 2 * Math.PI) / count,
        x = (rx - 0.85) * Math.cos(a),
        z = (rz - 0.62) * Math.sin(a);
      const h = 1.35 + 0.7 * Math.cos(2 * a - 0.8);
      arc(
        m,
        [x, 0.17, z],
        [x * 0.37, 0.17, z * 0.37],
        h * 2,
        detail ? 0.029 : 0.038,
        detail,
        3 + Math.floor((j * 4) / count),
      );
    }
  } else if (matka) {
    for (let j = 0; j < 12; j++) {
      const a = (j * Math.PI) / 6;
      column(m, 1.2 * Math.cos(a), 1.2 * Math.sin(a), 0.15, 0.78 + 0.35 * Math.cos(a), 0.055);
    }
  } else {
    for (const [count, r, height] of [
      [6, 1.7, 1.12],
      [3, 0.78, 1.72],
      [1, 0, 2.45],
    ])
      for (let j = 0; j < count; j++)
        column(
          m,
          r * Math.cos((j * 2 * Math.PI) / count),
          r * Math.sin((j * 2 * Math.PI) / count),
          0.14,
          height,
          0.068,
          count === 6 ? 3 : count === 3 ? 4 : 5,
        );
  }
}

export function civicStatue(m, id, collider) {
  const mayor = id === 'kopecky',
    foot = mayor ? 2.18 : 1.58,
    tint = mayor ? 0x978f7f : 0x484f49;
  m.box(0, 0.055, 0, mayor ? 2.55 : 3.05, 0.19, mayor ? 2.45 : 2.55, 0xb1a79b);
  m.box(0, foot / 2 + 0.08, 0, 1.12, foot - 0.1, 1.05, mayor ? 0xb7aa96 : 0x838680);
  if (mayor) {
    m.box(0, foot - 0.21, 0, 1.34, 0.33, 1.21, 0xb5aa94);
    m.box(0, foot + 0.015, 0, 1.45, 0.12, 1.3, 0x8d8273);
    m.box(0, foot * 0.54, 0.533, 0.75, 0.47, 0.027, 0x56584f);
  }
  if (collider) {
    m.disk(0, foot + 1.0, 0, 0.39, 0.24, 2.03, tint, 8);
    return;
  }
  const limb = (a, b, r) => m.rod(a, b, r, tint);
  for (const side of [-1, 1]) {
    const x = side * 0.16;
    m.oval(x, foot + 0.1, 0.047, 0.12, 0.085, 0.2, tint);
    limb([x, foot + 0.16, 0], [x, foot + 0.67, 0.006], 0.104);
    limb([x, foot + 0.67, 0.006], [x * 0.85, foot + 1, 0], 0.13);
  }
  m.oval(0, foot + 1.25, 0, 0.29, 0.45, 0.2, tint);
  m.oval(0, foot + 1.82, 0, 0.16, 0.205, 0.145, tint);
  m.oval(0, foot + 1.94, -0.035, 0.16, 0.11, 0.14, tint);
  if (mayor) {
    m.box(-0.44, foot + 0.69, 0, 0.25, 1.3, 0.27, tint);
    limb([-0.24, foot + 1.55, 0], [-0.43, foot + 1.26, 0.06], 0.095);
    limb([0.24, foot + 1.55, 0], [0.43, foot + 1.28, 0.01], 0.092);
    limb([0.43, foot + 1.28, 0.01], [0.22, foot + 1.16, 0.11], 0.081);
  } else {
    m.add(new THREE.CylinderGeometry(0.29, 0.39, 1.02, 12).scale(1, 1, 0.68).translate(0.05, foot + 1, -0.035), tint);
    limb([-0.22, foot + 1.57, 0], [-0.3, foot + 1.22, 0.13], 0.103);
    limb([-0.3, foot + 1.22, 0.13], [-0.16, foot + 1.46, 0.26], 0.082);
    limb([0.21, foot + 1.56, 0], [0.28, foot + 1.2, 0.11], 0.104);
    limb([0.28, foot + 1.2, 0.11], [0.06, foot + 1.22, 0.21], 0.083);
  }
}

export function leafArches(m, detail) {
  const n = 7,
    span = 3.2,
    metal = 0x405342,
    segments = detail ? 10 : 6;
  for (let j = 0; j < n; j++) {
    const x = (j - (n - 1) / 2) * span;
    m.rod([x - span / 2, 0, 0], [x - span / 2, 1.55, 0], 0.052, metal);
    for (let k = 0; k < segments; k++) {
      const at = (t) => [x + (span / 2) * Math.cos(t), 1.54 + 1.32 * Math.sin(t), 0];
      const a = (k * Math.PI) / segments,
        b = ((k + 1) * Math.PI) / segments;
      m.rod(at(a), at(b), 0.052, metal);
      if (detail || k % 2 === 0) {
        const [u, y] = at((a + b) / 2);
        m.oval(u, y + 0.1, 0.02, 0.32, 0.22, 0.27, k % 3 === 0 ? 0x577448 : 0x426440);
      }
    }
    m.oval(x - span / 2, 0.85, 0, 0.25, 0.85, 0.23, 0x58764b);
  }
  m.rod([(n * span) / 2, 0, 0], [(n * span) / 2, 1.55, 0], 0.052, metal);
}
