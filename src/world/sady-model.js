import { fountainContact, fountainSurface, fountainRay } from './fountain-site.js';
import * as THREE from 'three/webgpu';
import { attribute, color, mix, positionLocal, positionWorld, sin, vec2, vec3, vertexColor } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { valueNoise } from './material-noise.js';
import { bridgeRails, easternFeature, roundMask } from './strouha-model.js';
import { easternSites, reedBeds } from './strouha-layout.js';
import { bankPlants } from './strouha-plants.js';
import { civicStatue, gardenFountain, leafArches } from './kopecky-fountains.js';
import { beds, benches, features } from './sady-layout.js';
import { streetFixtures, drawStreetFixture } from './street-furniture.js';
import { SolidBuf } from './solid-buffer.js';
import { attachRoadFurniture } from './road-furniture.js';
import { Octree } from 'three/addons/math/Octree.js';

// Spojení vlastních tvarů do jedné sítě. Druh povrchu rozlišuje kámen, hladinu a proud.
function parts(detail) {
  const items = [];
  function add(geometry, tint, type = 0) {
    const geo = geometry.index ? geometry.toNonIndexed() : geometry;
    if (geo !== geometry) geometry.dispose();
    geo.deleteAttribute('uv');
    if (tint === undefined) {
      items.push(geo);
      return;
    }
    const n = geo.attributes.position.count,
      c = new THREE.Color(tint),
      rgb = new Float32Array(n * 3);
    for (let j = 0; j < rgb.length; j += 3) {
      rgb[j] = c.r;
      rgb[j + 1] = c.g;
      rgb[j + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    geo.setAttribute('wet', new THREE.Float32BufferAttribute(new Float32Array(n).fill(type), 1));
    items.push(geo);
  }
  function box(x, y, z, w, h, d, tint, rotation = 0) {
    add(new THREE.BoxGeometry(w, h, d).rotateY(rotation).translate(x, y, z), tint);
  }
  function disk(x, y, z, base, top, h, tint, n = 32, type = 0) {
    add(new THREE.CylinderGeometry(top, base, h, n).translate(x, y, z), tint, type);
  }
  function oval(x, y, z, rx, ry, rz, tint, angle = 0) {
    add(
      new THREE.SphereGeometry(1, detail ? 10 : 6, detail ? 7 : 4).scale(rx, ry, rz).rotateZ(angle).translate(x, y, z),
      tint,
    );
  }
  function rod(a, b, r, tint, type = 0) {
    const ax = new THREE.Vector3(...a),
      bx = new THREE.Vector3(...b),
      dir = bx.clone().sub(ax);
    const g = new THREE.CylinderGeometry(r, r, dir.length(), 6);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    const mid = ax.add(bx).multiplyScalar(0.5);
    add(g.translate(mid.x, mid.y, mid.z), tint, type);
  }
  function finish() {
    const geo = mergeGeometries(items);
    for (const item of items) item.dispose();
    return geo;
  }
  return { add, box, disk, oval, rod, finish };
}

function rusalka(m, detail, flow, collider) {
  const w = 9.1,
    d = 9.25,
    lip = 0.36,
    stone = 0x817e77;
  // Nádrž má dno i čtyři samostatné obruby. Hladina leží pod jejich horní hranou.
  m.box(0, -0.36, 0, w, 0.74, d, stone);
  for (const sign of [-1, 1]) {
    m.box(0, 0.12, (sign * (d - lip)) / 2, w, 0.24, lip, stone);
    m.box((sign * (w - lip)) / 2, 0.12, 0, lip, 0.24, d - 2 * lip, stone);
  }
  m.add(new THREE.PlaneGeometry(w - 2 * lip, d - 2 * lip).rotateX(-Math.PI / 2).translate(0, 0.14, 0), 0x3b6459, 1);
  m.disk(0, 0.38, 0, 0.62, 0.54, 0.6, 0x897448);
  // Tři mělké reliéfy se rozevírají kolem trojbokého kamenného jádra.
  m.add(new THREE.CylinderGeometry(1.13, 1.02, 2.18, 3).rotateY(Math.PI / 3).translate(0, 1.66, 0), 0x786952);
  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * Math.PI) / 3;
    const side = parts(detail);
    side.box(0, 1.72, 0.47, 1.69, 2.1, 0.24, 0x71634d);
    if (collider) {
      m.add(side.finish().rotateY(a));
      continue;
    }
    if (i < 2) {
      const k = i === 0 ? 1 : -1;
      side.oval(0.07 * k, 2.35, 0.64, 0.15, 0.21, 0.09, 0x9b8561);
      const robe = new THREE.Shape();
      robe.moveTo(-0.11, 2.19);
      robe.bezierCurveTo(-0.36, 2.05, -0.15, 1.89, -0.19, 1.74);
      robe.bezierCurveTo(-0.23, 1.5, -0.43, 1.13, -0.52, 1.0);
      robe.quadraticCurveTo(-0.29, 0.9, -0.14, 1.0);
      robe.quadraticCurveTo(0.01, 0.94, 0.17, 1.01);
      robe.quadraticCurveTo(0.25, 0.96, 0.36, 1.04);
      robe.bezierCurveTo(0.22, 1.43, 0.13, 1.64, 0.12, 1.8);
      robe.quadraticCurveTo(0.36, 2.02, 0.14, 2.19);
      robe.closePath();
      const relief = new THREE.ExtrudeGeometry(robe, {
        depth: 0.045,
        bevelEnabled: true,
        bevelThickness: 0.022,
        bevelSize: 0.024,
        bevelSegments: 1,
        curveSegments: 5,
      });
      if (k < 0) relief.rotateY(Math.PI);
      side.add(relief.translate(0, 0, k < 0 ? 0.71 : 0.64), 0x96846c);
      for (const shift of [-0.17, 0.05, 0.2]) {
        const fold = new THREE.CatmullRomCurve3(
          [
            [shift * 0.2, 1.84, 0.715],
            [shift * 0.65 - 0.04, 1.52, 0.73],
            [shift * 1.55 - 0.03, 1.05, 0.715],
          ].map(([u, h, v]) => new THREE.Vector3(k * u, h, v)),
        );
        side.add(new THREE.TubeGeometry(fold, 6, 0.021, 4, false), 0xb19b7a);
      }
      side.rod([0.15 * k, 2.09, 0.68], [0.34 * k, 2.17, 0.72], 0.064, 0xa39070);
      side.rod([0.34 * k, 2.17, 0.72], [0.46 * k, 2.39, 0.7], 0.052, 0xad9978);
      side.rod([-0.13 * k, 2.11, 0.68], [-0.39 * k, 1.97, 0.72], 0.065, 0x998462);
      side.rod([-0.39 * k, 1.97, 0.72], [-0.51 * k, 2.09, 0.7], 0.052, 0xa39070);
    }
    for (let k = 0; k < (detail ? 4 : 2); k++) {
      const curve = new THREE.CatmullRomCurve3(
        [
          [-0.62, 1.0 + k * 0.13, 0.63],
          [-0.38, 1.55 + k * 0.12, 0.65],
          [0.28, 1.63 + k * 0.17, 0.64],
          [0.62, 2.16 + k * 0.12, 0.63],
        ].map((p) => new THREE.Vector3(...p)),
      );
      side.add(new THREE.TubeGeometry(curve, detail ? 12 : 6, 0.035, 4, false), 0x998464);
    }
    m.add(side.finish().rotateY(a));
    if (flow) {
      const at = (u, y, v) => [u * Math.cos(a) + v * Math.sin(a), y, -u * Math.sin(a) + v * Math.cos(a)];
      for (const u of [-0.62, 0.58]) m.rod(at(u, 0.69, 0.6), at(u, 0.14, 0.61), 0.019, 0xb7d5c9, 2);
    }
  }
}

