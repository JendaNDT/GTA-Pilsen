// Start hry: načtení dat, menu a hlavní smyčka.
import { CABIN_SERVICES } from './game/tram-cabin.js';
import { aboutHtml, helpHtml } from './game/about-text.js';
import packageInfo from '../package.json' with { type: 'json' };
import { PhotoMode } from './game/photo-mode.js';
import { loadJolt } from './physics/jolt.js';
import { PhysicsWorld } from './physics/world.js';
import { warmup } from './game/warmup.js';
import { loadAll } from './data.js';
import { createSession } from './game/session.js';
import { Game } from './game/game.js';
import { initClockSettings, initSettings } from './game/settings-ui.js';
import { initInput, input } from './game/input.js';
import { initMenu } from './game/menu.js';
import { AreaMap } from './game/area-map.js';
import { initWorkUI } from './game/work-ui.js';
import { resultText } from './game/missions.js';
import { createGameLoop } from './game/game-loop.js';
import { createCrashGuard } from './game/crash-guard.js';
import { getRandomSeed, initializeRandom } from './game/random.js';
import { createFrameProfiler } from './game/frame-profiler.js';
import { installDebugApi } from './game/debug-api.js';
import { initPerfPanel } from './game/perf-panel.js';
import { IS_TOUCH, DEBUG, PARAMS, refreshSavedGraphics } from './config.js';
import { setupRenderer } from './game/renderer-setup.js';
import { enterFullscreen, fullscreenOnPlay } from './game/fullscreen.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const loadText = $('loadtext');
const bar = document.querySelector('#bar i');
initializeRandom(PARAMS.get('seed'));

const guard = createCrashGuard();
let startupFailed = false;
const session = createSession($, loadText, () => startupFailed);

function fail(error) {
  if (startupFailed) return;
  startupFailed = true;
  session.release();
  const entry = guard.record(error);
  console.error(entry.stack || entry.message);
  loadText.textContent = `Hru se nepodařilo spustit: ${entry.message}`;
  $('btn-transfer').hidden = true;
  $('menu-buttons').classList.add('hidden');
  $('loading').classList.remove('hidden');
}

function reportGlobalError(error) {
  if (!window.__ready) {
    fail(error);
    return;
  }
  const entry = guard.record(error);
  console.error(entry.stack || entry.message);
}

addEventListener('error', (event) => reportGlobalError(event.error ?? event.message));
addEventListener('unhandledrejection', (event) => reportGlobalError(event.reason));

const crashDialog = $('crash');
crashDialog.addEventListener('cancel', (event) => event.preventDefault());
$('crash-reload').addEventListener('click', () => location.reload());
if (DEBUG) {
  $('crash-copy').addEventListener('click', async () => {
    const status = $('crash-copy-status');
    try {
      await navigator.clipboard.writeText($('crash-errors').textContent);
      status.textContent = 'Zkopírováno.';
    } catch {
      status.textContent = 'Kopírování se nezdařilo. Text můžeš označit a zkopírovat ručně.';
    }
  });
}

function showCrash(errors) {
  if (DEBUG) {
    $('crash-errors').textContent = [
      `Semínko ${getRandomSeed()}`,
      ...errors.map((error) => error.stack || error.message),
    ].join('\n\n');
    $('crash-details').hidden = false;
  }
  crashDialog.showModal();
}

function welcomePlayer(game) {
  if (!game.hasSave && !game.jobs.job && !game.shifts.active && !game.cabin) {
    game.hud.toast('Vítej v Plzni! Stojíš na náměstí Republiky.', 'big', 5000);
    setTimeout(
      () =>
        game.hud.toast(
          IS_TOUCH
            ? 'Tlačítkem F nastoupíš do auta, ✉ ti dá zakázku.'
            : 'Klávesou F nastoupíš do auta, J ti dá zakázku, M otevře mapu.',
          '',
          7000,
        ),
      1500,
    );
  } else if (game.activities.interrupted) {
    game.hud.toast(
      game.activities.interruptedGolf
        ? 'Minigolf byl při načtení přerušen.'
        : game.activities.interrupted.bowling
          ? 'Bowling byl při načtení přerušen.'
          : game.activities.interrupted.targets
            ? 'Po načtení jsi zpět u terčů v Lobzích.'
            : 'Zkušební trasa byla při načtení přerušena.',
      '',
      5800,
    );
  } else if (game.bikes.interrupted) {
    game.hud.toast('Půjčené elektrokolo se vrátilo na výchozí stanoviště.', '', 5800);
  } else if (game.shifts.last?.state === 'interrupted' && game.shifts.last.note === 'Načtení uložené hry') {
    game.hud.toast('Rozpracovaná směna byla při načtení přerušena.', 'bad', 5800);
  } else if (game.jobs.last?.state === 'interrupted' && game.jobs.last.note === 'Načtení uložené hry') {
    game.hud.toast(resultText(game.jobs.last), 'bad', 5800);
  }
}

