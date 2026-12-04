import { normalizeSearchText as normalize } from './search-text.js';
import { BIKE_STATION_ALIASES } from './bike-stations.js';
import { heliPlace, ownedCarPlace, stopPlace } from './map-targets.js';

const bikeKeys = new Set(BIKE_STATION_ALIASES.map(normalize));
const STREET_CLUSTER_RADIUS = 2200;

export const MAP_CATEGORIES = [
  { id: 'activities', label: 'Aktivity' },
  { id: 'landmarks', label: 'Památky' },
  { id: 'helis', label: 'Vrtulníky' },
  { id: 'garage', label: 'Garáž' },
  { id: 'bikes', label: 'Nejbližší kola' },
];

function nearestMunicipality(places, x, z) {
  let best = null,
    bestDist = Infinity;
  for (const [px, pz, name, type] of places ?? []) {
    if (type !== 'city' && type !== 'town' && type !== 'village') continue;
    const d = (px - x) ** 2 + (pz - z) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = name;
    }
  }
  return best;
}

/** Sestaví lehký rejstřík ulic ze silničních dat světa (jeden bod u středu každé ulice / obce). */
export function buildStreetIndex(world) {
  if (!world?.r?.name || !world.roadNames || !world.rOff || !world.rpx || !world.rpz) return [];
  const groups = new Map();
  const count = world.rCount ?? world.r.name.length;
  for (let i = 0; i < count; i++) {
    const name = world.roadNames[world.r.name[i]]?.trim();
    if (!name) continue;
    const start = world.rOff[i],
      end = world.rOff[i + 1] - 1;
    if (end < start) continue;
    const mid = (start + end) >> 1;
    const x = world.rpx[mid],
      z = world.rpz[mid];
    if (x < world.playMinX || x > world.playMaxX || z < world.playMinZ || z > world.playMaxZ) continue;
    let list = groups.get(name);
    if (!list) {
      list = [];
      groups.set(name, list);
    }
    let cluster = list.find((c) => Math.hypot(c.ax - x, c.az - z) <= STREET_CLUSTER_RADIUS);
    if (!cluster) {
      cluster = { ax: x, az: z, sx: 0, sz: 0, points: [] };
      list.push(cluster);
    }
    cluster.sx += x;
    cluster.sz += z;
    cluster.points.push([x, z]);
  }
  const out = [];
  for (const [name, clusters] of groups) {
    const multiple = clusters.length > 1;
    for (const c of clusters) {
      const cx = c.sx / c.points.length,
        cz = c.sz / c.points.length;
      let best = c.points[0],
        bestDist = Infinity;
      for (const pt of c.points) {
        const d = (pt[0] - cx) ** 2 + (pt[1] - cz) ** 2;
        if (d < bestDist) {
          bestDist = d;
          best = pt;
        }
      }
      const town = multiple ? nearestMunicipality(world.meta?.places, best[0], best[1]) : null;
      const title = town ? `${name} · ulice (${town})` : `${name} · ulice`;
      out.push({
        x: best[0],
        z: best[1],
        name,
        title,
        street: true,
        key: normalize(name),
        aliasKeys: [normalize(title)],
      });
    }
  }
  return out;
}

function withSearchKeys(place) {
  return {
    ...place,
    key: place.key ?? normalize(place.name),
    aliasKeys: place.aliasKeys ?? place.aliases?.map(normalize),
  };
}

function matchRank(place) {
  if (place.stop) return 2;
  if (place.street) return 1;
  return 0;
}

export function searchPlaces(rawQuery, { places, dynamicPlaces = [], focus }) {
  const query = normalize(rawQuery);
  if (!query) return [];
  const words = query.split(' ');
  const all = [...places, ...dynamicPlaces.map(withSearchKeys)];
  if (bikeKeys.has(query)) {
    const { x, z } = focus();
    const distance = (place) => (place.x - x) ** 2 + (place.z - z) ** 2;
    return all
      .filter((place) => place.bike)
      .sort((a, b) => distance(a) - distance(b))
      .slice(0, 6);
  }
  return all
    .filter((place) => {
      if (place.police) return words.every((word) => ('sluzebna ' + place.key).includes(word));
      if (place.bike || place.street) {
        const text = `${place.key} ${(place.aliasKeys ?? []).join(' ')}`;
        return words.every((word) => text.includes(word));
      }
      return place.key.includes(query) || place.aliasKeys?.some((alias) => alias.includes(query));
    })
    .sort(
      (a, b) =>
        Number(b.key === query || b.aliasKeys?.includes(query) || false) -
          Number(a.key === query || a.aliasKeys?.includes(query) || false) ||
        Number(b.key.startsWith(query)) - Number(a.key.startsWith(query)) ||
        matchRank(a) - matchRank(b) ||
        (a.title ?? a.name).localeCompare(b.title ?? b.name, 'cs', { numeric: true }),
    )
    .slice(0, 8);
}