function leknin(m, detail, flow, collider) {
  const n = collider ? 12 : detail ? 48 : 24;
  m.disk(0, 0.08, 0, 1.14, 1.14, 0.19, 0x8e9291, n);
  for (let i = 0; !collider && i < 12; i++) {
    const a = (i * Math.PI) / 6;
    m.rod(
      [0.43 * Math.cos(a), 0.177, 0.43 * Math.sin(a)],
      [1.12 * Math.cos(a), 0.177, 1.12 * Math.sin(a)],
      0.008,
      0x727675,
    );
  }
  m.disk(0, 0.28, 0, 0.34, 0.36, 0.22, 0x706a65);
  // Vyseknuté části mramoru po obvodu společné prohlubně připomínají listy leknínu.
  for (const [start, end, peak, tint] of [
    [0.13, 2.74, 0.89, 0xaa9691],
    [2.95, 4.27, 0.97, 0xbaaaa2],
    [4.49, 6.18, 0.82, 0x99877f],
  ]) {
    const shape = new THREE.Shape();
    shape.absarc(0, 0, 0.47, start, end, false);
    shape.absarc(0, 0, 0.16, end, start, true);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 1,
      bevelEnabled: false,
      curveSegments: collider ? 3 : detail ? 18 : 8,
    });
    const pos = geo.attributes.position;
    for (let j = 0; j < pos.count; j++) {
      const x = pos.getX(j),
        z = pos.getY(j);
      const h = 0.58 + ((peak - 0.58) * (Math.hypot(x, z) - 0.16)) / 0.31 + 0.09 * x;
      pos.setXYZ(j, x, pos.getZ(j) > 0.5 ? h : 0.34, -z);
    }
    geo.computeVertexNormals();
    m.add(geo, tint);
  }
  m.disk(0, 0.55, 0, 0.19, 0.19, 0.035, 0x5f7772, 24, 1);
  if (collider) return;
  m.oval(0.06, 0.64, 0.04, 0.047, 0.064, 0.047, 0x756747);
  if (flow) {
    const arc = new THREE.CatmullRomCurve3(
      [
        [0.06, 0.69, 0.04],
        [0.025, 0.77, 0.01],
        [-0.035, 0.77, -0.025],
        [-0.1, 0.58, -0.07],
      ].map((p) => new THREE.Vector3(...p)),
    );
    m.add(new THREE.TubeGeometry(arc, 10, 0.012, 5, false), 0xc1ddd9, 2);
  }
}

