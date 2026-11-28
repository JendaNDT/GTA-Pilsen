import * as THREE from 'three/webgpu';
import {
  BALL_RADIUS,
  BALL_STARTS,
  CUSHIONS,
  HALF_LENGTH,
  HALF_WIDTH,
  POCKET_RADIUS,
  POCKETS,
} from '../physics/pool-table.js';

// Jemný vzor sukna kreslíme jednou pro celou hernu, bez externí textury.
function baize() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#287c66';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    for (let x = y % 4; x < 256; x += 4) {
      const shade = (x * 17 + y * 31 + (x ^ y)) % 9;
      ctx.fillStyle = shade < 5 ? '#ffffff10' : '#001c1916';
      ctx.fillRect(x, y, 2, 1);
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(4, 8);
  map.anisotropy = 4;
  return map;
}

export function createPoolModel() {
  const group = new THREE.Group();
  group.position.set(2.27, 0.81, 1.8);
  const material = (color, roughness = 0.65) => new THREE.MeshStandardMaterial({ color, roughness });
  const wood = material(0x663c28),
    felt = new THREE.MeshStandardMaterial({ map: baize(), roughness: 0.97 }),
    rubber = material(0x125644);
  const brass = material(0xc29960, 0.3),
    dark = material(0x171c19),
    ivory = material(0xece1bd);
  function part(geometry, finish, x, y, z, parent = group) {
    const mesh = new THREE.Mesh(geometry, finish);
    mesh.position.set(x, y, z);
    parent.add(mesh);
    return mesh;
  }
  function box(finish, w, h, l, x, y, z) {
    return part(new THREE.BoxGeometry(w, h, l), finish, x, y, z);
  }
  box(wood, 1.39, 0.17, 2.55, 0, -0.105, 0);
  box(felt, 1.3, 0.03, 2.44, 0, -0.015, 0);
  for (const dx of [-0.47, 0.47])
    for (const dz of [-0.96, 0.96]) {
      box(wood, 0.13, 0.75, 0.13, dx, -0.48, dz);
      box(brass, 0.14, 0.035, 0.14, dx, -0.79, dz);
    }
  for (const { x, z, hx, hz } of CUSHIONS) {
    box(rubber, hx * 2, 0.038, hz * 2, x, 0.014, z);
    const long = x !== 0;
    box(
      wood,
      long ? 0.065 : hx * 2,
      0.052,
      long ? hz * 2 : 0.065,
      x + Math.sign(x) * (long ? 0.057 : 0),
      0.008,
      z + (long ? 0 : Math.sign(z) * 0.057),
    );
  }
  for (const { x, z } of POCKETS) {
    part(new THREE.CylinderGeometry(POCKET_RADIUS + 0.012, POCKET_RADIUS + 0.012, 0.011, 24), brass, x, 0.009, z);
    part(new THREE.CylinderGeometry(POCKET_RADIUS, POCKET_RADIUS, 0.012, 24), dark, x, 0.016, z);
  }
  const chalk = new THREE.MeshBasicMaterial({ color: 0x80a690, transparent: true, opacity: 0.5 });
  box(chalk, HALF_WIDTH * 2, 0.001, 0.003, 0, 0.001, -0.55);
  const inlay = new THREE.BoxGeometry(0.013, 0.004, 0.013);
  for (const side of [-1, 1]) {
    for (const n of [-3, -2, -1, 1, 2, 3]) {
      part(inlay, ivory, side * (HALF_WIDTH + 0.095), 0.036, (n * HALF_LENGTH) / 4).rotation.y = Math.PI / 4;
    }
    for (const n of [-1, 0, 1]) {
      part(inlay, ivory, (n * HALF_WIDTH) / 2, 0.036, side * (HALF_LENGTH + 0.095)).rotation.y = Math.PI / 4;
    }
  }
  const sphere = new THREE.SphereGeometry(BALL_RADIUS, 18, 12);
  const shadow = new THREE.MeshBasicMaterial({ color: 0x0c4a38, transparent: true, opacity: 0.42, depthWrite: false });
  const shadowDisc = new THREE.CircleGeometry(BALL_RADIUS * 1.04, 20);
  const colors = [0xfff7e7, 0xe8a82d, 0x2558a2, 0xb63131, 0x7940ac, 0xe06b23, 0x257250, 0x7d2634, 0x15181a];
  const stripe = new THREE.SphereGeometry(BALL_RADIUS * 1.006, 18, 8, 0, Math.PI * 2, Math.PI / 3, Math.PI / 3);
  stripe.rotateZ(Math.PI / 2);
  const balls = Array.from({ length: 16 }, (_, i) => {
    const [x, z] = BALL_STARTS[i] ?? [0, 0];
    const ball = part(sphere, material(colors[i > 8 ? 0 : i], 0.22), x, BALL_RADIUS, z);
    ball.visible = i < BALL_STARTS.length;
    if (i > 8) part(stripe, material(colors[i - 8], 0.22), 0, 0, 0, ball);
    const contact = part(shadowDisc, shadow, 0.003, -BALL_RADIUS + 0.002, 0.002, ball);
    contact.rotation.x = -Math.PI / 2;
    if (i) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 64;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff2d8';
      ctx.fillRect(0, 0, 64, 64);
      ctx.fillStyle = '#202925';
      ctx.font = 'bold 54px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(String(i), 32, 51);
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      const number = part(
        new THREE.CircleGeometry(0.014, 20),
        new THREE.MeshBasicMaterial({ map }),
        0,
        BALL_RADIUS,
        0,
        ball,
      );
      number.rotation.x = -Math.PI / 2;
    }
    return ball;
  });
  const cue = new THREE.Group();
  group.add(cue);
  const shaft = part(new THREE.CylinderGeometry(0.005, 0.012, 0.7, 12), material(0xd5aa6f), -0.42, 0, 0, cue);
  shaft.rotation.z = -Math.PI / 2;
  const grip = part(new THREE.CylinderGeometry(0.012, 0.014, 0.2, 12), wood, -0.87, 0, 0, cue);
  grip.rotation.z = -Math.PI / 2;
  const tip = part(new THREE.CylinderGeometry(0.005, 0.005, 0.008, 10), material(0x83bac0), -0.069, 0, 0, cue);
  tip.rotation.z = -Math.PI / 2;
  const guide = part(
    new THREE.BoxGeometry(1, 0.001, 0.006),
    new THREE.MeshBasicMaterial({ color: 0xf3efcf, transparent: true, opacity: 0.76 }),
    0,
    -0.025,
    0,
    cue,
  );
  cue.visible = false;
  return { group, balls, cue, guide };
}
