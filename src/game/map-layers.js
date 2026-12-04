// Vrstvy 2D mapy: výchozí zapnutí, režimové pravidlo pro sdílená kola a bezpečné ukládání.

export const MAP_LAYERS = [
  { id: 'landmarks', label: 'Památky' },
  { id: 'activities', label: 'Aktivity' },
  { id: 'transit', label: 'MHD' },
  { id: 'bikes', label: 'Kola' },
  { id: 'vehicles', label: 'Vozidla a garáž' },
  { id: 'police', label: 'Služebny' },
  { id: 'exploration', label: 'Prozkoumanost' },
];

const LAYER_IDS = new Set(MAP_LAYERS.map((layer) => layer.id));

/**
 * Vrátí normalizovaný stav vrstev 2D mapy.
 * U sdílených kol znamená `null` automatiku podle režimu (zapnuto pěšky a na kole, vypnuto v autě a vrtulníku).
 */
export function readMapLayers(raw) {
  const source = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return {
    landmarks: source.landmarks !== false,
    activities: source.activities !== false,
    transit: source.transit !== false,
    bikes: typeof source.bikes === 'boolean' ? source.bikes : null,
    vehicles: source.vehicles !== false,
    police: source.police !== false,
    exploration: source.exploration !== false,
  };
}

export function isLayerVisible(layers, id, mode = 'foot') {
  if (!LAYER_IDS.has(id)) return true;
  if (id === 'bikes' && (layers?.bikes === null || layers?.bikes === undefined)) {
    return mode === 'foot' || mode === 'bike';
  }
  return layers?.[id] !== false;
}

export function toggleMapLayer(layers, id, mode = 'foot') {
  const normalized = readMapLayers(layers);
  if (!LAYER_IDS.has(id)) return normalized;
  return { ...normalized, [id]: !isLayerVisible(normalized, id, mode) };
}

export function serializeMapLayers(layers) {
  return readMapLayers(layers);
}