function monument(m, collider) {
  for (const [y, w, h, c] of [
    [0.08, 2.75, 0.28, 0xa19685],
    [0.32, 2.28, 0.25, 0xc5bba9],
    [0.53, 1.9, 0.2, 0xa59a89],
    [1.42, 1.54, 1.62, 0xb7aa93],
    [2.29, 1.74, 0.15, 0xb3a58e],
    [2.44, 1.88, 0.16, 0xc4b8a2],
  ])
    m.box(0, y, 0, w, h, w, c);
  const bronze = 0x555b50;
  if (collider) {
    m.disk(0, 3.23, 0, 0.45, 0.29, 1.44, bronze, 8);
    m.disk(0, 4.23, 0, 0.29, 0.15, 0.83, bronze, 8);
    return;
  }
  m.oval(-0.16, 2.6, 0.08, 0.17, 0.1, 0.28, bronze);
  m.oval(0.16, 2.6, 0.04, 0.16, 0.1, 0.25, bronze);
  m.add(new THREE.CylinderGeometry(0.27, 0.48, 1.08, 14).scale(1, 1, 0.68).translate(0, 3.15, 0), bronze);
  m.oval(0, 3.89, 0, 0.35, 0.44, 0.24, bronze);
  m.oval(0, 4.43, 0.025, 0.18, 0.24, 0.18, bronze);
  m.rod([-0.27, 4.07, 0], [-0.33, 3.72, 0.16], 0.115, bronze);
  m.rod([-0.33, 3.72, 0.16], [-0.06, 3.77, 0.31], 0.09, bronze);
  m.rod([0.27, 4.07, 0], [0.34, 3.5, 0.11], 0.11, bronze);
  m.box(-0.09, 3.79, 0.3, 0.32, 0.075, 0.25, 0x696b59, -0.18);
}

const easternIds = new Set(easternSites.map((site) => site.id));

export function featureGeometry(spec, detail, flow, collider = false) {
  const model = parts(detail);
  if (easternIds.has(spec.id)) easternFeature(model, spec, detail, collider);
  else if (spec.id === 'rusalka') rusalka(model, detail, flow, collider);
  else if (spec.id === 'leknin') leknin(model, detail, flow, collider);
  else if (spec.id === 'smetana') monument(model, collider);
  else if (spec.id === 'bedrich' || spec.id === 'kopecky') civicStatue(model, spec.id, collider);
  else if (spec.id === 'loubi') {
    if (collider) {
      for (let i = 0; i < 8; i++) model.box((i - 3.5) * 3.2, 0.8, 0, 0.16, 1.6, 0.16, 0x405342);
      model.box(0, 2.82, 0, 22.4, 0.19, 0.15, 0x405342);
    } else leafArches(model, detail);
  } else gardenFountain(model, spec, detail, flow, collider);
  const geometry = model.finish();
  if (['kouzelnice', 'ptak', 'ryba'].includes(spec.id)) roundMask(geometry);
  return geometry.rotateY(-spec.angle);
}

