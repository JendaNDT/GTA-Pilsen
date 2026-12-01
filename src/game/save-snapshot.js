import { formatDay } from './clock.js';

export function safeSavePosition(world, focus) {
  const tube = world.tunnelAt(focus.x, focus.z, focus.y);
  return tube?.inside
    ? tube.tunnel.portals
        .map((p) => p.outside)
        .reduce((a, b) => (Math.hypot(a.x - focus.x, a.z - focus.z) < Math.hypot(b.x - focus.x, b.z - focus.z) ? a : b))
    : focus;
}

export function buildSave({
  money,
  day,
  hour,
  clockVisible,
  followsPrague,
  freeLook,
  soundEnabled,
  recordedSounds,
  spatialSound,
  soundVolumes,
  orthophotoEnabled,
  flareEnabled,
  motionEnabled,
  foliageFxEnabled,
  sunBeamsEnabled,
  atmosphereFxEnabled,
  fullscreenEnabled,
  weatherMode,
  particlesEnabled,
  fallsEnabled,
  graphics,
  steering,
  heliAssist,
  mode,
  focus: f,
  owned,
  wanted,
  pursuitOffence,
  stats,
  safe,
  cabin,
  landmarks,
  garage,
  job,
  shift,
  activity,
  bikeShare,
  changes,
}) {
  return {
    v: 2,
    money,
    date: formatDay(day),
    hour,
    clockVisible,
    clockMode: followsPrague ? 'prague' : 'manual',
    freeLook,
    soundEnabled,
    recordedSounds,
    spatialSound,
    soundVolumes,
    orthophotoEnabled,
    flareEnabled,
    motionEnabled,
    foliageFxEnabled,
    sunBeamsEnabled,
    atmosphereFxEnabled,
    fullscreenEnabled,
    weatherMode,
    particlesEnabled,
    fallsEnabled,
    graphics,
    steering,
    heliAssist,
    car:
      mode === 'car'
        ? {
            model: f.typeId,
            color: f.color,
            x: f.x,
            z: f.z,
            y: f.y,
            yaw: f.yaw,
            health: f.health,
            dirt: f.dirt,
            owned,
          }
        : null,
    pursuit: wanted && pursuitOffence ? { stars: wanted, ...pursuitOffence } : null,
    stats,
    x: cabin ? safe.x : Math.round(safe.x),
    z: cabin ? safe.z : Math.round(safe.z),
    found: landmarks.filter((l) => l.found).map((l) => l.name),
    garage,
    job,
    shift,
    activity,
    bikeShare,
    ...changes,
  };
}
