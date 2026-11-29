import { BIKE_COLOR } from './bike-stations.js';

export function writeMarker(out, index, x, z, color, size, local = false) {
  const marker = out[index] ?? (out[index] = {});
  marker.x = x;
  marker.z = z;
  marker.color = color;
  marker.size = size;
  if (local) marker.local = true;
  else if (marker.local) delete marker.local;
  return index + 1;
}

export function collectMarkers(out, state) {
  const { focus, mode, vehicles, transit } = state;
  let index = state.jobs.writeMarkers(out);
  index = state.shifts.writeMarkers(out, index);
  if (mode === 'foot' || mode === 'transit') {
    for (const i of state.nearbyStops) {
      const stop = transit.timetable.stops[i];
      index = writeMarker(out, index, stop[1], stop[2], '#8ee1d9', 2.8, true);
    }
  }
  for (const station of state.bikes.stations) {
    if ((station.x - focus.x) ** 2 + (station.z - focus.z) ** 2 < 330 ** 2)
      index = writeMarker(out, index, station.x, station.z, BIKE_COLOR, 3.5, true);
  }
  const policeColor = Math.floor(state.time * 4) % 2 ? '#3d8bfd' : '#e2483d';
  for (const car of vehicles.cars) {
    if (car.mode === 'police') index = writeMarker(out, index, car.x, car.z, policeColor, 4.5, true);
  }
  for (const heli of state.helis) {
    if (heli !== state.heli) index = writeMarker(out, index, heli.x, heli.z, '#7fd0ff', 4, true);
  }
  for (const place of state.jobs.landmarks) {
    if (!place.found) index = writeMarker(out, index, place.x, place.z, '#aab3ba', 3.5, true);
  }
  const last = state.player.lastCar;
  if (mode === 'foot' && last && vehicles.cars.includes(last) && Math.hypot(last.x - focus.x, last.z - focus.z) < 500) {
    index = writeMarker(out, index, last.x, last.z, '#ffffff', 4.5);
  }
  out.length = index;
  return out;
}