function flowerBed(world, bed, detail) {
  const [x, z, rx, rz, yaw] = bed,
    cs = Math.cos(yaw),
    sn = Math.sin(yaw);
  const buf = new SolidBuf();
  const at = (u, v, h) => {
    const px = x + u * cs - v * sn,
      pz = z + u * sn + v * cs;
    return [px, world.heightAt(px, pz) + h, pz];
  };
  const leaf = [0.095, 0.205, 0.064],
    edging = [0.19, 0.225, 0.095];
  const palette = [
    [0.72, 0.25, 0.13],
    [0.92, 0.68, 0.28],
    [0.81, 0.72, 0.63],
    [0.46, 0.25, 0.52],
  ];
  const slices = 30,
    center = at(0, 0, 0.12);
  for (let i = 0; i < slices; i++) {
    const a = (i * 2 * Math.PI) / slices,
      b = ((i + 1) * 2 * Math.PI) / slices;
    const rim = (t, s, h) => at(rx * s * Math.cos(t), rz * s * Math.sin(t), h);
    buf.quad(center, rim(b, 0.93, 0.14), rim(a, 0.93, 0.14), center, leaf);
    buf.quad(rim(a, 0.93, 0.14), rim(b, 0.93, 0.14), rim(b, 1, 0.035), rim(a, 1, 0.035), edging);
  }
  const step = detail ? 0.47 : 0.72;
  for (let row = 0; row * step < rz * 2; row++)
    for (let col = 0; col * step < rx * 2; col++) {
      const noise = Math.sin(row * 37 + col * 19 + x);
      const u = -rx + (col + 0.4 + noise * 0.17) * step,
        v = -rz + (row + 0.5 + 0.22 * Math.cos(col * 19)) * step;
      if ((u / rx) ** 2 + (v / rz) ** 2 > 0.82) continue;
      const tint = palette[(Math.floor((v / rz + 1) * 2.4 + 0.52 * Math.sin((u / rx) * 4)) + 4) % 4];
      const h = 0.25 + 0.11 * (1 + noise),
        width = step * 0.45,
        apex = at(u, v, h + 0.055);
      for (let j = 0; j < 3; j++) {
        const a = (j * Math.PI * 2) / 3 + noise * 2,
          cu = u + width * 0.46 * Math.cos(a),
          cv = v + width * 0.46 * Math.sin(a);
        const leafTip = at(cu + width * 0.6 * Math.cos(a), cv + width * 0.6 * Math.sin(a), h - 0.045);
        buf.quad(
          at(cu - width * 0.38 * Math.sin(a), cv + width * 0.38 * Math.cos(a), h - 0.035),
          apex,
          at(cu + width * 0.38 * Math.sin(a), cv - width * 0.38 * Math.cos(a), h - 0.035),
          leafTip,
          tint,
          0.79 + 0.09 * j,
        );
      }
      if (detail)
        buf.quad(
          at(u - 0.13, v, 0.13),
          at(u + 0.17, v + 0.08, 0.17),
          at(u + 0.04, v, h),
          at(u - 0.04, v, h),
          leaf,
          1.3,
        );
    }
  return buf.geometry();
}

