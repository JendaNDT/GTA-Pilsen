// Čistý přehled aktivních vozů MHD a policejních hlídek pro vykreslení a výběr na 2D mapě.
import { insideMap } from './map-view.js';
import { clamp } from '../util/math.js';

export const TRANSIT_COLORS = {
  tram: { fill: '#543912', stroke: '#f2be5c', text: '#ffe8ad', dot: '#f2be5c' },
  trolleybus: { fill: '#183f2a', stroke: '#79e3a2', text: '#ccffe0', dot: '#79e3a2' },
  bus: { fill: '#15344d', stroke: '#79d4e8', text: '#d2f4ff', dot: '#79d4e8' },
};

export const TRANSIT_LABELS = {
  tram: 'Tramvaj',
  trolleybus: 'Trolejbus',
  bus: 'Autobus',
};

const _p0 = { x: 0, z: 0, tx: 0, tz: 1 };
const _p1 = { x: 0, z: 0, tx: 0, tz: 1 };

export function transitVehiclePose(vehicle, out = { x: 0, z: 0, yaw: 0 }) {
  const meshPos = vehicle.visible ? vehicle.meshes?.[0]?.position : null;
  if (meshPos && Number.isFinite(meshPos.x) && Number.isFinite(meshPos.z)) {
    out.x = meshPos.x;
    out.z = meshPos.z;
    out.yaw = Number.isFinite(vehicle.yaw) ? vehicle.yaw : 0;
    return out;
  }
  const route = vehicle.route;
  if (route?.posAt && Number.isFinite(vehicle.s)) {
    const side = vehicle.side ?? 0;
    route.posAt(vehicle.s, side, _p0);
    out.x = Number.isFinite(vehicle.x) ? vehicle.x : _p0.x;
    out.z = Number.isFinite(vehicle.z) ? vehicle.z : _p0.z;
    if (Number.isFinite(_p0.tx) && Number.isFinite(_p0.tz) && (_p0.tx !== 0 || _p0.tz !== 0)) {
      out.yaw = Math.atan2(_p0.tx, _p0.tz);
    } else {
      const nextS = Math.min(route.length ?? vehicle.s + 4, vehicle.s + 4);
      route.posAt(nextS, side, _p1);
      const dx = _p1.x - _p0.x,
        dz = _p1.z - _p0.z;
      out.yaw = dx || dz ? Math.atan2(dx, dz) : Number.isFinite(vehicle.yaw) ? vehicle.yaw : 0;
    }
    return out;
  }
  out.x = Number.isFinite(vehicle.x) ? vehicle.x : 0;
  out.z = Number.isFinite(vehicle.z) ? vehicle.z : 0;
  out.yaw = Number.isFinite(vehicle.yaw) ? vehicle.yaw : 0;
  return out;
}

export function transitNextStop(vehicle, stops = []) {
  const tripStops = vehicle?.event?.trip?.stops;
  if (!tripStops?.length) return null;
  const rawIndex = Number.isInteger(vehicle.stopIndex) ? vehicle.stopIndex : 0;
  const atTerminus = rawIndex >= tripStops.length;
  const index = clamp(rawIndex, 0, tripStops.length - 1);
  const station = tripStops[index]?.stop;
  const stop = Number.isInteger(station) ? stops[station] : null;
  if (!stop) return null;
  const [name, x, z, code] = stop;
  const platform = code?.split('/')[1];
  const title = `${name} · ${platform ? `stanoviště ${platform}` : 'zastávka MHD'}`;
  return {
    station,
    name,
    title,
    x,
    z,
    boarding: Boolean(!atTerminus && vehicle.doorsOpen),
    atTerminus: atTerminus || index === tripStops.length - 1,
    leavingRoute: atTerminus,
  };
}

export function transitVehiclePlace(vehicle, stops = []) {
  const pose = transitVehiclePose(vehicle, { x: 0, z: 0, yaw: 0 });
  const type = vehicle.route?.type ?? 'bus';
  const ref = String(vehicle.route?.ref ?? '?');
  const label = TRANSIT_LABELS[type] ?? 'Spoj MHD';
  const destination = vehicle.destination ?? vehicle.event?.trip?.destination ?? '';
  const nextStop = transitNextStop(vehicle, stops);
  return {
    x: pose.x,
    z: pose.z,
    yaw: pose.yaw,
    name: `${label} ${ref}`,
    title: destination ? `${label} ${ref} → ${destination}` : `${label} ${ref}`,
    transitVehicle: true,
    vehicle,
    type,
    ref,
    destination,
    nextStop,
    routePts: vehicle.route?.pts ?? null,
    exact: true,
  };
}

export function collectTransitVehicles(vehicles = [], bounds = null) {
  const items = [];
  const pose = { x: 0, z: 0, yaw: 0 };
  for (const vehicle of vehicles) {
    if (!vehicle?.route) continue;
    transitVehiclePose(vehicle, pose);
    if (bounds && !insideMap(bounds, pose.x, pose.z)) continue;
    items.push({
      vehicle,
      x: pose.x,
      z: pose.z,
      yaw: pose.yaw,
      type: vehicle.route.type ?? 'bus',
      ref: String(vehicle.route.ref ?? '?'),
      destination: vehicle.destination ?? vehicle.event?.trip?.destination ?? '',
      demo: Boolean(vehicle.demoService),
    });
  }
  return items;
}

export function collectPolicePatrols(cars = [], wanted = 0, bounds = null) {
  if (!Number.isFinite(wanted) || wanted <= 0) return [];
  const patrols = [];
  for (const car of cars) {
    if (!car || car.mode !== 'police') continue;
    if (!Number.isFinite(car.x) || !Number.isFinite(car.z)) continue;
    if (bounds && !insideMap(bounds, car.x, car.z)) continue;
    patrols.push({ x: car.x, z: car.z, yaw: Number.isFinite(car.yaw) ? car.yaw : 0, car });
  }
  return patrols;
}

export function formatPursuitStatus(wanted = 0, offence = null) {
  const stars = Number.isFinite(wanted) ? clamp(Math.round(wanted), 0, 5) : 0;
  if (stars <= 0) return '';
  const label = `Pátrání ${'★'.repeat(stars)}`;
  const reason = typeof offence?.reason === 'string' ? offence.reason.trim() : '';
  return reason ? `${label} · ${reason}` : label;
}
