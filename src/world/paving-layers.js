// Vrstvy atlasu dlažby public/textures/paving (pořadí jako tools/paving-textures.json) a skutečná
// strana fotografie v metrech podle Poly Haven. Bez závislosti na vykreslovači, používá je i Node.

export const PAVING_LAYER = Object.freeze({
  mozaika: 0,
  beton: 1,
  kostky: 2,
  asfalt: 3,
  mlat: 4,
  hlina: 5,
});

export const PAVING_SIZE = Object.freeze([1.0, 1.8, 2.5, 2.0, 2.25, 3.0]);

/** Za touto vzdáleností od kamery (m) se fotografie dlažby nečte a zůstane průměrná barva. */
export const PAVING_FAR = 250;

/**
 * Zda se kreslí dlažba z atlasu (E107): od střední předvolby, ne s ?dlazba=0 ani ?obraz=puvodni.
 */
export function pavingEnabled(quality, param = null, original = false) {
  return Boolean(quality.roadDetail) && param !== '0' && !original;
}