export function createSady(world) {
  if (features.every((site) => world.chunkIndex(site.x, site.z) < 0)) return null;
  const tiles = new Map(),
    solids = [];
  const tileAt = (x, z) => {
    const ci = world.chunkIndex(x, z);
    if (!tiles.has(ci)) tiles.set(ci, { sites: [], beds: [], benches: [], rails: [], reeds: [], collision: [] });
    return tiles.get(ci);
  };
  for (const spec of features) {
    if (world.chunkIndex(spec.x, spec.z) < 0) continue;
    let ground = world.heightAt(spec.x, spec.z);
    // Vodorovná nádrž stojí ve svahu. Obruba musí vystoupit i na jeho vyšší straně.
    if (spec.id === 'rusalka' || spec.rx) {
      const c = Math.cos(spec.angle),
        s = Math.sin(spec.angle);
      const rim = spec.rx
        ? Array.from({ length: 16 }, (_, i) => [
            spec.rx * Math.cos((i * Math.PI) / 8),
            spec.rz * Math.sin((i * Math.PI) / 8),
          ])
        : [
            [-4.55, -4.63],
            [4.55, -4.63],
            [-4.55, 4.63],
            [4.55, 4.63],
          ];
      for (const [u, v] of rim)
        ground = Math.max(ground, world.heightAt(spec.x + c * u - s * v, spec.z + s * u + c * v));
    }
    const site = { ...spec, ground, tree: new Octree() };
    if (spec.wall) site.levels = spec.wall.map(([u, v]) => world.heightAt(spec.x + u, spec.z + v) - ground);
    if (spec.id === 'lavka') {
      for (const rail of bridgeRails(ground, world)) tileAt(rail.x, rail.z).rails.push(rail);
    }
    const geo = featureGeometry(site, false, false, true);
    geo.translate(site.x, ground, site.z);
    const { position, wet } = geo.attributes;
    for (let i = 0; i < position.count; i += 3) {
      if (wet.getX(i)) continue;
      const vertices = [i, i + 1, i + 2].map((j) => new THREE.Vector3().fromBufferAttribute(position, j));
      const tri = new THREE.Triangle(...vertices);
      if (tri.getArea() < 0.000001) continue;
      const center = tri.getMidpoint(new THREE.Vector3());
      const { collision } = tileAt(center.x, center.z);
      for (const v of vertices) collision.push(v.x, v.y, v.z);
      site.tree.addTriangle(tri);
    }
    site.tree.build();
    geo.dispose();
    tileAt(site.x, site.z).sites.push(site);
    solids.push(site);
  }
  for (const patch of reedBeds) {
    const [x, z] = patch[0];
    if (world.chunkIndex(x, z) >= 0) tileAt(x, z).reeds.push(patch);
  }
  for (const bed of beds) if (world.chunkIndex(bed[0], bed[1]) >= 0) tileAt(bed[0], bed[1]).beds.push(bed);
  for (const [i, [x, z, yaw]] of benches.entries()) {
    if (world.chunkIndex(x, z) < 0) continue;
    const fixtures = streetFixtures({ id: 'sady-lavicka-' + i, kind: 'bench', x, z, yaw }, world);
    tileAt(x, z).benches.push(...fixtures);
  }
  // Při rozšiřování okruhu určí dosah kolizí samotné modely, včetně přesahů mezi dlaždicemi.
  const bounds = new THREE.Box3();
  const groups = new Map();
  for (const site of solids) {
    bounds.union(site.tree.bounds);
    const tile = world.chunkIndex(site.x, site.z);
    if (!groups.has(tile)) groups.set(tile, { bounds: new THREE.Box3(), sites: [] });
    const group = groups.get(tile);
    group.bounds.union(site.tree.bounds);
    group.sites.push(site);
  }
  return { tiles, solids, bounds, groups: [...groups.values()] };
}

function parkMaterial(clock, flow, detail) {
  const mat = new THREE.MeshStandardNodeMaterial({ roughness: 0.72, side: THREE.DoubleSide });
  const wet = attribute('wet', 'float');
  let tint = vertexColor().rgb;
  if (detail) {
    const grain = vec2(positionLocal.x.add(positionLocal.z.mul(0.58)), positionLocal.y.add(positionLocal.z.mul(0.37)));
    const tone = valueNoise(grain.mul(6.4)).mul(0.2).add(0.88);
    tint = mix(tint.mul(tone), tint, wet.greaterThan(0));
  }
  if (flow) {
    // Všechny vrcholy jednoho proudu dostanou stejnou fázi, výtok zůstává u hladiny.
    const pulse = sin(clock.mul(1.35).add(wet.mul(1.67)))
      .mul(0.22)
      .add(0.78);
    const height = positionLocal.y.sub(0.16).mul(pulse).add(0.16);
    mat.positionNode = vec3(positionLocal.x, mix(positionLocal.y, height, wet.greaterThan(2)), positionLocal.z);
    const phase = positionWorld.x.mul(4.3).add(positionWorld.z.mul(2.1)).sub(clock.mul(2.4));
    const radius = positionLocal.xz.length();
    const circle = sin(radius.mul(18).add(sin(phase).mul(0.6)).sub(clock.mul(4.3)));
    const lace = circle.smoothstep(0.63, 0.99).mul(radius.mul(-0.22).add(1).clamp()).mul(0.085);
    const wave = detail
      ? sin(phase)
          .add(sin(positionWorld.z.mul(6).add(clock.mul(1.9))))
          .mul(0.045)
          .add(0.1)
          .add(lace)
      : sin(phase).mul(0.045).add(0.1);
    tint = mix(tint, mix(tint, color(0xc5e2cf), wave), wet.greaterThan(0));
  }
  mat.colorNode = tint;
  mat.roughnessNode = mix(0.85, 0.22, wet.greaterThan(0));
  return mat;
}

