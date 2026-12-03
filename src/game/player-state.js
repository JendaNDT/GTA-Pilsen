// Stejné otázky lze položit hernímu objektu i prostému popisu stavu v testu.
// Uživatel může mít například během směny otevřenou mapu.
function indoors(game) {
  return Boolean(game.activities?.playingBowling || game.activities?.playingTargets);
}

function sport(activities) {
  if (activities?.playingTargets) return 'targets';
  if (activities?.playingBowling) return activities.bowling?.pool?.table ? 'pool' : 'bowling';
  if (activities?.playingGolf) return 'golf';
  if (activities?.active) return 'trial';
  return null;
}

export function currentActivity(view) {
  const game = view.game ?? view;
  if (view.photo?.active) return 'photo';
  if (game.mapOpen) return 'map';
  if (game.graphicsBusy) return 'graphics';
  if (game.paused) return 'menu';
  const activity = sport(game.activities);
  if (activity) return activity;
  if (game.shifts?.active) return 'shift';
  if (game.cabin) return 'cabin';
  return game.mode;
}

// Akce vyhodnocují i souběžné stavy. Například otevření fotorežimu z pauzy je běžná cesta.
const rules = {
  openMap: (game) => !game.paused && !indoors(game),
  openPhoto: (game, view) => !view.guard?.fatal && !game.graphicsBusy && !game.mapOpen && !indoors(game),
  openMenu: (_game, view) => !view.guard?.fatal,
  cameraGesture: (game) => !game.paused && !game.mapOpen && !indoors(game) && !game.activities?.golf?.ball,
  cameraToggle: (game) =>
    !game.paused && !game.mapOpen && !indoors(game) && !game.cabin && !game.activities?.golf?.ball,
  mouseLock: (game, view) =>
    Boolean(
      view.input?.enabled &&
      game.freeLook &&
      (game.mode === 'foot' || game.cabin) &&
      game.camInfo?.heading === undefined &&
      !game.activities?.golf?.ball &&
      !indoors(game) &&
      !game.mapOpen &&
      !game.paused,
    ),
  timeJump: (game) => !game.paused && !game.mapOpen && !indoors(game) && !game.shifts?.active,
  takeJob: (game, view) => !game.activities?.active && !game.shifts?.active && !(view.job ?? game.jobs?.job),
  enterVehicle: (game) =>
    game.mode === 'foot' &&
    !game.falls?.active?.has(game.player) &&
    !(game.player?.stun > 0) &&
    !game.shifts?.active &&
    !game.activities?.golf?.ball &&
    !game.activities?.active &&
    !game.activities?.playingGolf &&
    !indoors(game),
  adaptGraphics: (game) => !game.graphicsBusy && !game.mapOpen && !indoors(game),
  render3d: (game) => !game.activities?.playingTargets && !game.activities?.playingBowling,
  renderBowling: (game) => !game.activities?.playingTargets && Boolean(game.activities?.playingBowling),
  runFrame: (game) => !game.paused,
  updateCity: (game) => !indoors(game),
  chooseActivity: (game) => game.mode === 'foot' && !indoors(game),
  startActivity: (game) => !game.jobs?.job && !game.shifts?.active,
  footAction: (game) =>
    !game.falls?.active?.has(game.player) &&
    !(game.player?.stun > 0) &&
    !game.shifts?.active &&
    !game.activities?.golf?.ball,
  enterCabin: (game) => !game.jobs?.job && !game.shifts?.active && !game.activities?.active && game.mode !== 'bike',
  garageOnFoot: (game) => game.mode === 'foot',
  walk: (game) => game.mode === 'foot' && !game.activities?.golf?.ball && !game.falls?.active?.has(game.player),
};

export function allowed(view, action) {
  return rules[action](view.game ?? view, view);
}

export function blockingMessage(activities) {
  const activity = sport(activities);
  if (activity === 'targets') return 'Nejdřív ukonči trénink v Lobzích.';
  if (activity === 'pool' || activity === 'bowling') return 'Nejdřív odejdi z bowlingu.';
  return activity === 'golf' ? 'Nejdřív odejdi z minigolfu.' : 'Nejdřív ukonči zkušební trasu.';
}
