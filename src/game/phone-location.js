import { insideMap } from './map-view.js';
import { travelBounds } from '../world/travel-bounds.js';

// Směr od středu herní oblasti. Pro šipku stačí směr, polohu telefonu mimo mapu neuchováváme.
export function phoneDirection(origin, latitude, longitude) {
  const rad = Math.PI / 180;
  const lat = latitude * rad,
    start = origin.lat * rad,
    lon = (longitude - origin.lon) * rad;
  const angle = Math.atan2(
    Math.sin(lon) * Math.cos(lat),
    Math.cos(start) * Math.sin(lat) - Math.sin(start) * Math.cos(lat) * Math.cos(lon),
  );
  return { x: Math.sin(angle), z: -Math.cos(angle) };
}

export function arrowOnEdge(view, direction) {
  // Na přehledové mapě patří šipka k hranici města, při přiblížení k viditelnému okraji.
  const [left, top] = view.screen(view.area.minX, view.area.minZ);
  const [right, bottom] = view.screen(view.area.maxX, view.area.maxZ);
  const cx = view.width / 2,
    cy = view.height / 2;
  const reach = (component, distance) =>
    Math.abs(component) < 1e-10 ? Infinity : Math.max(0, distance - 15) / Math.abs(component);
  const dx = direction.x,
    dz = direction.z;
  const length = Math.min(
    reach(dx, dx > 0 ? Math.min(right, view.width) - cx : cx - Math.max(0, left)),
    reach(dz, dz > 0 ? Math.min(bottom, view.height) - cy : cy - Math.max(0, top)),
  );
  return { x: cx + length * dx, y: cy + length * dz, angle: Math.atan2(dz, dx) };
}

export function phoneFootSpot(game, point, bounds) {
  const w = game.world;
  const usable = (x, z) => {
    if (!insideMap(bounds, x, z)) return false;
    const y = w.groundY(x, z, w.heightAt(x, z) + 1);
    return game._platformClear({ x, y, z }, 0.9) && !w.onCarriageway(x, z, y, 0.5);
  };
  if (usable(point.x, point.z)) return point;
  // Hledáme od nejbližšího okolí; ve vodě nebo za rozsáhlou překážkou rozšiřujeme okruh.
  for (let radius = 2; radius <= 1200; radius += Math.max(2, radius * 0.15)) {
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

export function initPhoneLocation(game, { button, status, active, play, openMap, showClock }) {
  let request = 0;
  function cancel() {
    request++;
    button.disabled = false;
    status.textContent = '';
  }
  function apply(coords) {
    const { latitude, longitude } = coords;
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180
    ) {
      status.textContent = 'Telefon vrátil neplatnou polohu. Zkus to znovu.';
      return;
    }
    const w = game.world,
      bounds = travelBounds(w, 'foot');
    const point = w.gpsToWorld(latitude, longitude);
    const inside = insideMap(bounds, point.x, point.z);
    const spot = inside ? phoneFootSpot(game, point, bounds) : null;
    if (inside && !spot) {
      status.textContent = 'U této polohy se nepodařilo najít schůdné místo.';
      return;
    }
    if (game.shifts.active || game.ride || (inside && (game.activities.active || game.jobs.job))) {
      const message = inside
        ? 'Přesun ukončí současnou jízdu nebo aktivitu. Pokračovat?'
        : 'Změna času ukončí jízdu MHD. Zůstaneš na stejném místě. Pokračovat?';
      if (!confirm(message)) {
        status.textContent = '';
        return;
      }
    }
    const previousRide = !inside && game.ride && { x: game.focus.x, y: game.focus.y, z: game.focus.z };
    if (spot && game.jobs.job) game.jobs.interrupt('Přesun podle telefonu', false);
    game.usePragueTime();
    if (spot) {
      game._toFoot(spot.x, spot.z);
      game.player.setWalking(true);
      game._updateCamera(0);
      game.areaMap.phoneDirection = null;
    } else {
      if (previousRide) game.player.place(previousRide.x, previousRide.z, previousRide.y);
      const center = w.worldToGps((bounds.minX + bounds.maxX) / 2, (bounds.minZ + bounds.maxZ) / 2);
      game.areaMap.phoneDirection = phoneDirection(center, latitude, longitude);
    }
    showClock();
    const saved = game.save();
    if (inside) {
      play();
      game.hud.toast(saved ? 'Jsi u polohy telefonu. Platí aktuální čas v Plzni.' : game.saveError);
    } else {
      game.areaMap.phoneSaveError = saved ? '' : game.saveError;
      openMap();
      game.areaMap.view.overview();
      game.areaMap.render();
    }
  }
  button.addEventListener('click', () => {
    if (button.disabled || !active()) return;
    if (!navigator.geolocation || !window.isSecureContext) {
      status.textContent = 'Poloha není dostupná. Otevři hru přes HTTPS v prohlížeči s přístupem k poloze.';
      return;
    }
    const id = ++request;
    button.disabled = true;
    status.textContent = 'Zjišťuji polohu telefonu…';
    const current = () => id === request && active();
    const fail = (error) => {
      if (!current()) return;
      button.disabled = false;
      status.textContent =
        error?.code === 1
          ? 'Přístup k poloze je zamítnutý. Povolení můžeš změnit v nastavení webu.'
          : error?.code === 3
            ? 'Telefon včas neurčil polohu. Zkus to znovu.'
            : 'Polohu se nepodařilo zjistit. Zkus to znovu.';
    };
    try {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => {
          if (!current()) return;
          button.disabled = false;
          apply(coords);
        },
        fail,
        { enableHighAccuracy: true, maximumAge: 0, timeout: 12000 },
      );
    } catch (error) {
      fail(error);
    }
  });
  return cancel;
}
