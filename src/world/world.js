import { registerFountains } from './fountains.js';
import { registerColumn } from './plague-column.js';
import { registerPavilion } from './pavilion.js';
import { SiteRegistry } from './sites.js';
import { coveredRoads } from './covered-roads.js';
import { museumWaterPolygon } from './sady-layout.js';
import { indexWaterCurrents } from './water-current.js';
import { createSady, registerSady } from './sady-model.js';
import { createBorySite, registerBory } from './bory.js';
import { isFountainPool } from './fountain-shapes.js';
import { createFountainSites } from './fountain-site.js';
import { createPavilionSite } from './pavilion-site.js';
import { createColumnSite } from './plague-column-site.js';
import { stationForecourtOffsets, stationRetainingWalls } from './station-forecourt.js';
import { bridgeApproach, bridgeBankOffsets, stationRampOffsets } from './road-profile.js';
import { indexLampSurvey, streetLamps } from './lamps.js';
import { breakableId, Breakables } from '../physics/breakables.js';
import { PARAMS, CHUNK, COLL_CELL, RF, RC, DRIVABLE_MAX, LC } from '../config.js';
import { measuredRailDeck } from './rail-deck.js';
import { Structures } from './structures.js';
import { Tunnel } from './tunnels.js';
import { TurnRules } from './turns.js';
import { Traffic } from '../game/traffic.js';
import { indexBridgeEdges } from '../physics/railings.js';
import { surveyedApproaches } from './underpasses.js';
import { prepareRondel } from './rondel.js';
import { shoreLift, SHORE_BACK, SHORE_FADE, SHORE_PLATEAU, SHORE_REACH, SHORE_WATER } from './road-grade.js';
import { terrainMethods } from './world-terrain.js';
import { buildingMethods } from './world-buildings.js';
import { roadMethods } from './world-roads.js';

const SHORE_CELL = 32; // mřížka hran břehů pro hledání vody u silnic (m)

const shoreKey = (cx, cz) => (cx + 65536) * 131072 + cz + 65536;

const KEY_OFF = 250000; // posun, aby byly kvantované souřadnice (decimetry) kladné – stačí na ±25 km

const KEY_MUL = 524288;

