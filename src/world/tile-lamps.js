import * as THREE from 'three/webgpu';
import { attribute, positionLocal, step, vec3, vertexColor } from 'three/tsl';
import { env, getPoolMaterial, makeBatchedSurfaceMaterial } from './materials.js';
import { SURFACE } from './material-table.js';
import { Parts } from '../entities/models.js';
import { SURF } from './world.js';
import { lin } from './tile-buildings.js';

// ---------------------------------------------------------------- lampy ----
const LAMP_POLE = lin(0x3a3f45),
  LAMP_HEAD = lin(SURFACE.lamp.emissive);

const lampSurfaces = new Map([[LAMP_HEAD, SURFACE.lamp]]);

let lampGeometry;
let lampMaterial;

const lampMatrix = new THREE.Matrix4();

const lampScale = new THREE.Vector3();

const hiddenLamp = new THREE.Matrix4().makeScale(0, 0, 0);

function getLampMaterial() {
  if (lampMaterial) return lampMaterial;
  const color = vertexColor().rgb;
  const brightness = step(0.9, color.r).mul(env.night.mul(0.9).add(0.35));
  // positionNode běží v three.js až po instancedMesh(), takže posun výložníku a hlavy
  // musíme přičíst už v otočeném světovém směru (lightX - x, lightZ - z).
  const armOffset = attribute('aArmVec', 'vec2').mul(attribute('aArm', 'float'));
  lampMaterial = makeBatchedSurfaceMaterial({
    emissiveNode: color.mul(brightness),
    positionNode: positionLocal.add(vec3(armOffset.x, 0, armOffset.y)),
  });
  return lampMaterial;
}

function getLampGeometry() {
  if (lampGeometry) return lampGeometry;
  const parts = new Parts(SURFACE.metal, lampSurfaces);
  const pole = lampTube(0.1, 6.7, 3, false, 0, 2.85);
  const poleVerts = pole.attributes.position.count;
  parts.mesh(pole, LAMP_POLE);

  // Výložník má oba konce v lokálním x = 0; v shaderu se vzdálený konec (aArm = 1)
  // posune o světový vektor výložníku aArmVec. U parkových lamp (0, 0) má nulovou plochu.
  const arm = lampTube(0.08, 1.6, 3, true, 0.8, 6.14);
  const armPos = arm.attributes.position;
  const armFlags = new Float32Array(armPos.count);
  for (let i = 0; i < armPos.count; i++) {
    armFlags[i] = armPos.getX(i) > 0.8 ? 1 : 0;
    armPos.setX(i, 0);
  }
  parts.mesh(arm, LAMP_POLE);

  const head = lampHead(0.32, 0.14, 0.28, 6.2);
  const headVerts = head.attributes.position.count;
  parts.mesh(head, LAMP_HEAD);

  const geometry = parts.geometry();
  const aArm = new Float32Array(poleVerts + armPos.count + headVerts);
  aArm.set(armFlags, poleVerts);
  aArm.fill(1, poleVerts + armPos.count);
  geometry.setAttribute('aArm', new THREE.BufferAttribute(aArm, 1));
  // Obalový kvádr zahrnuje i maximální výložník (3 m), aby frustum culling neřezal svítidla.
  geometry.boundingBox = new THREE.Box3(new THREE.Vector3(-0.4, -0.5, -0.4), new THREE.Vector3(3.4, 6.5, 0.4));
  geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new THREE.Sphere());
  lampGeometry = geometry;
  return lampGeometry;
}

