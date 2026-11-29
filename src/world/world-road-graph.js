import { DRIVABLE_MAX, RF, RC } from '../config.js';

const KEY_OFF = 250000; // posun, aby byly kvantované souřadnice (decimetry) kladné – stačí na ±25 km

const KEY_MUL = 524288;

export const graphMethods = {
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
  },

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
  },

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
  },

  roadSpeed(road, forward) {
    return (forward ? this.r.speedForward : this.r.speedBackward)?.[road] ?? this.r.speed[road];
  },

  turnContext(from, to, context = 0) {
    if (this.r.flags[this.eRoad[to]] & RF.PRIVATE) return -1;
    return this.turns?.advance(from, to, context) ?? 0;
  },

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
  },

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
  },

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
  },
};
