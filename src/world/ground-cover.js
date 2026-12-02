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
 * Index zeleně (2G − R − B) / (R + G + B): o kolik zelená převyšuje červenou a modrou vůči jasu
 * bodu. Na tlumených barvách ortofota odliší trávník (kolem 0,14) od stínu (0,06), dlažby (0,02)
 * i střechy (pod 0) líp než grassGreenness, které tmavou zeleň a šedé střechy hodnotí podobně.
 */
export function vegetationIndex(red, green, blue) {
  return (2 * green - red - blue) / Math.max(1, red + green + blue);
}

/**
 * Práh indexu zeleně: pod dolní mezí nic, nad horní plná zeleň. Zahrady ve vilových čtvrtích
 * mají na tlumeném ortofotu index jen 0,03–0,07, dlažba dvora 0,02.
 */
export const GREEN_THRESHOLD = Object.freeze([0.04, 0.08]);
/** Jas (0–255), pod kterým je bod stín, ne zeleň. */
export const SHADOW_LUMA = Object.freeze([42, 70]);
/** Jas, nad kterým je bod světlá dlažba nebo střecha, ne zeleň. */
export const BRIGHT_LUMA = Object.freeze([165, 195]);
/** Šedá, kterou ortofoto vyplňuje místa bez snímku. */
const NEUTRAL = 128;

/**
 * Maska zeleně pro obrázek RGBA (width × height). Index zeleně (vegetationIndex), stíny a místa
 * bez snímku dají 0. Otevření 3 × 3 (minimum, potom maximum) odstraní osamocené body, slabé
 * rozmazání [1, 2, 1] změkčí okraj. Vrací Uint8Array width × height s hodnotami 0–255.
 */
export function vegetationMask(rgba, width, height) {
  const count = width * height;
  let raw = new Uint8Array(count);
  const [g0, g1] = GREEN_THRESHOLD,
    [s0, s1] = SHADOW_LUMA,
    [b0, b1] = BRIGHT_LUMA;
  const step = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  for (let p = 0, k = 0; p < count; p++, k += 4) {
    const r = rgba[k],
      g = rgba[k + 1],
      b = rgba[k + 2];
    if (r === NEUTRAL && g === NEUTRAL && b === NEUTRAL) continue;
    const index = (2 * g - r - b) / (r + g + b || 1);
    if (index <= g0) continue;
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const value = step((index - g0) / (g1 - g0)) * step((luma - s0) / (s1 - s0)) * (1 - step((luma - b0) / (b1 - b0)));
    raw[p] = (value * 255 + 0.5) | 0;
  }
  raw = morph(raw, width, height, true);
  raw = morph(raw, width, height, false);
  return blur(raw, width, height);
}

// Minimum (erode = true) nebo maximum v okolí 3 × 3, oddělitelně po řádcích a sloupcích.
function morph(source, width, height, erode) {
  const rows = new Uint8Array(source.length),
    out = new Uint8Array(source.length);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const p = row + x;
      let v = source[p];
      const l = source[x > 0 ? p - 1 : p],
        r = source[x < width - 1 ? p + 1 : p];
      if (erode) {
        if (l < v) v = l;
        if (r < v) v = r;
      } else {
        if (l > v) v = l;
        if (r > v) v = r;
      }
      rows[p] = v;
    }
  }
  for (let y = 0; y < height; y++) {
    const up = y > 0 ? -width : 0,
      down = y < height - 1 ? width : 0;
    for (let p = y * width, end = p + width; p < end; p++) {
      let v = rows[p];
      const u = rows[p + up],
        d = rows[p + down];
      if (erode) {
        if (u < v) v = u;
        if (d < v) v = d;
      } else {
        if (u > v) v = u;
        if (d > v) v = d;
      }
      out[p] = v;
    }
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
