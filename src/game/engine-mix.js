// Směs nahrávek motoru podle otáček a plynu. Čisté funkce bez Web Audio.
// Vrstva je smyčka nahraná při stálých otáčkách: { rpm, load: 'on' | 'off' | 'both' }.

const MIN_RATE = 0.5;
const MAX_RATE = 2;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

// Dvě nejbližší vrstvy skupiny se prolnou se stejným výkonem (cos/sin), takže hlasitost
// při průjezdu otáček neklesá ani nestoupá.
function blendGroup(layers, indices, rpm, weight, out) {
  if (!indices.length || weight <= 0) return;
  const sorted = indices.slice().sort((a, b) => layers[a].rpm - layers[b].rpm);
  const lowest = sorted[0],
    highest = sorted.at(-1);
  if (rpm <= layers[lowest].rpm) {
    out[lowest].gain += weight;
    return;
  }
  if (rpm >= layers[highest].rpm) {
    out[highest].gain += weight;
    return;
  }
  for (let i = 0; i + 1 < sorted.length; i++) {
    const a = sorted[i],
      b = sorted[i + 1];
    if (rpm > layers[b].rpm) continue;
    const t = (rpm - layers[a].rpm) / (layers[b].rpm - layers[a].rpm);
    out[a].gain += weight * Math.cos((t * Math.PI) / 2);
    out[b].gain += weight * Math.sin((t * Math.PI) / 2);
    return;
  }
}

// Vrátí pro každou vrstvu hlasitost (gain) a rychlost přehrávání (rate).
// Součet druhých mocnin hlasitostí je vždy 1 (stálý výkon směsi).
export function engineMix(layers, rpm, load = 1) {
  const out = layers.map((layer) => ({
    gain: 0,
    rate: clamp(Math.max(1, rpm) / layer.rpm, MIN_RATE, MAX_RATE),
  }));
  const on = [],
    off = [];
  layers.forEach((layer, i) => {
    if (layer.load !== 'off') on.push(i);
    if (layer.load !== 'on') off.push(i);
  });
  const throttle = clamp(Number.isFinite(load) ? load : 0, 0, 1);
  // Bez samostatných vrstev bez plynu hraje vždy skupina pod plynem.
  const onWeight = off.length === on.length ? 1 : Math.sin((throttle * Math.PI) / 2);
  const offWeight = off.length === on.length ? 0 : Math.cos((throttle * Math.PI) / 2);
  const safeRpm = Number.isFinite(rpm) ? rpm : 0;
  blendGroup(layers, on, safeRpm, onWeight, out);
  blendGroup(layers, off, safeRpm, offWeight, out);
  // Vrstvy sdílené oběma skupinami (load: 'both') mohou dostat příspěvek dvakrát.
  const power = Math.hypot(...out.map((entry) => entry.gain));
  if (power > 0) for (const entry of out) entry.gain /= power;
  return out;
}

// Celková hlasitost motoru: pod plynem hlasitější, s otáčkami mírně stoupá.
export function engineLevel(rpm, load, maxRpm) {
  const rate = clamp((Number.isFinite(rpm) ? rpm : 0) / maxRpm, 0, 1);
  const throttle = clamp(Number.isFinite(load) ? load : 0, 0, 1);
  return 0.5 + 0.25 * rate + 0.25 * throttle;
}

// Odhad otáček pro auta bez fyzikální převodovky: pět stupňů podle rychlosti v m/s.
const SHIFT_SPEEDS = [0, 6.5, 12, 18, 25, 34];
export function estimateRpm(speed) {
  const v = Math.max(0, Number.isFinite(speed) ? speed : 0);
  if (v < 0.5) return 900;
  for (let gear = 1; gear < SHIFT_SPEEDS.length; gear++) {
    if (v < SHIFT_SPEEDS[gear] || gear === SHIFT_SPEEDS.length - 1) {
      const low = SHIFT_SPEEDS[gear - 1],
        high = SHIFT_SPEEDS[gear];
      const t = Math.min(1, (v - low) / (high - low));
      return Math.round(gear === 1 ? 1100 + t * 2900 : 2300 + t * 1900);
    }
  }
  return 4200;
}

// Nahrávky obvykle končí kolem 2 500–3 000 ot./min, motor ve hře točí až 6 200.
// Otáčky hry se proto rozprostřou od nejnižší vrstvy po nejvyšší vrstvu zrychlenou
// nejvýš `headroom` krát, aby vysoké otáčky nezněly nepřirozeně zrychleně.
export const GAME_IDLE_RPM = 1000;
export function soundRpm(rpm, maxRpm, layers, headroom = 1.6) {
  if (!layers.length) return rpm;
  let low = Infinity,
    high = 0;
  for (const layer of layers) {
    low = Math.min(low, layer.rpm);
    high = Math.max(high, layer.rpm);
  }
  const top = high * headroom;
  if (top >= maxRpm) return rpm;
  const value = Number.isFinite(rpm) ? rpm : GAME_IDLE_RPM;
  const t = Math.min(1, Math.max(0, (value - GAME_IDLE_RPM) / (maxRpm - GAME_IDLE_RPM)));
  return low + t * (top - low);
}