export class World {
  constructor(data) {
    this.sites = new SiteRegistry(data.buildings.header.count);
    this.meta = data.meta;
    const b = data.meta.bounds;
    // okraje zarovnané na celé dlaždice
    this.minX = Math.floor(b.minX / CHUNK) * CHUNK;
    this.maxX = Math.ceil(b.maxX / CHUNK) * CHUNK;
    this.minZ = Math.floor(b.minZ / CHUNK) * CHUNK;
    this.maxZ = Math.ceil(b.maxZ / CHUNK) * CHUNK;
    this.playMinX = b.minX;
    this.playMaxX = b.maxX;
    this.playMinZ = b.minZ;
    this.playMaxZ = b.maxZ;
    this.cols = Math.ceil((this.maxX - this.minX) / CHUNK);
    this.rows = Math.ceil((this.maxZ - this.minZ) / CHUNK);
    this.lampSurvey = indexLampSurvey(this, data.lampSurvey?.lamps ?? []);
    this.streetDetails = data.streetDetails;
    this.streetFixtures = new Map();
    this.streetPaving = new Map();
    this.structures = data.structures ? new Structures(data.structures, this.cols, this.rows) : null;
    this.gcols = Math.ceil((this.maxX - this.minX) / COLL_CELL) + 1;
    this.grows = Math.ceil((this.maxZ - this.minZ) / COLL_CELL) + 1;
    this.roadNames = data.meta.roadNames;
    this.obstacles = new Map(); // kruhové překážky (stromy, sloupy) podle buněk 16 m
    const grades =
      data.gradeSeparations?.version === 1 && data.gradeSeparations.grid === 2 ? data.gradeSeparations : null;
    this._initTerrain(data.terrain);
    this._initTerrainDetail(data.landscape);
    this._initGradeTerrain(grades);
    this.originalGradeTiles = new Set(this.gradeTerrain.keys());
    this.underpassTiles = new Set();
    if (grades)
      for (const [i, j, cm] of data.underpasses?.terrain ?? []) {
        this._setGradeOffset(i * grades.grid, j * grades.grid, cm, true, this.underpassTiles);
      }
    for (const [x, z, delta] of stationForecourtOffsets(this)) this._setGradeOffset(x, z, delta, true);
    this.buildingMaterials = new Map(data.buildingMaterials?.surfaces.map(([i, wall, roof]) => [i, [wall, roof]]));
    this._initBuildings(data.buildings);
    this._initRoads(data.roads);
    this.gradeRoads = this._applyGradeProfiles(grades?.roads, (road) => {
      if (!(this.r.flags[road] & RF.BRIDGE)) return null;
      const begin = this.rOff[road],
        end = this.rOff[road + 1],
        last = end - 1;
      return [[this.rpx[begin], this.rpz[begin], this.rpx[last], this.rpz[last]], this.rpy.subarray(begin, end)];
    });
    this.deckCalibrations = new Map();
    for (const model of data.structures?.index.bridges ?? []) {
      const road = model.road;
      if (!(this.r.flags[road] & RF.BRIDGE) || this.gradeRoads.has(road)) continue;
      const start = this.rOff[road],
        end = this.rOff[road + 1];
      if (end - start !== 2) continue;
      this.deckCalibrations.set(road, model);
      for (let k = start; k < end; k++) this.rpy[k] += model.lift;
    }
    this.rondel = prepareRondel(this);
    this.elevatedWidths = new Map(this.rondel.elevated);
    const platforms = this._applyGradeProfiles(grades && data.underpasses?.decks, (road) => {
      if (road >= this.rCount) return null;
      const a = this.rOff[road],
        b = this.rOff[road + 1] - 1;
      return [[this.rpx[a], this.rpz[a], this.rpx[b], this.rpz[b]], this.rpy.subarray(a, b + 1)];
    });
    for (const road of platforms) this.elevatedWidths.set(road, this.r.w[road] / 2 + 0.12);
    this.archedBridges = new Map(data.roads.header.archedBridges ?? []);
    this.tunnelRoads = new Set(data.roads.header.tunnels ?? []);
    this.coveredApproaches = new Map();
    this.coveredRoads = coveredRoads(this);
    this.coveredTiles = new Map();
    for (const tube of this.coveredRoads.values()) {
      const left = Math.floor((tube.minX - this.minX) / CHUNK),
        top = Math.floor((tube.minZ - this.minZ) / CHUNK);
      const right = Math.floor((tube.maxX - this.minX) / CHUNK),
        bottom = Math.floor((tube.maxZ - this.minZ) / CHUNK);
      for (let row = top; row <= bottom; row++)
        for (let col = left; col <= right; col++) {
          const ci = row * this.cols + col;
          if (!this.coveredTiles.has(ci)) this.coveredTiles.set(ci, []);
          this.coveredTiles.get(ci).push(tube);
        }
    }
    this.tunnels = [...this.tunnelRoads].map((road) => new Tunnel(this, road));
    this.driveTunnels = [...this.tunnels, ...this.coveredRoads.values()];
    this.tunnelApproaches = new Map();
    if (this.tunnels.length) {
      const portals = new Map(this.tunnels.flatMap((t) => t.portals.map((p) => [`${p.x},${p.z}`, p])));
      for (let i = 0; i < this.rCount; i++) {
        if (this.tunnelRoads.has(i) || this.r.cls[i] !== RC.MOTORWAY) continue;
        const a = this.rOff[i],
          b = this.rOff[i + 1] - 1;
        const start = portals.get(`${this.rpx[a]},${this.rpz[a]}`);
        const end = portals.get(`${this.rpx[b]},${this.rpz[b]}`);
        if (start || end) this.tunnelApproaches.set(i, { start, end });
      }
    }
    for (const [x, z, delta] of stationRampOffsets(this)) this._setGradeOffset(x, z, delta, true);
    this._initGraph();
    this.busContraflow = new Set(data.meta.traffic?.busContraflow);
    this.turns = new TurnRules(this, data.meta.traffic?.restrictions);
    this.breakables = new Breakables();
    this.traffic = new Traffic(this, data.meta.traffic);
    this.improvedWater = PARAMS.get('voda') !== 'puvodni';
    this.gardenWaterLand = PARAMS.get('sady') === 'puvodni' ? null : new Set();
    this.fountainLand = PARAMS.get('kasny') === 'puvodni' ? null : new Set();
    this._initLand(data.land);
    this._initRails(data.rails);
    this.gradeRails = this._applyGradeProfiles(grades?.rails, (index) => {
      const rail = this.rails[index];
      if (!rail?.y) return null;
      const p = rail.pts;
      return [[p[0], p[1], p[p.length - 2], p[p.length - 1]], rail.y];
    });
    this.gradeRailAbutments = new Set((grades?.railAbutments ?? []).filter((i) => this.gradeRails.has(i)));
    for (const model of data.structures?.index.railDecks ?? []) {
      const rail = this.rails[model.rail];
      if (rail?.y && !this.gradeRails.has(model.rail)) rail.deck = measuredRailDeck(rail, model.sections);
    }
    // Pravý pruh mostu 2706 přechází na šikmý břeh silnice 33139.
    if (this.gradeStep && this.r.flags[2706] & RF.BRIDGE) {
      const offsets = bridgeBankOffsets(this, 2706, 33139);
      if (offsets.length) this.bankTerrainTile = this.chunkIndex(offsets[0][0], offsets[0][1]);
      for (const [x, z, delta] of offsets) this._setGradeOffset(x, z, delta, true);
    }
    // V tomto výřezu končí nájezd 2725 u měřeného horního pásu 64.
    this.roadApproach = bridgeApproach(this, 64, 2725);
    this.upperApproaches = surveyedApproaches(this, grades && data.underpasses?.approaches);
    this._initBridges();
    this.bridgeEdges = indexBridgeEdges(this);
    this._initRoadGrades();
    this._initCorners();
    this.forecourtWalls = stationRetainingWalls(this);
    this.fountainTiles = this.fountainLand ? createFountainSites(this) : new Map();
    this.bory = PARAMS.get('bory') === 'puvodni' ? null : createBorySite(this);
    this.pavilion = PARAMS.get('pavilonek') === 'puvodni' ? null : createPavilionSite(this);
    for (const rail of this.pavilion?.rails ?? []) {
      if (!this.streetFixtures.has(rail.tile)) this.streetFixtures.set(rail.tile, []);
      this.streetFixtures.get(rail.tile).push(rail);
    }
    this.plagueColumn = createColumnSite(this);
    if (this.plagueColumn) this.streetFixtures.set(this.plagueColumn.tile, this.plagueColumn.fixtures.slice());
    this.sady = PARAMS.get('sady') === 'puvodni' ? null : createSady(this);
    for (const tile of this.sady?.tiles.values() ?? []) {
      for (const bench of [...tile.benches, ...tile.rails]) {
        if (!this.streetFixtures.has(bench.tile)) this.streetFixtures.set(bench.tile, []);
        this.streetFixtures.get(bench.tile).push(bench);
      }
    }
    registerFountains(this, this.fountainTiles);
    registerSady(this.sites, this.sady);
    registerBory(this.sites, this.bory);
    registerPavilion(this.sites, this.pavilion);
    registerColumn(this, this.plagueColumn);
    this.treeTypes = new Map(data.treeTypes?.trees);
    this.forestTypes = new Map(data.treeTypes?.land);
    this.trees = data.trees;
    this._initTrees(data.trees);
    this.roadClosures = data.meta.roadClosures ?? [];
    this.closureChunks = new Map();
    for (const closure of this.roadClosures) {
      const [x, z, dx, dz, width] = closure;
      const ci = this.chunkIndex(x, z);
      if (!this.closureChunks.has(ci)) this.closureChunks.set(ci, []);
      const entries = this.closureChunks.get(ci);
      const obstacles = [];
      const sections = Math.ceil(width / 1.15);
      for (let i = 0; i < sections; i++) {
        const side = width * ((i + 0.5) / sections - 0.5);
        obstacles.push(x - dz * side, z + dx * side, 0.66);
      }
      entries.push({
        id: breakableId('closure', ci, entries.length),
        tile: ci,
        closure,
        obstacles,
        x,
        y: this.heightAt(x, z) + 0.44,
        z,
      });
      this.addObstacles(obstacles);
      // Dva herní vymezovací sloupky po stranách dočasné uzavírky.
      for (const side of [-1, 1]) {
        const distance = side * (width / 2 + 1);
        const px = x - dz * distance,
          pz = z + dx * distance;
        this.traffic.addVisual(px, pz, 'posts', { x: px, z: pz, tx: dx, tz: dz });
      }
    }
  }