function bindRides(game, play) {
  function boardFromMenu(trip) {
    const error = game.startCabinRide(trip);
    if (error) {
      $('ride-feedback').textContent = error;
      return;
    }
    play();
    game._updateCamera(0);
    game.hud.toast(
      IS_TOUCH ? 'Páčkou projdi uličkou. U sedadla klepni na akci.' : 'Klávesou W projdi uličkou, u sedadla stiskni F.',
    );
  }
  for (const service of CABIN_SERVICES) {
    const button = document.createElement('button');
    button.type = 'button';
    const line = document.createElement('strong');
    line.className = 'ride-line';
    line.textContent = service.ref;
    const model = document.createElement('b');
    model.textContent = service.model;
    const direction = document.createElement('span');
    direction.textContent = 'Směr ' + service.destination;
    button.append(line, model, direction);
    button.addEventListener('click', () => boardFromMenu(service.trip));
    $('ride-options').append(button);
  }
}

function bindPauseMap(game, state, menu, navigation, play, hasPlayed) {
  let mapFromPause = false;
  $('btn-map').onclick = () => {
    mapFromPause = true;
    menu.classList.add('hidden');
    game.toggleMap(true);
    $('bigmap-canvas').focus({ preventScroll: true });
  };
  document.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || guard.fatal) return;
    if (event.code !== 'Escape' && !(mapFromPause && event.code === 'KeyM')) return;
    if (menu.classList.contains('hidden') && !mapFromPause) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat) return;
    input.pressed.clear();
    if (mapFromPause) game.toggleMap(false);
    else if (!navigation.back() && hasPlayed()) play();
  });
  game.areaMap = new AreaMap(game, () => {
    if (!mapFromPause) return;
    mapFromPause = false;
    menu.classList.remove('hidden');
    navigation.show(true);
    $('btn-map').focus({ preventScroll: true });
  });
  $('minimap').addEventListener('click', () => {
    if (state.running) game.toggleMap(true);
  });
}

function resetProgress(game) {
  if (
    !confirm('Opravdu začít od začátku? Smaže se celý uložený postup včetně peněz, auta, zakázek a objevených památek.')
  )
    return;
  if (game.clearSave()) location.reload();
  else alert('Postup se nepodařilo smazat. Zkus to znovu.');
}

function bindPlayControls(game, state, rendering, syncMouseLock, initialCamera) {
  const { perf } = state;
  let firstPlay = true;
  const perfPanel = DEBUG ? initPerfPanel(perf, rendering, game, () => state.running && !game.mapOpen) : null;
  const menu = $('menu');
  const showClock = initClockSettings($, game, () => {
    updateWork();
    navigation.refresh();
  });
  const openMenu = () => {
    if (guard.fatal) return;
    if (game.mapOpen) game.toggleMap(false);
    if (game.activities.playingTargets) game.activities.targets.hide();
    state.running = false;
    input.enabled = false;
    game.paused = true;
    syncMouseLock();
    perfPanel?.close();
    menu.classList.remove('hidden');
    game.hud.show(false);
    $('btn-photo').disabled = game.activities.playingBowling || game.activities.playingTargets;
    game.audio.suspend();
    game.save();
    input.pressed.clear();
    navigation.show(true);
  };
  const play = () => {
    if (guard.fatal) return;
    // Prohlížeč dovolí celou obrazovku jen hned po kliknutí, proto dřív než cokoli dalšího.
    if (fullscreenOnPlay(game.fullscreenEnabled)) void enterFullscreen();
    menu.classList.add('hidden');
    game.hud.show(true);
    state.running = true;
    input.enabled = true;
    game.paused = false;
    state.last = performance.now();
    perf?.reset();
    game.audio.start();
    game.audio.resume();
    if (game.activities.playingTargets) game.activities.targets.show();
    if (firstPlay) {
      state.playStartedAt = state.last;
      if (initialCamera && !game.cabin) {
        game.camera.position.copy(initialCamera.position);
        game.camera.quaternion.copy(initialCamera.rotation);
        game.postfx?.resetHistory();
      }
      firstPlay = false;
      welcomePlayer(game);
    }
  };
  let photoFromPlay = false;
  const photo = new PhotoMode(game, canvas, () => {
    photo.close();
    if (photoFromPlay) play();
    else {
      menu.classList.remove('hidden');
      game.render();
      navigation.show(!firstPlay);
      $('btn-photo').focus();
    }
  });
  const openPhoto = () => {
    if (
      guard.fatal ||
      game.graphicsBusy ||
      game.mapOpen ||
      game.activities.playingBowling ||
      game.activities.playingTargets
    )
      return;
    photoFromPlay = state.running;
    state.running = false;
    input.enabled = false;
    game.paused = true;
    syncMouseLock();
    input.pressed.clear();
    game.audio.suspend();
    game.hud.show(false);
    menu.classList.add('hidden');
    photo.open();
    state.last = performance.now();
  };
  $('btn-photo').addEventListener('click', openPhoto);
  $('btn-play').addEventListener('click', play);
  bindRides(game, play);
  const updateWork = initWorkUI(game, play, () => navigation.refresh());
  updateWork();
  const navigation = initMenu(game, updateWork, showClock);
  navigation.show(false);
  bindPauseMap(game, state, menu, navigation, play, () => !firstPlay);
  initSettings($, game, canvas, perf, () => state.running);
  showClock();
  $('btn-reset').addEventListener('click', () => resetProgress(game));
  $('btn-menu').addEventListener('click', openMenu);
  addEventListener('resize', () => {
    if (guard.fatal) return;
    game.resize();
    if (!state.running && !game.graphicsBusy) game.render();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state.running) openMenu();
  });
  state.photo = photo;
  session.bind(game, { hasPlayed: () => !firstPlay, isRunning: () => state.running, photo, guard });

  return { play, openMenu, openPhoto };
}

