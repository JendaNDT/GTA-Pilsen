// Pravidla rychlého přesunu z 2D mapy a výběr bezpečného pěšího bodu přistání.
import { ACTIVITY_SITES } from './activity-sites.js';
import { GARAGE } from './garage.js';
import { insideMap } from './map-view.js';
import { travelBounds } from '../world/travel-bounds.js';

function matchLandmark(place, landmarks = []) {
  if (!place) return null;
  if (place.landmark) return landmarks.find((lm) => lm.name === place.name) ?? place;
  return landmarks.find((lm) => lm.name === place.name && Math.hypot(lm.x - place.x, lm.z - place.z) < 60) ?? null;
}

function resolveCandidate(place, { landmarks = [], activities = ACTIVITY_SITES, garage = null } = {}) {
  if (!place) return null;
  if (place.activity) {
    const site = activities.find((s) => (place.id && s.id === place.id) || s.name === place.name) ?? place;
    const pt = site.returnPoint ?? { x: site.x, z: site.z };
    return {
      kind: 'activity',
      name: site.name ?? place.name,
      x: pt.x,
      z: pt.z,
      yaw: pt.yaw,
      direct: Boolean(site.returnPoint),
    };
  }
  if (place.garage) {
    return { kind: 'garage', name: GARAGE.name, x: GARAGE.x, z: GARAGE.z, yaw: GARAGE.yaw, direct: false };
  }
  if (place.ownedCar) {
    const active = garage?.active;
    if (!active) return null;
    return { kind: 'ownedCar', name: 'Moje auto', x: active.x, z: active.z, yaw: active.yaw, direct: false };
  }
  if (place.stop || place.transitVehicle || place.bike || place.heli || place.police || place.street) return null;
  const landmark = matchLandmark(place, landmarks);
  if (!landmark) return null;
  return {
    kind: 'landmark',
    name: landmark.name,
    x: landmark.x,
    z: landmark.z,
    found: Boolean(landmark.found),
    direct: false,
  };
}

export function fastTravelState(
  place,
  {
    allowed = true,
    wanted = 0,
    mode = 'foot',
    car = null,
    landmarks = [],
    activities = ACTIVITY_SITES,
    garage = null,
    hasActiveJob = false,
    hasActiveShift = false,
    hasActiveRide = false,
    hasActiveActivity = false,
  } = {},
) {
  if (!allowed || !place) {
    return { supported: false, allowed: false, locked: false, reason: '', confirm: '', target: null };
  }
  const candidate = resolveCandidate(place, { landmarks, activities, garage });
  if (!candidate) {
    return { supported: false, allowed: false, locked: false, reason: '', confirm: '', target: null };
  }
  if (candidate.kind === 'ownedCar' && mode === 'car' && car && car === garage?.active) {
    return {
      supported: true,
      allowed: false,
      locked: true,
      reason: 'V tomhle autě už právě sedíš.',
      confirm: '',
      target: null,
    };
  }
  if (candidate.kind === 'landmark' && !candidate.found) {
    return {
      supported: true,
      allowed: false,
      locked: true,
      reason: 'Pro rychlý přesun místo nejdřív objev.',
      confirm: '',
      target: null,
    };
  }
  if (Number.isFinite(wanted) && wanted > 0) {
    return {
      supported: true,
      allowed: false,
      locked: true,
      reason: 'Během policejního pátrání se nelze rychle přesunout.',
      confirm: '',
      target: null,
    };
  }
  const confirm =
    hasActiveShift || hasActiveJob || hasActiveRide || hasActiveActivity
      ? 'Rychlý přesun ukončí současnou jízdu, zakázku nebo aktivitu. Pokračovat?'
      : '';
  return { supported: true, allowed: true, locked: false, reason: '', confirm, target: candidate };
}

export function findSafeFootSpot(world, point, bounds, isClear, { minRadius = 0, maxRadius = 1200 } = {}) {
  const usable = (x, z) => {
    if (!insideMap(bounds, x, z)) return false;
    const y = world.groundY(x, z, world.heightAt(x, z) + 1);
    return isClear({ x, y, z }, 0.9) && !world.onCarriageway(x, z, y, 0.5);
  };
  if (minRadius <= 0 && usable(point.x, point.z)) return { x: point.x, z: point.z };
  const startRadius = Math.max(2, minRadius);
  for (let radius = startRadius; radius <= maxRadius; radius += Math.max(2, radius * 0.15)) {
    const count = Math.min(96, Math.ceil(Math.PI * radius));
    for (let i = 0; i < count; i++) {
      const angle = (2 * Math.PI * i) / count;
      const x = point.x + radius * Math.cos(angle),
        z = point.z + radius * Math.sin(angle);
      if (usable(x, z)) return { x, z };
    }
  }
  return null;
}

export function resolveFastTravelSpot(game, target) {
  if (!target) return null;
  const bounds = travelBounds(game.world, 'foot');
  const isClear = (pt, r) => game._platformClear(pt, r);
  if (target.direct && insideMap(bounds, target.x, target.z)) {
    const y = game.world.groundY(target.x, target.z, game.world.heightAt(target.x, target.z) + 1);
    if (!game.world.isWater(target.x, target.z, y)) {
      return { x: target.x, z: target.z, yaw: target.yaw };
    }
  }
  const minRadius = target.kind === 'ownedCar' ? 2.5 : 0;
  const spot = findSafeFootSpot(game.world, target, bounds, isClear, { minRadius });
  return spot ? { x: spot.x, z: spot.z, yaw: target.yaw } : null;
}