  /** WGS 84 ve stupních na herní metry. */
  gpsToWorld(lat, lon) {
    const origin = this.meta.origin;
    return { x: (lon - origin.lon) * origin.kx, z: (origin.lat - lat) * origin.ky };
  }

  /** Herní metry na WGS 84 ve stupních. */
  worldToGps(x, z) {
    const origin = this.meta.origin;
    return { lat: origin.lat - z / origin.ky, lon: origin.lon + x / origin.kx };
  }

  lampsInTile(ci) {
    return streetLamps(this, ci);
  }

  chunkIndex(x, z) {
    const cx = Math.floor((x - this.minX) / CHUNK);
    const cz = Math.floor((z - this.minZ) / CHUNK);
    if (cx < 0 || cz < 0 || cx >= this.cols || cz >= this.rows) return -1;
    return cz * this.cols + cx;
  }

  cellIndex(x, z) {
    let cx = Math.floor((x - this.minX) / COLL_CELL);
    let cz = Math.floor((z - this.minZ) / COLL_CELL);
    if (cx < 0) cx = 0;
    else if (cx >= this.gcols) cx = this.gcols - 1;
    if (cz < 0) cz = 0;
    else if (cz >= this.grows) cz = this.grows - 1;
    return cz * this.gcols + cx;
  }

  inBounds(x, z, margin = 0) {
    return x > this.minX + margin && x < this.maxX - margin && z > this.minZ + margin && z < this.maxZ - margin;
  }