function lampHead(rx, ry, rz, y) {
  // Uzavřený jehlan se svítící spodní plochou (4 trojúhelníky, viditelný ze země i z vrtulníku).
  const by = y - ry * 0.5,
    ty = y + ry;
  const p = [rx, by, 0, -rx * 0.65, by, rz, -rx * 0.65, by, -rz];
  const top = [0, ty, 0];
  const positions = new Float32Array([
    p[0],
    p[1],
    p[2],
    p[6],
    p[7],
    p[8],
    top[0],
    top[1],
    top[2],
    p[6],
    p[7],
    p[8],
    p[3],
    p[4],
    p[5],
    top[0],
    top[1],
    top[2],
    p[3],
    p[4],
    p[5],
    p[0],
    p[1],
    p[2],
    top[0],
    top[1],
    top[2],
    p[0],
    p[1],
    p[2],
    p[3],
    p[4],
    p[5],
    p[6],
    p[7],
    p[8],
  ]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}

export function lampArmOffset(lamp) {
  return [lamp.lightX - lamp.x, lamp.lightZ - lamp.z];
}

export function lampTransform(lamp) {
  const yaw = Math.atan2(lamp.z - lamp.lightZ, lamp.lightX - lamp.x);
  // Výložník a polohu hlavy řídí instancovaný atribut aArmVec, takže stožár se nedeformuje.
  lampScale.set(1, lamp.height / 6.2, lamp.head / 0.5);
  return lampMatrix.makeRotationY(yaw).scale(lampScale).setPosition(lamp.x, lamp.y, lamp.z);
}

function lampTube(radius, length, sides, horizontal, x, y) {
  const cylinder = new THREE.CylinderGeometry(radius, radius, length, sides, 1, true);
  if (horizontal) cylinder.rotateZ(Math.PI / 2);
  cylinder.translate(x, y, 0);
  const faces = cylinder.toNonIndexed();
  cylinder.dispose();
  return faces;
}

export function buildLamps(world, ci) {
  const entries = world.lampsInTile(ci);
  if (!entries.length) return null;
  const poles = new THREE.Group();
  const base = getLampGeometry();
  const geometry = new THREE.BufferGeometry();
  const sharedKeys = Object.keys(base.attributes);
  for (const key of sharedKeys) geometry.setAttribute(key, base.attributes[key]);
  geometry.boundingBox = base.boundingBox;
  geometry.boundingSphere = base.boundingSphere;
  const armVectors = new Float32Array(entries.length * 2);
  for (let i = 0; i < entries.length; i++) {
    const lamp = entries[i];
    const [ax, az] = lampArmOffset(lamp);
    lamp.reach ??= Math.hypot(ax, az);
    armVectors[i * 2] = ax;
    armVectors[i * 2 + 1] = az;
  }
  const armVecAttr = new THREE.InstancedBufferAttribute(armVectors, 2);
  geometry.setAttribute('aArmVec', armVecAttr);
  // Všechny stožáry v dlaždici (uliční i parkové) se kreslí jedním vykreslovacím voláním.
  const batch = new THREE.InstancedMesh(geometry, getLampMaterial(), entries.length);
  for (let i = 0; i < entries.length; i++) {
    entries[i].instance = i;
    batch.setMatrixAt(i, lampTransform(entries[i]));
  }
  // Pevné meze zahrnují i sloupy, které při návratu do dlaždice čekají na opravu.
  batch.computeBoundingSphere();
  poles.add(batch);
  const pp = [],
    pu = [],
    pi = [];
  for (const lamp of entries) {
    const b = pp.length / 3;
    for (let v = 0; v <= 3; v++)
      for (let u = 0; u <= 3; u++) {
        const x = lamp.lightX + ((u / 3) * 2 - 1) * lamp.radius;
        const z = lamp.lightZ + ((v / 3) * 2 - 1) * lamp.radius;
        pp.push(x, world.heightAt(x, z) + SURF + 0.07, z);
        pu.push(u / 3, v / 3);
      }
    for (let v = 0; v < 3; v++)
      for (let u = 0; u < 3; u++) {
        const a = b + v * 4 + u;
        pi.push(a, a + 4, a + 1, a + 1, a + 4, a + 5);
      }
  }
  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3));
  pg.setAttribute('uv', new THREE.Float32BufferAttribute(pu, 2));
  pg.setIndex(pi);
  pg.computeBoundingSphere();
  const pools = new THREE.Mesh(pg, getPoolMaterial());
  pools.renderOrder = 18;
  pools.matrixAutoUpdate = false;
  const visuals = entries.map((lamp, index) => {
    const obstacle = [lamp.x, lamp.z, 0.14];
    let shown = false;
    return {
      id: lamp.id,
      show(intact) {
        lamp.intact = intact;
        batch.setMatrixAt(lamp.instance, intact ? lampTransform(lamp) : hiddenLamp);
        batch.instanceMatrix.needsUpdate = true;
        const [ax, az] = intact ? lampArmOffset(lamp) : [0, 0];
        armVecAttr.setXY(lamp.instance, ax, az);
        armVecAttr.needsUpdate = true;
        const start = index * 54;
        for (let i = start; i < start + 54; i++) pg.index.array[i] = intact ? pi[i] : pi[start];
        pg.index.needsUpdate = true;
        if (intact && !shown) world.addObstacles(obstacle);
        if (!intact && shown) world.removeObstacles(obstacle);
        shown = intact;
      },
      remove() {
        if (shown) world.removeObstacles(obstacle);
      },
    };
  });
  return {
    poles,
    pools,
    visuals,
    entries,
    dispose() {
      for (const key of sharedKeys) geometry.deleteAttribute(key);
      geometry.dispose();
      batch.dispose();
      pg.dispose();
    },
  };
}