async function boot() {
  if (!(await session.acquire())) return;
  refreshSavedGraphics();
  const graphics = await setupRenderer(canvas, () => startupFailed);
  if (!graphics || startupFailed) return;
  const { renderer, rendering } = graphics;
  const [data, jolt] = await Promise.all([
    loadAll((p) => {
      bar.style.width = `${Math.round(p * 75)}%`;
    }),
    loadJolt(),
  ]);
  if (startupFailed) return;
  const physics = new PhysicsWorld(jolt);
  bar.style.width = '80%';
  loadText.textContent = 'Stavím město…';
  await new Promise((r) => setTimeout(r, 30));
  if (startupFailed) return;
  const game = new Game(renderer, data, physics);
  session.attach(game);
  const perf = DEBUG || PARAMS.get('adapt') !== '0' ? createFrameProfiler(game, { sampleEvery: DEBUG ? 1 : 16 }) : null;
  const syncMouseLock = initInput(
    canvas,
    () =>
      input.enabled &&
      game.freeLook &&
      (game.mode === 'foot' || game.cabin) &&
      !game.activities.golf.ball &&
      !game.activities.playingBowling &&
      !game.activities.playingTargets &&
      !game.mapOpen &&
      !game.paused,
  );
  if (PARAMS.has('hour') || PARAMS.has('date')) {
    game.setClock(PARAMS.get('date'), PARAMS.has('hour') ? +PARAMS.get('hour') : game.hour);
  }

  const initialCamera = await warmup(game, renderer, canvas, loadText, bar, () => startupFailed);
  if (startupFailed) return;
  canvas.style.visibility = '';
  $('loading').classList.add('hidden');
  $('menu-buttons').classList.remove('hidden');
  $('panel-help').innerHTML = helpHtml({ touch: IS_TOUCH, debug: DEBUG });
  $('panel-about').innerHTML = aboutHtml(data.meta, rendering, packageInfo.version);
  if (IS_TOUCH) $('touch').classList.remove('hidden');

  const state = { running: false, last: 0, playStartedAt: 0, perf, photo: null };
  const { play, openMenu, openPhoto } = bindPlayControls(game, state, rendering, syncMouseLock, initialCamera);
  const loop = createGameLoop(state, { game, guard, openMenu, openPhoto, syncMouseLock, showCrash });
  await renderer.setAnimationLoop(loop);
  if (startupFailed) {
    game.saveEnabled = false;
    await renderer.setAnimationLoop(null);
    return;
  }

  if (DEBUG)
    installDebugApi({
      game,
      perf,
      play,
      setRunning: (value) => {
        state.running = value;
      },
    });
  window.__ready = true;
  if (PARAMS.has('autoplay')) play();
}

boot().catch(fail);