  // -------------------------------------------------------------- graf ----
  _initGraph() {
    const R = this.r,
      px = this.rpx,
      pz = this.rpz,
      pOff = this.rOff;
    const key = (k) => {
      const coord = (Math.round(px[k] * 10) + KEY_OFF) * KEY_MUL + (Math.round(pz[k] * 10) + KEY_OFF);
      const road = this.roadOfPt?.[k];
      // Ve stejné souřadnici se s povrchem propojí jen konce tunelu u portálů.
      return this.tunnelRoads?.has(road) && k > pOff[road] && k < pOff[road + 1] - 1 ? -coord - 1 : coord;
    };
    const uses = new Map();
    const drivable = (i) => R.cls[i] <= DRIVABLE_MAX;
    for (let i = 0; i < this.rCount; i++) {
      if (!drivable(i)) continue;
      const a = pOff[i],
        b = pOff[i + 1] - 1;
      for (let k = a; k <= b; k++) {
        const kk = key(k);
        uses.set(kk, (uses.get(kk) || 0) + (k === a || k === b ? 2 : 1));
      }
    }
    const nodeId = new Map();
    const nodeX = [],
      nodeZ = [];
    const getNode = (k) => {
      const kk = key(k);
      let id = nodeId.get(kk);
      if (id === undefined) {
        id = nodeX.length;
        nodeId.set(kk, id);
        nodeX.push(px[k]);
        nodeZ.push(pz[k]);
      }
      return id;
    };
    const eFrom = [],
      eTo = [],
      eA = [],
      eB = [],
      eLen = [],
      eRoad = [];
    for (let i = 0; i < this.rCount; i++) {
      if (!drivable(i)) continue;
      const a = pOff[i],
        b = pOff[i + 1] - 1;
      let s = a,
        len = 0;
      for (let k = a + 1; k <= b; k++) {
        len += Math.hypot(px[k] - px[k - 1], pz[k] - pz[k - 1]);
        if (k === b || uses.get(key(k)) >= 2) {
          if (len > 0.5) {
            const n0 = getNode(s),
              n1 = getNode(k);
            eFrom.push(n0);
            eTo.push(n1);
            eA.push(s);
            eB.push(k);
            eLen.push(len);
            eRoad.push(i);
            if (!(R.flags[i] & RF.ONEWAY)) {
              eFrom.push(n1);
              eTo.push(n0);
              eA.push(k);
              eB.push(s);
              eLen.push(len);
              eRoad.push(i);
            }
          }
          s = k;
          len = 0;
        }
      }
    }
    const nN = nodeX.length,
      nE = eFrom.length;
    this.nodeX = Float32Array.from(nodeX);
    this.nodeZ = Float32Array.from(nodeZ);
    this.eFrom = Uint32Array.from(eFrom);
    this.eTo = Uint32Array.from(eTo);
    this.eA = Uint32Array.from(eA);
    this.eB = Uint32Array.from(eB);
    this.eLen = Float32Array.from(eLen);
    this.eRoad = Uint32Array.from(eRoad);
    this.junctionArms = new Uint16Array(nN);
    this.junctionHalfWidth = new Float32Array(nN);
    for (let e = 0; e < nE; e++) {
      if (eA[e] >= eB[e]) continue;
      const half = R.w[eRoad[e]] / 2;
      for (const node of [eFrom[e], eTo[e]]) {
        this.junctionArms[node]++;
        this.junctionHalfWidth[node] = Math.max(this.junctionHalfWidth[node], half);
      }
    }
    const outStart = new Uint32Array(nN + 1);
    for (let e = 0; e < nE; e++) outStart[this.eFrom[e] + 1]++;
    for (let i = 1; i <= nN; i++) outStart[i] += outStart[i - 1];
    const outEdges = new Uint32Array(nE);
    const fill = new Uint32Array(nN);
    for (let e = 0; e < nE; e++) {
      const f = this.eFrom[e];
      outEdges[outStart[f] + fill[f]++] = e;
    }
    this.outStart = outStart;
    this.outEdges = outEdges;
    this.nodeCount = nN;
    this.edgeCount = nE;
    this.nodeOfKey = nodeId;

    // hrany vhodné pro běžný provoz, po dlaždicích
    const trafficEdges = new Array(this.cols * this.rows);
    const edgeOfSeg = new Map();
    for (let e = 0; e < nE; e++) {
      const i = this.eRoad[e];
      const lo = Math.min(this.eA[e], this.eB[e]);
      if (!edgeOfSeg.has(lo) || this.eA[e] < this.eB[e]) edgeOfSeg.set(lo, e);
      const cls = R.cls[i];
      if (cls > RC.LIVING || R.flags[i] & (RF.PRIVATE | RF.TUNNEL)) continue;
      if (this.eLen[e] < 12) continue;
      const mid = (this.eA[e] + this.eB[e]) >> 1;
      const ci = this.chunkIndex(px[mid], pz[mid]);
      if (ci >= 0) (trafficEdges[ci] || (trafficEdges[ci] = [])).push(e);
    }
    this.trafficEdges = trafficEdges;
    this.arterialEdges = trafficEdges.map((edges) =>
      edges.filter((e) => R.cls[this.eRoad[e]] <= RC.SECONDARY_LINK && this.eLen[e] >= 24),
    );
    this.edgeOfStart = edgeOfSeg;
    // pro každý bod silnice: hrana (v dopředném směru), do které patří
    const edgeOfPt = new Int32Array(px.length).fill(-1);
    for (let e = 0; e < nE; e++) {
      if (this.eA[e] < this.eB[e]) for (let k = this.eA[e]; k < this.eB[e]; k++) edgeOfPt[k] = e;
    }
    this.edgeOfPt = edgeOfPt;
  }

  /** Vrátí id zpětné hrany k dané hraně, nebo -1. */
  reverseEdge(e) {
    const a = this.eFrom[e],
      b = this.eTo[e],
      A = this.eA[e],
      B = this.eB[e];
    for (let q = this.outStart[b], qe = this.outStart[b + 1]; q < qe; q++) {
      const f = this.outEdges[q];
      if (this.eTo[f] === a && this.eA[f] === B && this.eB[f] === A) return f;
    }
    return -1;
  }

  /** Zda by parkování u kraje této silnice zabralo místo potřebné pro odbočení. */
  blocksStreetCorner(edge, x, z, yaw, length, width) {
    if (edge < 0) return false;
    const fx = Math.sin(yaw),
      fz = Math.cos(yaw);
    for (const node of [this.eFrom[edge], this.eTo[edge]]) {
      if (this.junctionArms[node] < 3) continue;
      const dx = this.nodeX[node] - x,
        dz = this.nodeZ[node] - z;
      const along = Math.max(0, Math.abs(dx * fx + dz * fz) - length / 2);
      const across = Math.max(0, Math.abs(dx * fz - dz * fx) - width / 2);
      if (Math.hypot(along, across) < this.junctionHalfWidth[node] + 5) return true;
    }
    return false;
  }

  roadSpeed(road, forward) {
    return (forward ? this.r.speedForward : this.r.speedBackward)?.[road] ?? this.r.speed[road];
  }

