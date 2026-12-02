// Zeleň ve městě podle ortofota (E112). Z bloku ortofota 2 m na bod vznikne maska zeleně
// 0–255: zahrady, předzahrádky a trávníky mezi domy. Dvory, střechy a stíny zůstanou 0.
// Čisté funkce bez vykreslovače, používá je hra i Node.
import { LC } from '../config.js';
import { fillLandPolygon } from './terrain-classes.js';

/**
 * Zelenost bodu ortofota 0,2–1 (1 = trávník). Sdílí ji maska zeleně i tráva (grass.js).
 */
export function grassGreenness(red, green, blue) {
  return Math.max(0.2, Math.min(1, (green - red * 0.73 - blue * 0.18) / 55 + 0.38));
}

/** Plochy, ve kterých se zeleň podle ortofota kreslí (a podklad bez mapové plochy). */
export const GREEN_COVER_LAND = new Set([LC.RESIDENTIAL, LC.COMMERCIAL, LC.INDUSTRIAL, LC.CONSTRUCTION]);
/**
 * Práh zelenosti: pod dolní mezí nic, nad horní plná zeleň. Ortofoto má tlumené barvy:
 * trávník vychází kolem 0,85, silnice 0,7, dlažba dvora 0,6 a šedá 0,59.
 */
export const GREEN_THRESHOLD = Object.freeze([0.72, 0.84]);
/** Jas (0–255), pod kterým je bod stín, ne zeleň. */
export const SHADOW_LUMA = Object.freeze([42, 70]);
/** Jas, nad kterým je bod světlá dlažba nebo střecha, ne zeleň. */
export const BRIGHT_LUMA = Object.freeze([165, 195]);
/** Šedá, kterou ortofoto vyplňuje místa bez snímku. */
const NEUTRAL = 128;

const smoothstep = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Maska zeleně pro obrázek RGBA (width × height). Zelenost jako grassGreenness, stíny a místa
 * bez snímku dají 0. Otevření 3 × 3 (minimum, potom maximum) odstraní osamocené body, slabé
 * rozmazání [1, 2, 1] změkčí okraj. Vrací Uint8Array width × height s hodnotami 0–255.
 */
export function vegetationMask(rgba, width, height) {
  const count = width * height;
  let raw = new Uint8Array(count);
  for (let p = 0, k = 0; p < count; p++, k += 4) {
    const r = rgba[k],
      g = rgba[k + 1],
      b = rgba[k + 2];
    if (r === NEUTRAL && g === NEUTRAL && b === NEUTRAL) continue;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const value =
      smoothstep(GREEN_THRESHOLD[0], GREEN_THRESHOLD[1], grassGreenness(r, g, b)) *
      smoothstep(SHADOW_LUMA[0], SHADOW_LUMA[1], luma) *
      (1 - smoothstep(BRIGHT_LUMA[0], BRIGHT_LUMA[1], luma));
    raw[p] = Math.round(value * 255);
  }
  raw = morph(raw, width, height, Math.min);
  raw = morph(raw, width, height, Math.max);
  return blur(raw, width, height);
}

// Minimum nebo maximum v okolí 3 × 3 (oddělitelně po řádcích a sloupcích).
function morph(source, width, height, pick) {
  const rows = new Uint8Array(source.length),
    out = new Uint8Array(source.length);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      rows[p] = pick(source[p], source[x > 0 ? p - 1 : p], source[x < width - 1 ? p + 1 : p]);
    }
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      out[p] = pick(rows[p], rows[y > 0 ? p - width : p], rows[y < height - 1 ? p + width : p]);
    }
  return out;
}

function blur(source, width, height) {
  const rows = new Uint16Array(source.length),
    out = new Uint8Array(source.length);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      rows[p] = source[x > 0 ? p - 1 : p] + 2 * source[p] + source[x < width - 1 ? p + 1 : p];
    }
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      out[p] = Math.round((rows[y > 0 ? p - width : p] + 2 * rows[p] + rows[y < height - 1 ? p + width : p]) / 16);
    }
  return out;
}

/**
 * Hodnota masky zeleně v bodě (x, z) místních metrů dlaždice. mask = maska bloku ortofota
 * o straně dimension bodů, tile = orthophotoTile() (posun dlaždice v bloku), 2 m na bod.
 */
export function coverAt(mask, dimension, tile, x, z) {
  const px = Math.min(tile.pixels - 1, Math.max(0, Math.floor(x / 2))),
    pz = Math.min(tile.pixels - 1, Math.max(0, Math.floor(z / 2)));
  return mask[(tile.top + pz) * dimension + tile.left + px];
}

/**
 * Do masky detailu terénu (terrain-classes.js) doplní kód 1 (tráva) tam, kde leží zeleň přes
 * 50 % v ploše GREEN_COVER_LAND nebo mimo mapové plochy a kde maska zatím detail nemá.
 * eligible = Uint8Array stejné velikosti: 1 tam, kde se zeleň smí kreslit. cover(i, j) vrací
 * hodnotu masky zeleně pro bod masky.
 */
export function stampGreenCover(mask, eligible, pixels, cover) {
  let count = 0;
  for (let j = 0; j < pixels; j++)
    for (let i = 0; i < pixels; i++) {
      const p = j * pixels + i;
      if (mask[p] !== 0 || !eligible[p] || cover(i, j) <= 127) continue;
      mask[p] = 1;
      count++;
    }
  return count;
}

/**
 * Kde smí zeleň být (1) v masce dlaždice (roh x, z, strana size, pixels × pixels): plochy
 * GREEN_COVER_LAND a podklad bez mapové plochy. Plochy se kreslí ve stejném pořadí skupin jako
 * maska detailu (groups = LAND_GROUP, voda poslední), takže park v zástavbě zeleň vyloučí.
 */
export function greenCoverEligible(land, polygons, groups, x, z, size, pixels) {
  const eligible = new Uint8Array(pixels * pixels).fill(1),
    step = size / pixels;
  for (let order = 0; order <= 3; order++)
    for (const id of polygons ?? []) {
      const cls = land.cls[id];
      if ((cls === LC.WATER ? 3 : groups[cls]) !== order) continue;
      fillLandPolygon(land, id, x, z, step, pixels, eligible, GREEN_COVER_LAND.has(cls) ? 1 : 0);
    }
  return eligible;
}

/** Zda se zeleň kreslí: s ortofotem, ne s ?zelen=0 ani ?obraz=puvodni. */
export function greenCoverEnabled(orthophoto, param = null, original = false) {
  return Boolean(orthophoto) && param !== '0' && !original;
}
