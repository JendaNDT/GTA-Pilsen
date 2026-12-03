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
 * Vrstva pro svět: polohy, výška a poloměr v metrech a seznam stromů po dlaždicích hry.
 * Soubor má stromy seřazené po dlaždicích 256 m (start) s polohou v dlaždici po 1/256 m.
 * chunkIndex(x, z) = index dlaždice hry nebo −1. Stromy nižší než minHeight se vynechají.
 */
export function canopyIndex(pack, chunkIndex, cells, minHeight = 0) {
  const header = pack?.header ?? {},
    count = header.count ?? 0,
    level = header.levelMeters ?? 0.2,
    tile = header.tile ?? 256,
    steps = header.localSteps ?? 256,
    [ox, oz] = header.origin ?? [0, 0];
  const x = new Float32Array(count),
    z = new Float32Array(count),
    height = new Float32Array(count),
    crown = new Float32Array(count),
    chunks = new Array(cells);
  let kept = 0;
  for (let cell = 0; cell < (header.cols ?? 0) * (header.rows ?? 0); cell++) {
    const x0 = ox + (cell % header.cols) * tile,
      z0 = oz + Math.floor(cell / header.cols) * tile;
    for (let i = pack.start[cell]; i < pack.start[cell + 1]; i++) {
      x[i] = x0 + (pack.lx[i] + 0.5) / steps;
      z[i] = z0 + (pack.lz[i] + 0.5) / steps;
      height[i] = pack.height[i] * level;
      crown[i] = pack.crown[i] * 0.1;
      if (height[i] < minHeight) continue;
      const ci = chunkIndex(x[i], z[i]);
      if (ci < 0) continue;
      (chunks[ci] ??= []).push(i);
      kept++;
    }
  }
  const osmHeight = new Float32Array(pack?.osmHeight?.length ?? 0);
  for (let i = 0; i < osmHeight.length; i++) osmHeight[i] = pack.osmHeight[i] * level;
  return { x, z, height, crown, chunks, osmHeight, kept };
}

/**
 * Platná vrstva: pole správných typů a délek, neklesající začátky dlaždic končící počtem stromů
 * a stejný počet výšek jako stromů v OSM.
 */
export function validCanopy(pack, osmCount) {
  const header = pack?.header,
    count = header?.count;
  if (!Number.isSafeInteger(count) || count < 0) return false;
  if (!Number.isSafeInteger(header.cols) || !Number.isSafeInteger(header.rows) || !Array.isArray(header.origin))
    return false;
  const typed = (name, Type, length) => pack[name] instanceof Type && pack[name].length === length;
  const cells = header.cols * header.rows;
  if (!typed('start', Uint32Array, cells + 1) || pack.start[0] !== 0 || pack.start[cells] !== count) return false;
  for (let i = 0; i < cells; i++) if (pack.start[i] > pack.start[i + 1]) return false;
  return (
    typed('lx', Uint16Array, count) &&
    typed('lz', Uint16Array, count) &&
    typed('height', Uint8Array, count) &&
    typed('crown', Uint8Array, count) &&
    (osmCount === undefined || typed('osmHeight', Uint8Array, osmCount))
  );
}
