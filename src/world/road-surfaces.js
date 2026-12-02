// Povrch cest, chodníky po stranách ulic a druh pěšiny z OpenStreetMap (E108).
// Vrstvu public/data/road-surfaces.json sestavuje tools/build_road_surfaces.py; kódy jsou shodné.
// Čisté funkce bez vykreslovače, používá je hra i Node.

/** Kódy povrchu (štítek OSM surface). */
export const ROAD_SURFACE = Object.freeze({
  neznamo: 0,
  asfalt: 1,
  beton: 2,
  dlazba: 3,
  kostky: 4,
  sterk: 5,
  hlina: 6,
  trava: 7,
  pisek: 8,
  drevo: 9,
  zpevneny: 10,
  nezpevneny: 11,
});

/** Chodník na straně ulice (štítky sidewalk, sidewalk:both, sidewalk:left/right). */
export const SIDEWALK_TAG = Object.freeze({ neznamo: 0, ano: 1, ne: 2, zvlast: 3 });

/** Druh pěšiny (štítek footway). */
export const FOOTWAY_KIND = Object.freeze({ jine: 0, chodnik: 1, prechod: 2, ostruvek: 3 });

// Třídy silnic z config.js (modul ho nenačítá, aby šel použít bez prohlížeče; shodu hlídá test).
const CLASS = { SERVICE: 13, PEDESTRIAN: 14, TRACK: 15, FOOTWAY: 16, PATH: 17, CYCLEWAY: 18, STEPS: 19 };

/**
 * Povrch, když ho mapa neuvádí. context: 2 měřené čtvrti, 1 hustá zástavba, 0 volná krajina
 * (surfaceContext v road-verge.js).
 */
export function defaultSurface(cls, context = 0) {
  if (cls === CLASS.TRACK) return ROAD_SURFACE.sterk;
  if (cls === CLASS.PATH) return ROAD_SURFACE.hlina;
  if (cls === CLASS.FOOTWAY) return context ? ROAD_SURFACE.dlazba : ROAD_SURFACE.sterk;
  if (cls === CLASS.CYCLEWAY) return ROAD_SURFACE.asfalt;
  if (cls === CLASS.PEDESTRIAN) return ROAD_SURFACE.dlazba;
  if (cls === CLASS.STEPS) return ROAD_SURFACE.beton;
  return ROAD_SURFACE.asfalt;
}

const FIELDS = [
  ['surface', 11],
  ['sidewalk', 15],
  ['footway', 3],
  ['width', 300],
];

/** Ověří tvar vrstvy: verze, otisk silnic a pole stejné délky s kódy v rozsahu. */
export function validRoadSurfaces(data) {
  if (data?.version !== 1 || typeof data.sources?.roads !== 'string' || typeof data.osm !== 'string') return false;
  const length = data.surface?.length;
  if (!Number.isSafeInteger(length) || length < 1) return false;
  return FIELDS.every(
    ([name, max]) =>
      Array.isArray(data[name]) &&
      data[name].length === length &&
      data[name].every((value) => Number.isInteger(value) && value >= 0 && value <= max),
  );
}

/**
 * Údaje pro rychlé dotazy světa, nebo null, když vrstva chybí či nepatří k silnicím hry.
 */
export function packRoadSurfaces(data, count) {
  if (!data || data.surface.length !== count) return null;
  return {
    surface: Uint8Array.from(data.surface),
    sidewalk: Uint8Array.from(data.sidewalk),
    footway: Uint8Array.from(data.footway),
    width: Uint16Array.from(data.width),
    osm: data.osm,
  };
}

/**
 * Strana ulice podle směru silnice (dx, dz) a směru od osy (ox, oz): −1 vlevo, 1 vpravo, jak je
 * chápe OpenStreetMap při pohledu na mapu se severem nahoře. Herní osa z míří na jih.
 */
export function roadSide(dx, dz, ox, oz) {
  return ox * dz - oz * dx > 0 ? -1 : 1;
}

/** Kód chodníku strany side (−1 vlevo, 1 vpravo) ze sloučeného údaje (vlevo | vpravo << 2). */
export function sidewalkTagOf(code, side) {
  return side < 0 ? code & 3 : (code >> 2) & 3;
}
