// Bezpečný, čistý výpočet náhledu trasy a odhadu času pro 2D mapu bez zásahu do aktivního cíle.

const MAX_EXPAND = 18_000;
const DIRECT_DISTANCE = 45;

export function polylineLength(points) {
  if (!points || points.length < 4) return 0;
  let total = 0;
  for (let i = 2; i < points.length; i += 2) {
    total += Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]);
  }
  return total;
}

export function estimateTravelSeconds(distance, mode = 'foot') {
  if (!Number.isFinite(distance) || distance <= 0) return 0;
  const speed =
    mode === 'heli'
      ? 28
      : mode === 'car'
        ? distance > 4000
          ? 16.5
          : 12.5
        : mode === 'bike'
          ? 5.5
          : mode === 'transit'
            ? 7.5
            : 1.4;
  return distance / speed;
}

function appendUnique(points, x, z) {
  const n = points.length;
  if (n >= 2 && Math.hypot(points[n - 2] - x, points[n - 1] - z) < 0.5) return;
  points.push(x, z);
}

function thinPoints(points, maxVertices = 450) {
  const count = points.length / 2;
  if (count <= maxVertices) return points;
  const step = Math.ceil(count / maxVertices);
  const out = [points[0], points[1]];
  for (let i = step; i < count - 1; i += step) {
    out.push(points[i * 2], points[i * 2 + 1]);
  }
  out.push(points.at(-2), points.at(-1));
  return out;
}

export function computeRoutePreview(world, from, to, mode = 'foot') {
  if (!from || !to) return null;
  const airDistance = Math.hypot(to.x - from.x, to.z - from.z);
  if (mode === 'heli' || airDistance < DIRECT_DISTANCE) {
    const points = [from.x, from.z, to.x, to.z];
    return {
      found: true,
      points,
      distance: airDistance,
      airDistance,
      seconds: estimateTravelSeconds(airDistance, mode),
      mode,
    };
  }
  if (!world?.nearestNode || !world?.findPath) {
    return { found: false, points: null, distance: airDistance, airDistance, seconds: null, mode };
  }

  const destX = to.walk?.length >= 2 ? to.walk[0] : to.x;
  const destZ = to.walk?.length >= 2 ? to.walk[1] : to.z;
  const start = world.nearestNode(from.x, from.z, 250, from.y);
  const end = world.nearestNode(destX, destZ, 250);
  if (start < 0 || end < 0) {
    return { found: false, points: null, distance: airDistance, airDistance, seconds: null, mode };
  }

  const path = start === end ? [] : world.findPath(start, end, MAX_EXPAND);
  if (!path) {
    return { found: false, points: null, distance: airDistance, airDistance, seconds: null, mode };
  }

  const points = [from.x, from.z];
  for (const edge of path) {
    const a = world.eA[edge],
      b = world.eB[edge],
      step = a < b ? 1 : -1;
    for (let k = a; ; k += step) {
      appendUnique(points, world.rpx[k], world.rpz[k]);
      if (k === b) break;
    }
  }
  if (to.walk?.length >= 2) {
    for (let i = 0; i < to.walk.length; i += 2) appendUnique(points, to.walk[i], to.walk[i + 1]);
  } else {
    appendUnique(points, to.x, to.z);
  }
  const distance = polylineLength(points);
  return {
    found: true,
    points: thinPoints(points),
    distance,
    airDistance,
    seconds: estimateTravelSeconds(distance, mode),
    mode,
  };
}
