import { SERIES_LENGTH } from './target-practice.js';
import { readCameraViews } from './camera-view.js';
import { readCameraLook } from './camera-look.js';
import { readMapLayers } from './map-layers.js';
import { readExplored } from './map-exploration.js';
import { readMapStyle } from './map-aerial.js';
import { validGolfRecord } from './minigolf-rules.js';
import { validBowlingRecord } from './bowling-rules.js';

// Klíč zůstává z původního názvu hry (Plzeň naplno), aby uložené hry fungovaly dál.
export const SAVE_KEY = 'plzen-naplno-v1';

function activity(value) {
  if (!value || typeof value !== 'object') return null;
  // Souhrny přerušených zakázek a směn obsahují jen text a číselné výsledky.
  const last =
    value.last &&
    Object.fromEntries(Object.entries(value.last).filter(([, v]) => typeof v === 'string' || Number.isFinite(v)));
  return { active: typeof value.active === 'string' ? value.active : null, last };
}

export function parseSave(raw) {
  let s;
  try {
    s = JSON.parse(raw);
  } catch {
    return null;
  }
  if (s?.v !== 1 && s?.v !== 2) return null;
  const counters = s.stats && typeof s.stats === 'object' && !Array.isArray(s.stats) ? s.stats : {};
  const stats = Object.fromEntries(
    Object.entries(counters).filter(([, value]) => Number.isSafeInteger(value) && value >= 0),
  );
  if (!validGolfRecord(stats.minigolfBest)) delete stats.minigolfBest;
  if (!validBowlingRecord(stats.bowlingBest)) delete stats.bowlingBest;
  if (stats.targetSeriesBest > SERIES_LENGTH) delete stats.targetSeriesBest;
  const pursuit = s.pursuit;
  return {
    ...s,
    ...(Object.hasOwn(s, 'cameraViews') && { cameraViews: readCameraViews(s.cameraViews) }),
    cameraOcclusionEnabled: s.cameraOcclusionEnabled !== false,
    ...(Object.hasOwn(s, 'cameraLook') && { cameraLook: readCameraLook(s.cameraLook) }),
    ...(Object.hasOwn(s, 'mapLayers') && { mapLayers: readMapLayers(s.mapLayers) }),
    ...(Object.hasOwn(s, 'mapStyle') && { mapStyle: readMapStyle(s.mapStyle) }),
    ...(Object.hasOwn(s, 'explored') && { explored: readExplored(s.explored) }),
    pursuit:
      Number.isInteger(pursuit?.stars) &&
      pursuit.stars >= 1 &&
      pursuit.stars <= 5 &&
      typeof pursuit.reason === 'string' &&
      pursuit.reason.length > 0 &&
      pursuit.reason.length <= 100
        ? { stars: pursuit.stars, reason: pursuit.reason, serious: pursuit.serious === true }
        : null,
    money: Number.isSafeInteger(s.money) && s.money >= 0 ? s.money : 500,
    stats,
    found: Array.isArray(s.found) ? s.found.filter((name) => typeof name === 'string') : [],
    car: typeof s.car?.model === 'string' ? s.car : null,
    job: activity(s.job),
    shift: activity(s.shift),
    activity: typeof s.activity === 'string' ? s.activity : null,
  };
}

export function readSave() {
  try {
    return parseSave(localStorage.getItem(SAVE_KEY));
  } catch {
    return null;
  }
}