export function categoryMatches(categoryId, { places, landmarks = [], helis = [], ownedCar = null, focus }) {
  const { x, z } = focus();
  const byDist = (a, b) => (a.x - x) ** 2 + (a.z - z) ** 2 - ((b.x - x) ** 2 + (b.z - z) ** 2);
  if (categoryId === 'activities') return places.filter((place) => place.activity).sort(byDist);
  if (categoryId === 'landmarks') {
    return landmarks
      .map((m) => ({ ...m, landmark: true }))
      .sort(byDist)
      .slice(0, 8);
  }
  if (categoryId === 'helis') return helis.map(heliPlace).sort(byDist);
  if (categoryId === 'garage') {
    const out = [];
    const own = ownedCarPlace(ownedCar);
    if (own) out.push(own);
    out.push(...places.filter((place) => place.garage));
    return out;
  }
  if (categoryId === 'bikes')
    return places
      .filter((place) => place.bike)
      .sort(byDist)
      .slice(0, 6);
  return [];
}

export function initMapSearch(world, selectPlace, stops, sites, focus, extra = {}) {
  const form = document.getElementById('bigmap-search');
  const input = document.getElementById('bigmap-query');
  const list = document.getElementById('bigmap-results');
  const places = [...world.meta.places, ...world.meta.landmarks]
    .filter(([x, z]) => x >= world.playMinX && x <= world.playMaxX && z >= world.playMinZ && z <= world.playMaxZ)
    .map(([x, z, name]) => ({ x, z, name, key: normalize(name) }));
  for (const site of sites) {
    if (site.activity || site.bike || !places.some((place) => place.name === site.name)) {
      places.push({ ...site, key: normalize(site.name), aliasKeys: site.aliases?.map(normalize) });
    }
  }
  for (const street of buildStreetIndex(world)) places.push(street);
  for (let i = 0; i < stops.length; i++) {
    const place = stopPlace(stops[i], i);
    places.push({ ...place, key: normalize(place.title) });
  }

  let activeCategory = null;
  const dynamicPlaces = () => {
    const out = (extra.helis?.() ?? []).map(heliPlace);
    const own = ownedCarPlace(extra.ownedCar?.());
    if (own) out.push(own);
    return out;
  };
  const clearResults = () => {
    activeCategory = null;
    list.replaceChildren();
    extra.onCategoryChange?.(null);
  };
  const choose = (place) => {
    input.value = '';
    clearResults();
    selectPlace(place);
  };
  const renderList = (items, emptyText) => {
    list.replaceChildren();
    for (const place of items) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = place.title ?? place.name;
      button.addEventListener('click', () => choose(place));
      item.append(button);
      list.append(item);
    }
    if (!items.length && emptyText) {
      const item = document.createElement('li');
      item.textContent = emptyText;
      list.append(item);
    }
  };
  const matches = () => searchPlaces(input.value, { places, dynamicPlaces: dynamicPlaces(), focus });

  document.getElementById('bigmap-controls').addEventListener('keydown', (event) => {
    if (event.code !== 'Escape') event.stopPropagation();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const [first] = matches();
    if (first) choose(first);
  });
  input.addEventListener('input', () => {
    activeCategory = null;
    extra.onCategoryChange?.(null);
    if (!normalize(input.value)) {
      list.replaceChildren();
      return;
    }
    renderList(matches(), 'Žádné místo nenalezeno.');
  });

  return {
    openCategory(categoryId) {
      if (activeCategory === categoryId) {
        clearResults();
        return;
      }
      input.value = '';
      const items = categoryMatches(categoryId, {
        places,
        landmarks: extra.landmarks?.() ?? [],
        helis: extra.helis?.() ?? [],
        ownedCar: extra.ownedCar?.() ?? null,
        focus,
      });
      if (items.length === 1) {
        choose(items[0]);
        return;
      }
      activeCategory = categoryId;
      extra.onCategoryChange?.(categoryId);
      renderList(items, 'Žádné místo v této kategorii.');
    },
    clearResults,
    hasResults: () => list.children.length > 0,
  };
}
