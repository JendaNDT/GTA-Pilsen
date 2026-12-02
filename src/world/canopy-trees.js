// Stromy podle výšky nad zemí a ortofota (E113). Vrstva public/data/canopy-trees.bin doplní
// stromy, které v OpenStreetMap nejsou, a stromům z OSM dá změřenou výšku. Čisté funkce bez
// vykreslovače, používá je hra i Node.

/** Výška modelu (m) podle typu z tree-models.js: listnatý, jehličnatý, keř, ovocný. */
export const MODEL_HEIGHT = Object.freeze([7.56, 8.75, 2.13, 5.27]);
/** Poloměr koruny modelu (m) při měřítku 1. */
export const MODEL_CROWN = 2.6;

/** Zda hra stromy z vrstvy použije: ne s ?stromy=puvodni ani ?obraz=puvodni. */
export function canopyEnabled(param = null, original = false) {
  return param !== 'puvodni' && !original;
}

/**
 * Úzká a vysoká koruna (výška aspoň 4,5× poloměr, od 10 m) je jehličnan, jinak listnatý strom.
 * Na vzorku Lochotína a vilové čtvrti tak vyjde 11 % jehličnanů. Typ podle mapy (leaf_type) má
 * přednost; tady jde jen o stromy bez něj.
 */
export function canopyLeaf(height, crown) {
  return height >= 10 && height >= 4.5 * crown ? 2 : 1;
}

/**
 * Měřítko modelu typu type pro strom vysoký height m s korunou o poloměru crown m (0 = neznámý):
 * size pro šířku, sy pro výšku. Poměr výšky a šířky zůstává v mezích 0,6–2,2 dosavadního tvaru.
 */
export function treeScale(type, height, crown = 0) {
  const sy = Math.min(4, Math.max(0.3, height / MODEL_HEIGHT[type]));
  const wide = crown > 0 ? crown / MODEL_CROWN : sy;
  const size = Math.min(sy / 0.6, Math.max(sy / 2.2, Math.min(2.6, Math.max(0.4, wide))));
  return { size, sy };
}

/**
 * Vrstva pro svět: polohy, výška a poloměr v metrech a seznam stromů po dlaždicích.
 * chunkIndex(x, z) = index dlaždice nebo −1. Stromy nižší než minHeight se vynechají.
 */
export function canopyIndex(pack, chunkIndex, cells, minHeight = 0) {
  const count = pack?.header?.count ?? 0,
    level = pack?.header?.levelMeters ?? 0.2;
  const x = new Float32Array(count),
    z = new Float32Array(count),
    height = new Float32Array(count),
    crown = new Float32Array(count),
    chunks = new Array(cells);
  let kept = 0;
  for (let i = 0; i < count; i++) {
    x[i] = pack.x[i] * 0.1;
    z[i] = pack.z[i] * 0.1;
    height[i] = pack.height[i] * level;
    crown[i] = pack.crown[i] * 0.1;
    if (height[i] < minHeight) continue;
    const ci = chunkIndex(x[i], z[i]);
    if (ci < 0) continue;
    (chunks[ci] ??= []).push(i);
    kept++;
  }
  const osmHeight = new Float32Array(pack?.osmHeight?.length ?? 0);
  for (let i = 0; i < osmHeight.length; i++) osmHeight[i] = pack.osmHeight[i] * level;
  return { x, z, height, crown, chunks, osmHeight, kept };
}

/** Platná vrstva: pole správných typů a délek a stejný počet výšek jako stromů v OSM. */
export function validCanopy(pack, osmCount) {
  const count = pack?.header?.count;
  if (!Number.isSafeInteger(count) || count < 0) return false;
  const typed = (name, Type, length) => pack[name] instanceof Type && pack[name].length === length;
  return (
    typed('x', Int32Array, count) &&
    typed('z', Int32Array, count) &&
    typed('height', Uint8Array, count) &&
    typed('crown', Uint8Array, count) &&
    (osmCount === undefined || typed('osmHeight', Uint8Array, osmCount))
  );
}