  turnContext(from, to, context = 0) {
    if (this.r.flags[this.eRoad[to]] & RF.PRIVATE) return -1;
    return this.turns?.advance(from, to, context) ?? 0;
  }

  /** Bod na hraně ve vzdálenosti d od jejího začátku (ve směru jízdy), s bočním posunem vpravo. */
  edgePoint(e, d, side, out) {
    const px = this.rpx,
      pz = this.rpz;
    const A = this.eA[e],
      B = this.eB[e];
    const step = A < B ? 1 : -1;
    let k = A,
      x = px[A],
      z = pz[A],
      tx = 0,
      tz = 1;
    for (; k !== B; k += step) {
      const nx = px[k + step],
        nz = pz[k + step];
      const l = Math.hypot(nx - px[k], nz - pz[k]);
      if (l > 1e-6) {
        tx = (nx - px[k]) / l;
        tz = (nz - pz[k]) / l;
      }
      if (d <= l || k + step === B) {
        const t = l > 0 ? Math.min(d, l) / l : 0;
        x = px[k] + (nx - px[k]) * t;
        z = pz[k] + (nz - pz[k]) * t;
        out.seg = Math.min(k, k + step);
        out.t = step > 0 ? t : 1 - t;
        break;
      }
      d -= l;
    }
    // pravá strana ve směru jízdy (x východ, z jih): (−tz, tx)
    out.x = x - tz * side;
    out.z = z + tx * side;
    out.tx = tx;
    out.tz = tz;
    return out;
  }

  /** Nejbližší uzel grafu k bodu (přes nejbližší sjízdnou silnici). */
  nearestNode(x, z, maxDist = 150, y) {
    const r = this.nearestRoad(x, z, maxDist, DRIVABLE_MAX, 0, this._tmpRoad2 || (this._tmpRoad2 = {}), y, true);
    if (!r) return -1;
    let e = this.edgeOfPt[r.seg];
    if (e < 0) return -1;
    if (y !== undefined && this.tunnelRoads.has(r.road)) return this.eTo[e];
    const dA = Math.hypot(this.nodeX[this.eFrom[e]] - x, this.nodeZ[this.eFrom[e]] - z);
    const dB = Math.hypot(this.nodeX[this.eTo[e]] - x, this.nodeZ[this.eTo[e]] - z);
    return dA < dB ? this.eFrom[e] : this.eTo[e];
  }

  /** A* – vrátí pole hran z uzlu a do uzlu b, případně s povoleným vjezdem na cílovou hranu. */
  findPath(a, b, maxExpand = 6000, incoming = -1, initialContext = 0, destinationEdge = -1) {
    if (a < 0 || b < 0) return null;
    const canArrive = (edge, context) => destinationEdge < 0 || this.turnContext(edge, destinationEdge, context) >= 0;
    if (a === b && canArrive(incoming, initialContext)) return [];
    const best = new Map();
    const stateKey = (node, edge, context) =>
      context || this.turns?.relevant(edge) ? this.nodeCount + context * this.edgeCount + edge : node;
    const heap = []; // dvojice (f, uzel)
    const push = (f, n) => {
      let i = heap.length;
      heap.push(f, n);
      while (i > 0) {
        const p = (((i >> 1) - 1) >> 1) << 1;
        if (heap[p] <= f) break;
        heap[i] = heap[p];
        heap[i + 1] = heap[p + 1];
        heap[p] = f;
        heap[p + 1] = n;
        i = p;
      }
    };
    const pop = () => {
      const n = heap[1];
      const lf = heap[heap.length - 2],
        ln = heap[heap.length - 1];
      heap.length -= 2;
      if (heap.length) {
        let i = 0;
        heap[0] = lf;
        heap[1] = ln;
        for (;;) {
          let l = i * 2 + 2,
            r = l + 2,
            m = i;
          if (l < heap.length && heap[l] < heap[m]) m = l;
          if (r < heap.length && heap[r] < heap[m]) m = r;
          if (m === i) break;
          const tf = heap[i],
            tn = heap[i + 1];
          heap[i] = heap[m];
          heap[i + 1] = heap[m + 1];
          heap[m] = tf;
          heap[m + 1] = tn;
          i = m;
        }
      }
      return n;
    };
    const bx = this.nodeX[b],
      bz = this.nodeZ[b];
    const start = stateKey(a, incoming, initialContext);
    best.set(start, { score: 0, node: a, edge: incoming, context: initialContext, previous: null });
    push(Math.hypot(this.nodeX[a] - bx, this.nodeZ[a] - bz), start);
    let expanded = 0;
    const closed = new Set();
    while (heap.length) {
      const key = pop();
      if (closed.has(key)) continue;
      const state = best.get(key),
        n = state.node;
      if (n === b && canArrive(state.edge, state.context)) {
        const path = [];
        for (let at = state; at.previous; at = at.previous) path.push(at.edge);
        return path.reverse();
      }
      closed.add(key);
      if (++expanded > maxExpand) return null;
      for (let q = this.outStart[n], qe = this.outStart[n + 1]; q < qe; q++) {
        const e = this.outEdges[q],
          m = this.eTo[e];
        const context = this.turnContext(state.edge, e, state.context);
        if (context < 0) continue;
        const road = this.eRoad[e];
        const cost = this.eLen[e] * (this.r.cls[road] >= RC.SERVICE ? 1.6 : 1);
        const next = stateKey(m, e, context),
          score = state.score + cost;
        if (score < (best.get(next)?.score ?? Infinity)) {
          best.set(next, { score, node: m, edge: e, context, previous: state });
          push(score + Math.hypot(this.nodeX[m] - bx, this.nodeZ[m] - bz), next);
        }
      }
    }
    return null;
  }