export function buildSady(world, tile, owner, solidMaterial, detail, flow, clock) {
  function attach(geo, mat, name) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    owner.group.add(mesh);
    owner.disposables.push(geo);
    return mesh;
  }
  // Drobné vybavení za hranicí čitelnosti nezatěžuje ani stínovou mapu.
  function limitDistance(mesh, distance) {
    const geo = mesh.geometry;
    geo.computeBoundingSphere();
    const lod = new THREE.LOD();
    lod.position.copy(geo.boundingSphere.center).add(mesh.position);
    mesh.position.sub(lod.position);
    lod.addLevel(mesh, 0);
    lod.addLevel(new THREE.Object3D(), distance, 0.08);
    owner.group.add(lod);
  }
  if (tile.sites.length) {
    const mat = tile.sites.some((site) => !easternIds.has(site.id)) ? parkMaterial(clock, flow, detail) : null;
    if (mat) owner.disposables.push(mat);
    for (const site of tile.sites) {
      const dry = !site.rx && ['smetana', 'bedrich', 'kopecky', 'loubi'].includes(site.id);
      const mesh = attach(
        featureGeometry(site, detail, flow),
        easternIds.has(site.id) || (!detail && dry) ? solidMaterial : mat,
        site.name,
      );
      mesh.position.set(site.x, site.ground, site.z);
      if (easternIds.has(site.id)) {
        const large = site.wall || ['lavka', 'terasa', 'arch'].includes(site.id);
        const distance = large ? 430 : 145;
        limitDistance(mesh, detail ? distance : distance * 0.55);
      }
    }
  }
  if (tile.beds.length) {
    const geometries = tile.beds.map((b) => flowerBed(world, b, detail));
    const mesh = attach(mergeGeometries(geometries), solidMaterial, 'Záhony Smetanových sadů');
    mesh.castShadow = false;
    limitDistance(mesh, detail ? 215 : 140);
    for (const g of geometries) g.dispose();
  }
  if (tile.reeds.length) {
    const geo = bankPlants(world, tile.reeds, detail);
    if (geo) {
      const plants = attach(geo, solidMaterial, 'Pobřežní porost Mlýnské strouhy');
      plants.castShadow = false;
      limitDistance(plants, detail ? 230 : 155);
    }
  }
  if (tile.benches.length || tile.rails.length) {
    const buf = new SolidBuf(),
      ranges = [];
    for (const fixture of [...tile.benches, ...tile.rails]) {
      const start = buf.p.length;
      drawStreetFixture(buf, fixture, detail);
      ranges.push({ fixture, start, end: buf.p.length });
    }
    const mesh = attach(buf.geometry(), solidMaterial, 'Lavičky ve Smetanových sadech');
    limitDistance(mesh, detail ? 155 : 115);
    (owner.siteParts ??= []).push(
      ...attachRoadFurniture(world.breakables, owner.group, mesh.geometry, solidMaterial, ranges),
    );
  }
}

export function registerSady(registry, garden) {
  if (!garden) return;
  // První položka vlastní stavební dlaždice, skupiny mají jen prostorové dotazy.
  registry.register({
    build: (ci, ch, ctx) =>
      buildSady(ctx.world, garden.tiles.get(ci), ch, ctx.solidMat, ctx.quality.heritageDetail, ctx.flow, ctx.clock),
    id: 'smetanovy-a-kopeckeho-sady',
    bounds: garden.bounds,
    tiles: [...garden.tiles.keys()],
  });
  for (const [index, group] of garden.groups.entries()) {
    registry.register({
      id: 'sady-kasna-' + index,
      bounds: group.bounds,
      tiles: [],
      contact: (hit, r, y, yTop) => fountainContact(group.sites, hit, r, y, yTop),
      surface: (x, z, maxY) => fountainSurface(group.sites, x, z, maxY),
      ray: (x0, z0, x1, z1, y) => fountainRay(group.sites, x0, z0, x1, z1, y),
    });
  }
}
