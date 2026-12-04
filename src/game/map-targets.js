// Výběr cílů na 2D mapě podle viditelných vrstev, včetně vrtulníků, vlastního auta, vozů a zastávek MHD.
import { isLayerVisible } from './map-layers.js';
import { transitVehiclePlace, transitVehiclePose } from './map-live.js';

export const HELI_SITES = [
  { x: 106, z: -1596, name: 'Heliport FN Lochotín', aliases: ['vrtulník', 'heliport', 'FN Lochotín', 'Lochotín'] },
  { x: 984, z: -396, name: 'Heliport Prazdroj', aliases: ['vrtulník', 'heliport', 'Prazdroj', 'pivovar'] },
  { x: -266, z: 1314, name: 'Heliport Bory', aliases: ['vrtulník', 'heliport', 'Bory'] },
  { x: 48, z: 52, name: 'Vrtulník · náměstí Republiky', aliases: ['vrtulník', 'heliport', 'náměstí Republiky'] },
];

export function heliPlace(heli) {
  return {
    x: heli.x,
    z: heli.z,
    name: heli.name || 'Vrtulník',
    aliases: heli.aliases ?? ['vrtulník', 'heliport'],
    exact: true,
    heli: true,
    access: 'Volný vrtulník. Nastoupíš klávesou F, pro vzlet podrž mezerník.',
  };
}

export function ownedCarPlace(car) {
  if (!car) return null;
  return {
    x: car.x,
    z: car.z,
    name: 'Moje auto',
    aliases: ['vlastní auto', 'moje auto', 'zaparkované auto'],
    exact: true,
    ownedCar: true,
    access: 'Tvoje zaparkované auto z garáže.',
  };
}

export function stopPlace(stop, station) {
  const [name, x, z, code] = stop;
  const platform = code?.split('/')[1];
  const title = `${name} · ${platform ? `stanoviště ${platform}` : 'zastávka MHD'}`;
  return { x, z, name, title, stop: true, station, exact: true };
}

export function siteLayer(site) {
  if (site.activity) return 'activities';
  if (site.bike) return 'bikes';
  if (site.garage || site.heli || site.ownedCar) return 'vehicles';
  if (site.police) return 'police';
  if (site.transit || site.stop || site.transitVehicle) return 'transit';
  if (site.landmark) return 'landmarks';
  return null;
}

function siteRadius(site, scale) {
  if (site.activity || site.garage || site.heli || site.ownedCar) return 15 / scale;
  if (site.bike || site.police || site.landmark) return 13 / scale;
  return Math.min(28, 14 / scale);
}

function isRenderedAtScale(site, scale) {
  if (site.police || site.garage) return scale >= 0.08;
  if (site.activity || site.bike || site.heli || site.ownedCar || site.landmark) return true;
  if (site.stop) return scale >= 0.45;
  return scale >= 1.1;
}

export function pickMapTarget(
  point,
  { scale, mode, layers, sites = [], landmarks = [], helis = [], ownedCar, timetable, transitVehicles = [] },
) {
  const show = (id) => !id || isLayerVisible(layers, id, mode);
  let best = null,
    bestDist = Infinity;

  const consider = (candidate, radius) => {
    const distance = Math.hypot(candidate.x - point.x, candidate.z - point.z);
    if (distance < radius && distance < bestDist) {
      bestDist = distance;
      best = candidate;
    }
  };

  for (const site of sites) {
    if (!show(siteLayer(site)) || !isRenderedAtScale(site, scale)) continue;
    consider(site, siteRadius(site, scale));
  }
  if (show('landmarks')) {
    for (const m of landmarks) consider({ ...m, landmark: true }, 13 / scale);
  }
  if (show('vehicles')) {
    const own = ownedCarPlace(ownedCar);
    if (own) consider(own, 15 / scale);
    for (const h of helis) consider(heliPlace(h), 15 / scale);
  }
  if (show('transit')) {
    if (scale >= 0.45 && timetable?.nearby) {
      const stopRadius = 12 / scale;
      for (const [index] of timetable.nearby(point.x, point.z, stopRadius)) {
        consider(stopPlace(timetable.stops[index], index), stopRadius);
      }
    }
    const vehicleRadius = (scale < 0.14 ? 10 : 16) / scale;
    const pose = { x: 0, z: 0, yaw: 0 };
    let bestVehicle = null,
      bestVehicleDist = Infinity;
    for (const vehicle of transitVehicles) {
      if (!vehicle?.route) continue;
      transitVehiclePose(vehicle, pose);
      const distance = Math.hypot(pose.x - point.x, pose.z - point.z);
      if (distance < vehicleRadius && distance < bestVehicleDist) {
        bestVehicleDist = distance;
        bestVehicle = vehicle;
      }
    }
    if (bestVehicle && bestVehicleDist <= bestDist + 2 / scale) {
      best = transitVehiclePlace(bestVehicle, timetable?.stops);
    }
  }
  return best;
}