  // ------------------------------------------------------------ plochy ----
  /** Vodní plochy pro přesný test a hrany jejich břehů po buňkách SHORE_CELL (bez plátna). */
  _initWater(L) {
    this.l = L;
    const n = L.header.count;
    this.lCount = n;
    const water = [],
      shore = new Map();
    for (let i = 0; i < n; i++) {
      if (L.cls[i] !== LC.WATER) continue;
      const r0 = L.pRing[i],
        r1 = L.pRing[i + 1];
      let x0 = 1e9,
        x1 = -1e9,
        z0 = 1e9,
        z1 = -1e9;
      for (let v = L.ringStart[r0], ve = L.ringStart[r0 + 1]; v < ve; v++) {
        const x = L.vx[v] * 0.1,
          z = L.vz[v] * 0.1;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (z < z0) z0 = z;
        if (z > z1) z1 = z;
      }
      if (this.gardenWaterLand && museumWaterPolygon(x0, z0, x1, z1)) {
        this.gardenWaterLand.add(i);
        continue;
      }
      if (this.fountainLand && isFountainPool(x0, z0, x1, z1)) {
        this.fountainLand.add(i);
        continue;
      }
      water.push({ i, x0, x1, z0, z1 });
      for (let r = r0; r < r1; r++) {
        const start = L.ringStart[r],
          end = L.ringStart[r + 1];
        for (let a = end - 1, b = start; b < end; a = b++) {
          const ax = L.vx[a] * 0.1,
            az = L.vz[a] * 0.1,
            bx = L.vx[b] * 0.1,
            bz = L.vz[b] * 0.1;
          for (
            let cz = Math.floor(Math.min(az, bz) / SHORE_CELL);
            cz <= Math.floor(Math.max(az, bz) / SHORE_CELL);
            cz++
          ) {
            for (
              let cx = Math.floor(Math.min(ax, bx) / SHORE_CELL);
              cx <= Math.floor(Math.max(ax, bx) / SHORE_CELL);
              cx++
            ) {
              const key = shoreKey(cx, cz);
              if (!shore.has(key)) shore.set(key, []);
              shore.get(key).push(ax, az, bx, bz, i);
            }
          }
        }
      }
    }
    this.water = water;
    this.shoreCells = shore;
    this.waterCurrents = this.improvedWater ? indexWaterCurrents(L) : null;
  }

  /** Nejbližší bod břehové čáry do vzdálenosti reach: [x, z, vzdálenost], nebo null. */
  nearestShore(x, z, reach, area = -1) {
    const cells = this.shoreCells;
    if (!cells?.size) return null;
    let best = reach * reach,
      bx = NaN,
      bz = NaN;
    for (let cz = Math.floor((z - reach) / SHORE_CELL); cz <= Math.floor((z + reach) / SHORE_CELL); cz++) {
      for (let cx = Math.floor((x - reach) / SHORE_CELL); cx <= Math.floor((x + reach) / SHORE_CELL); cx++) {
        const list = cells.get(shoreKey(cx, cz));
        if (!list) continue;
        for (let k = 0; k < list.length; k += 5) {
          if (area >= 0 && list[k + 4] !== area) continue;
          const ax = list[k],
            az = list[k + 1],
            ex = list[k + 2] - ax,
            ez = list[k + 3] - az,
            l2 = ex * ex + ez * ez;
          const t = l2 ? Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2)) : 0;
          const d2 = (ax + ex * t - x) ** 2 + (az + ez * t - z) ** 2;
          if (d2 < best) {
            best = d2;
            bx = ax + ex * t;
            bz = az + ez * t;
          }
        }
      }
    }
    return bx === bx ? [bx, bz, Math.sqrt(best)] : null;
  }

  /** Leží bod ve vodní ploše? Přesný test bez hrubé masky. */
  inWaterArea(x, z) {
    return this.waterAreaAt(x, z) >= 0;
  }

  waterAreaAt(x, z) {
    for (const w of this.water ?? []) {
      if (x < w.x0 || x > w.x1 || z < w.z0 || z > w.z1) continue;
      if (this.landContains(w.i, x, z)) return w.i;
    }
    return -1;
  }

  /**
   * O kolik zvednout profil silnice road v bodě (x, z) s normálou (nx, nz), když vede podél břehu
   * a výškový model do ní rozmazal nábřežní zeď (viz shoreLift). Voda musí ležet z boku silnice
   * nejvýš SHORE_WATER za okrajem vozovky, dál se zvednutí plynule ztrácí.
   */
  shoreLiftAt(road, x, z, nx, nz) {
    const hw = this.r.w[road] / 2,
      range = hw + SHORE_WATER + SHORE_FADE;
    // Většina silnic k vodě nevede: rychlé vyřazení celé silnice podle buněk s hranami břehu.
    const near = (this._shoreRoads ??= new Uint8Array(this.rCount));
    if (!near[road]) {
      near[road] = 1;
      for (let k = this.rOff[road]; k + 1 < this.rOff[road + 1] && near[road] === 1; k++) {
        const ax = this.rpx[k],
          az = this.rpz[k],
          bx = this.rpx[k + 1],
          bz = this.rpz[k + 1];
        for (
          let cz = Math.floor((Math.min(az, bz) - range) / SHORE_CELL);
          cz <= Math.floor((Math.max(az, bz) + range) / SHORE_CELL);
          cz++
        ) {
          for (
            let cx = Math.floor((Math.min(ax, bx) - range) / SHORE_CELL);
            cx <= Math.floor((Math.max(ax, bx) + range) / SHORE_CELL);
            cx++
          ) {
            if (this.shoreCells.has(shoreKey(cx, cz))) {
              near[road] = 2;
              break;
            }
          }
          if (near[road] === 2) break;
        }
      }
    }
    if (near[road] === 1) return 0;
    const shore = this.nearestShore(x, z, range);
    if (!shore || shore[2] < 0.1) return 0;
    const ux = (x - shore[0]) / shore[2],
      uz = (z - shore[1]) / shore[2];
    const side = ux * nx + uz * nz;
    const across = Math.abs(side);
    if (across <= 0.5) return 0;
    const reach = hw + SHORE_REACH,
      n = SHORE_BACK + Math.round(reach) + SHORE_PLATEAU;
    const land = (this._shoreLand ??= []);
    land.length = n + 1;
    const sx = Math.sign(side) * nx,
      sz = Math.sign(side) * nz;
    for (let i = 0; i <= n; i++) land[i] = this.terrainHeightAt(x + sx * (i - SHORE_BACK), z + sz * (i - SHORE_BACK));
    const lift = shoreLift(land, reach);
    if (!lift || this.inWaterArea(x, z)) return 0;
    const lateral = Math.min(1, (across - 0.5) / 0.2),
      far = Math.max(0, Math.min(1, (shore[2] - hw - SHORE_WATER) / SHORE_FADE));
    return lift * lateral * lateral * (3 - 2 * lateral) * (1 - far * far * (3 - 2 * far));
  }

  _initLand(L) {
    this._initWater(L);
    // Hrubá maska povrchů: les, měkký povrch a voda.
    this.maskS = 2048;
    this.maskSX = this.maskS / (this.maxX - this.minX);
    this.maskSZ = this.maskS / (this.maxZ - this.minZ);
    this.mask = this._rasterizeLand(L, this.maskS, this.maskSX, this.maskSZ);
  }

  _rasterizeLand(L, S, sx, sz) {
    const n = L.header.count;
    const cv = document.createElement('canvas');
    cv.width = cv.height = S;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#000';
    g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'lighter';
    const soft = new Set([
      LC.FARMLAND,
      LC.MEADOW,
      LC.GRASS,
      LC.ALLOTMENTS,
      LC.FOREST,
      LC.SCRUB,
      LC.PARK,
      LC.GARDEN,
      LC.CEMETERY,
      LC.PITCH,
    ]);
    for (let i = 0; i < n; i++) {
      if (this.fountainLand?.has(i) || this.gardenWaterLand?.has(i)) continue;
      const c = L.cls[i];
      let col = null;
      if (c === LC.FOREST) col = '#ff0000';
      else if (c === LC.WATER) col = '#0000ff';
      if (soft.has(c)) col = col ? '#ffff00' : '#00ff00';
      if (!col) continue;
      g.beginPath();
      for (let rg = L.pRing[i], r1 = L.pRing[i + 1]; rg < r1; rg++) {
        const v0 = L.ringStart[rg],
          v1 = L.ringStart[rg + 1];
        for (let v = v0; v < v1; v++) {
          const x = (L.vx[v] * 0.1 - this.minX) * sx,
            z = (L.vz[v] * 0.1 - this.minZ) * sz;
          if (v === v0) g.moveTo(x, z);
          else g.lineTo(x, z);
        }
        g.closePath();
      }
      g.fillStyle = col;
      g.fill('evenodd');
    }
    const img = g.getImageData(0, 0, S, S).data;
    const mask = new Uint8Array(S * S);
    for (let i = 0; i < S * S; i++) {
      mask[i] = (img[i * 4] > 127 ? 1 : 0) | (img[i * 4 + 1] > 127 ? 2 : 0) | (img[i * 4 + 2] > 40 ? 4 : 0);
    }
    return mask;
  }

  maskAt(x, z) {
    const mx = Math.floor((x - this.minX) * this.maskSX),
      mz = Math.floor((z - this.minZ) * this.maskSZ);
    if (mx < 0 || mz < 0 || mx >= this.maskS || mz >= this.maskS) return 0;
    return this.mask[mz * this.maskS + mx];
  }

  isForest(x, z) {
    return (this.maskAt(x, z) & 1) !== 0;
  }
  isSoft(x, z) {
    return (this.maskAt(x, z) & 2) !== 0;
  }

  landContains(i, x, z) {
    const L = this.l;
    let inside = false;
    for (let rg = L.pRing[i], r1 = L.pRing[i + 1]; rg < r1; rg++) {
      const v0 = L.ringStart[rg],
        v1 = L.ringStart[rg + 1];
      let j = v1 - 1;
      for (let v = v0; v < v1; j = v++) {
        const z1 = L.vz[j] * 0.1,
          z2 = L.vz[v] * 0.1;
        if (z1 > z !== z2 > z) {
          const x1 = L.vx[j] * 0.1,
            x2 = L.vx[v] * 0.1;
          if (x < ((x2 - x1) * (z - z1)) / (z2 - z1) + x1) inside = !inside;
        }
      }
    }
    return inside;
  }

  isWater(x, z) {
    // rychlé vyloučení přes hrubou masku (včetně sousedních pixelů)
    const px = 1 / this.maskSX;
    if (
      !(
        (this.maskAt(x, z) |
          this.maskAt(x + px, z) |
          this.maskAt(x - px, z) |
          this.maskAt(x, z + px) |
          this.maskAt(x, z - px)) &
        4
      )
    )
      return false;
    return this.inWaterArea(x, z);
  }

  // ------------------------------------------------------------ koleje ----
  _initRails(R) {
    const n = R.header.count;
    this.rails = [];
    this.tramTracks = [];
    const lists = new Array(this.cols * this.rows);
    for (let i = 0; i < n; i++) {
      const cnt = R.start[i + 1] - R.start[i] + 1;
      const pts = new Float32Array(cnt * 2);
      let x = R.x0[i],
        z = R.z0[i];
      pts[0] = x * 0.1;
      pts[1] = z * 0.1;
      let o = 2;
      for (let k = R.start[i], ke = R.start[i + 1]; k < ke; k++) {
        x += R.dx[k];
        z += R.dz[k];
        pts[o++] = x * 0.1;
        pts[o++] = z * 0.1;
      }
      const rail = { cls: R.cls[i], flags: R.flags[i], pts, y: null };
      const bo = R.bridgeOff ? R.bridgeOff[i] : 0xffffffff;
      if (bo !== 0xffffffff) {
        rail.y = new Float32Array(cnt);
        for (let k = 0; k < cnt; k++) rail.y[k] = R.bridgeY[bo + k] * 0.02;
      }
      this.rails.push(rail);
      if (rail.cls === 0) {
        let minX = pts[0],
          maxX = minX,
          minZ = pts[1],
          maxZ = minZ;
        for (let k = 2; k < pts.length; k += 2) {
          minX = Math.min(minX, pts[k]);
          maxX = Math.max(maxX, pts[k]);
          minZ = Math.min(minZ, pts[k + 1]);
          maxZ = Math.max(maxZ, pts[k + 1]);
        }
        this.tramTracks.push({ rail, minX, maxX, minZ, maxZ });
      }
      const mid = (cnt >> 1) * 2;
      const ci = this.chunkIndex(pts[mid], pts[mid + 1]);
      if (ci >= 0) (lists[ci] || (lists[ci] = [])).push(i);
    }
    this.railChunks = lists;
  }

  /** Zda by zaparkovaná karoserie zasahovala do průjezdného prostoru tramvaje. */
  blocksTramTrack(x, z, y, yaw, length, width) {
    const fx = Math.sin(yaw),
      fz = Math.cos(yaw);
    const reach = Math.hypot(length, width) / 2 + 1.7;
    for (const { rail, minX, maxX, minZ, maxZ } of this.tramTracks) {
      if (x < minX - reach || x > maxX + reach || z < minZ - reach || z > maxZ + reach) continue;
      const p = rail.pts;
      for (let i = 2; i < p.length; i += 2) {
        const ax = p[i - 2] - x,
          az = p[i - 1] - z,
          dx = p[i] - p[i - 2],
          dz = p[i + 1] - p[i - 1];
        const length2 = dx * dx + dz * dz;
        if (!length2) continue;
        const t = Math.max(0, Math.min(1, -(ax * dx + az * dz) / length2));
        const ox = ax + t * dx,
          oz = az + t * dz;
        if (ox * ox + oz * oz > reach * reach) continue;
        const k = i / 2 - 1;
        const railY = rail.y ? rail.y[k] + t * (rail.y[k + 1] - rail.y[k]) : this.heightAt(x + ox, z + oz);
        if (Math.abs(railY - y) >= 2.5) continue;
        // Průměty na osy karoserie a na kolmici ke koleji. Započtena je i šířka tramvaje.
        const along = dx * fx + dz * fz,
          across = dx * fz - dz * fx;
        if (
          Math.abs(ax * fx + az * fz + along / 2) > length / 2 + Math.abs(along) / 2 + 1.7 ||
          Math.abs(ax * fz - az * fx + across / 2) > width / 2 + Math.abs(across) / 2 + 1.7
        )
          continue;
        if (
          Math.abs(ax * dz - az * dx) <=
          (length * Math.abs(across) + width * Math.abs(along)) / 2 + 1.7 * Math.sqrt(length2)
        )
          return true;
      }
    }
    return false;
  }

  _initTrees(T) {
    const lists = new Array(this.cols * this.rows);
    for (let i = 0; i < T.header.count; i++) {
      const ci = this.chunkIndex(T.x[i] * 0.1, T.z[i] * 0.1);
      if (ci >= 0) (lists[ci] || (lists[ci] = [])).push(i);
    }
    this.treeChunks = lists;
  }

  /** Název nejbližší čtvrti. */
  districtAt(x, z) {
    let best = 1e18,
      name = '';
    for (const p of this.meta.places) {
      if (p[3] === 'city') continue;
      const w = p[3] === 'suburb' ? 1.0 : 0.75; // menší části mají přednost, když jsou blízko
      const d = ((p[0] - x) ** 2 + (p[1] - z) ** 2) * w;
      if (d < best) {
        best = d;
        name = p[2];
      }
    }
    return best < 1500 * 1500 ? name : '';
  }
}

export { SURF } from './world-terrain.js';

Object.assign(World.prototype, terrainMethods, buildingMethods, roadMethods);
