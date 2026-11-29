// Start hry: načtení dat, menu a hlavní smyčka.
import { CABIN_SERVICES } from './game/tram-cabin.js';
import { aboutHtml, helpHtml } from './game/about-text.js';
import packageInfo from '../package.json' with { type: 'json' };
import { PhotoMode } from './game/photo-mode.js';
import { loadJolt } from './physics/jolt.js';
import { PhysicsWorld } from './physics/world.js';
import * as THREE from 'three/webgpu';
import { loadAll } from './data.js';
import { acquireSaveLock } from './game/save-session.js';
import { Game } from './game/game.js';
import { formatTime, HOUR_SECONDS } from './game/clock.js';
import { initInput, input } from './game/input.js';
import { initMenu } from './game/menu.js';
import { AreaMap } from './game/area-map.js';
import { initWorkUI } from './game/work-ui.js';
import { resultText } from './game/missions.js';
import { createCrashGuard } from './game/crash-guard.js';
import { getRandomSeed, initializeRandom, randomDebug } from './game/random.js';
import { createFrameProfiler } from './game/frame-profiler.js';
import { createTrafficWaits } from './game/traffic-waits.js';
import { initPerfPanel } from './game/perf-panel.js';
import { QUALITY, IS_TOUCH, IS_MOBILE, DEBUG, PARAMS, refreshSavedGraphics } from './config.js';
import { profilePixelRatio } from './world/image-quality.js';
import {
  enterFullscreen,
  fullscreenOnPlay,
  fullscreenSupported,
  isFullscreen,
  toggleFullscreen,
} from './game/fullscreen.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const loadText = $('loadtext');
const bar = document.querySelector('#bar i');
initializeRandom(PARAMS.get('seed'));

const guard = createCrashGuard();
let releaseSaveLock, leaveGame;
let departed = false,
  startupFailed = false;

function fail(error) {
  if (startupFailed) return;
  startupFailed = true;
  releaseSaveLock?.();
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

addEventListener('pagehide', () => {
  departed = true;
  leaveGame?.();
  releaseSaveLock?.();
});
addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});

async function boot() {
  const transfer = $('btn-transfer');
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('plzen-predani-hry') : null;
  transfer.onclick = () => channel?.postMessage('prevzit');
  let canSave = true,
    onLockLost;
  try {
    releaseSaveLock = await acquireSaveLock(
      () => {
        if (startupFailed) return;
        loadText.textContent = 'Hra je otevřená v jiné kartě. Po jejím zavření zde načtu aktuální postup.';
        transfer.hidden = !channel;
      },
      () => {
        canSave = false;
        onLockLost?.();
      },
    );
  } catch {
    canSave = false;
  }
  if (departed || startupFailed) {
    releaseSaveLock?.();
    return;
  }
  transfer.hidden = true;
  loadText.textContent = 'Načítám město…';
  refreshSavedGraphics();
  const renderer = new THREE.WebGPURenderer({
    canvas,
    antialias: !IS_MOBILE,
    powerPreference: 'high-performance',
    forceWebGL: PARAMS.get('renderer') === 'webgl',
    trackTimestamp: DEBUG || PARAMS.get('adapt') !== '0',
  });
  try {
    await renderer.init();
  } catch (e) {
    throw new Error('Vykreslování hry vyžaduje prohlížeč s podporou WebGPU nebo WebGL 2.', { cause: e });
  }
  if (startupFailed) return;
  const rendering = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
  renderer.info.autoReset = false;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, profilePixelRatio(QUALITY.pixelRatio, IS_MOBILE)));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = QUALITY.shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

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
  game.saveEnabled = canSave;
  onLockLost = () => {
    game.saveEnabled = false;
    $('save-status').textContent = 'Spojení s uloženým postupem se přerušilo. Obnov stránku pro nové načtení.';
  };
  if (!canSave) $('save-status').textContent = 'Prohlížeč nyní neumožňuje ukládání postupu.';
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

  loadText.textContent = 'Připravuji okolí do 1 km…';
  await game.chunks.prepareStart(game.focus, QUALITY.view, (fraction) => {
    bar.style.width = `${80 + Math.round(fraction * 15)}%`;
  });
  if (startupFailed) return;
  game._updateCamera(0.016);
  const initialCamera = !game.hasSave && {
    position: game.camera.position.clone(),
    rotation: game.camera.quaternion.clone(),
  };
  game.env.update(game.camera);
  loadText.textContent = 'Připravuji vykreslování…';
  await game.env.prepareSkyLight();
  if (game.postfx) await game.postfx.prepare();
  else await renderer.compileAsync(game.scene, game.camera);
  if (startupFailed) return;
  canvas.style.visibility = 'hidden';
  const facing = game.camera.quaternion.clone();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < 8; i++) {
    game.camera.quaternion.copy(facing);
    game.camera.rotateOnWorldAxis(up, (i * Math.PI) / 4);
    game.env.update(game.camera);
    game.render();
    await new Promise((resolve) => setTimeout(resolve, 0));
    if (startupFailed) return;
  }
  await renderer.backend.device?.queue.onSubmittedWorkDone();
  if (startupFailed) return;
  game.camera.quaternion.copy(facing);
  if (initialCamera) {
    game.camera.position.set(-32, 7, 108);
    game.camera.lookAt(1, 25, 4);
  }
  game.postfx?.resetHistory();
  game.env.update(game.camera);
  bar.style.width = '100%';
  game.render();

  canvas.style.visibility = '';
  $('loading').classList.add('hidden');
  $('menu-buttons').classList.remove('hidden');
  $('panel-help').innerHTML = helpHtml({ touch: IS_TOUCH, debug: DEBUG });
  $('panel-about').innerHTML = aboutHtml(data.meta, rendering, packageInfo.version);
  if (IS_TOUCH) $('touch').classList.remove('hidden');

  let running = false,
    last = 0,
    firstPlay = true;
  let testCrash = DEBUG ? PARAMS.get('chyba') : null;
  let playStartedAt = 0;
  const perfPanel = DEBUG ? initPerfPanel(perf, rendering, game, () => running && !game.mapOpen) : null;
  const menu = $('menu');
  const timeInput = $('game-time'),
    clockStatus = $('clock-status');
  const showClock = () => {
    timeInput.value = formatTime(game.clock.seconds);
    clockStatus.textContent = game.clock.followsPrague ? 'Aktuální čas v Plzni' : 'Ručně nastavený čas';
  };
  const applyTime = (change) => {
    if (game.shifts.active && !confirm('Změna času přeruší rozjetou směnu. Chceš pokračovat?')) return;
    change();
    showClock();
    if (!game.save()) clockStatus.textContent = game.saveError;
    updateWork();
    navigation.refresh();
    if (!game.graphicsBusy) game.render();
  };
  let mapFromPause = false;
  const openMenu = () => {
    if (guard.fatal) return;
    if (game.mapOpen) game.toggleMap(false);
    if (game.activities.playingTargets) game.activities.targets.hide();
    running = false;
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
    running = true;
    input.enabled = true;
    game.paused = false;
    last = performance.now();
    perf?.reset();
    game.audio.start();
    game.audio.resume();
    if (game.activities.playingTargets) game.activities.targets.show();
    if (firstPlay) {
      playStartedAt = last;
      if (initialCamera && !game.cabin) {
        game.camera.position.copy(initialCamera.position);
        game.camera.quaternion.copy(initialCamera.rotation);
        game.postfx?.resetHistory();
      }
      firstPlay = false;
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
    photoFromPlay = running;
    running = false;
    input.enabled = false;
    game.paused = true;
    syncMouseLock();
    input.pressed.clear();
    game.audio.suspend();
    game.hud.show(false);
    menu.classList.add('hidden');
    photo.open();
    last = performance.now();
  };
  $('btn-photo').addEventListener('click', openPhoto);
  for (const [id, setting] of [
    ['sun-flare', 'flareEnabled'],
    ['motion-blur', 'motionEnabled'],
  ]) {
    const control = $(id);
    control.checked = game[setting];
    control.addEventListener('change', () => {
      game[setting] = control.checked;
      game.applyOptics();
      game.save();
      if (!running && !game.graphicsBusy) game.render();
    });
  }
  $('btn-play').addEventListener('click', play);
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
  // Celá obrazovka: po kliknutí na Hrát (volba v nastavení) a tlačítkem ⛶ ve hře.
  const fullscreenButton = $('btn-fullscreen'),
    fullscreenChoice = $('fullscreen-play');
  const supported = fullscreenSupported();
  fullscreenButton.classList.toggle('hidden', !supported);
  $('fullscreen-setting').classList.toggle('hidden', !supported);
  fullscreenChoice.checked = game.fullscreenEnabled;
  fullscreenChoice.addEventListener('change', () => {
    game.fullscreenEnabled = fullscreenChoice.checked;
    game.save();
  });
  const showFullscreen = () => {
    const on = isFullscreen();
    fullscreenButton.setAttribute('aria-pressed', on);
    fullscreenButton.title = on ? 'Zpět do okna' : 'Celá obrazovka';
  };
  for (const name of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(name, showFullscreen);
  fullscreenButton.addEventListener('click', () => {
    void toggleFullscreen();
  });
  const updateWork = initWorkUI(game, play, () => navigation.refresh());
  updateWork();
  const navigation = initMenu(game, updateWork, showClock);
  navigation.show(false);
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
    else if (!navigation.back() && !firstPlay) play();
  });
  $('weather-mode').value = game.weather.mode;
  $('weather-mode').addEventListener('change', (event) => game.setWeatherMode(event.target.value));
  $('show-clock').checked = game.clockVisible;
  $('show-clock').addEventListener('change', (event) => game.setClockVisible(event.target.checked));
  showClock();
  $('clock-settings').addEventListener('submit', (event) => {
    event.preventDefault();
    const hour = timeInput.valueAsNumber / (1000 * HOUR_SECONDS);
    if (Number.isFinite(hour)) applyTime(() => game.setClock(null, hour));
  });
  $('use-prague-time').addEventListener('click', () => applyTime(() => game.usePragueTime()));
  $('sound-enabled').checked = !game.audio.muted;
  $('sound-enabled').addEventListener('change', (event) => game.setSoundEnabled(event.target.checked));
  const heliAssist = $('heli-assist');
  heliAssist.checked = game.heliAssist;
  heliAssist.addEventListener('change', () => {
    game.heliAssist = heliAssist.checked;
    game.save();
  });
  const freeLook = $('free-look');
  freeLook.checked = game.freeLook;
  freeLook.disabled = !canvas.requestPointerLock;
  freeLook.addEventListener('change', () => {
    game.freeLook = freeLook.checked;
    game.save();
  });
  const steering = $('steering');
  steering.value = game.steering;
  steering.addEventListener('change', () => {
    game.steering = steering.value;
    game.save();
  });
  const qualitySelect = $('graphics-quality'),
    qualityStatus = $('graphics-status');
  const showQuality = () => {
    qualitySelect.value = game.graphicsOverride ?? game.graphics.choice;
    qualityStatus.textContent =
      qualitySelect.value === 'auto'
        ? `Automatická předvolba · ${qualitySelect.querySelector(`option[value="${QUALITY.name}"]`).textContent}`
        : '';
  };
  game.onGraphicsChanged = () => {
    perf?.reset();
    showQuality();
  };
  showQuality();
  qualitySelect.addEventListener('change', async () => {
    qualitySelect.disabled = true;
    qualityStatus.textContent = 'Připravuji grafiku…';
    const applied = await game.setGraphicsChoice(qualitySelect.value);
    showQuality();
    if (!applied) qualityStatus.textContent = 'Předvolbu grafiky se nepodařilo použít.';
    qualitySelect.disabled = false;
  });
  $('particles-enabled').checked = game.particles.enabled;
  $('particles-enabled').addEventListener('change', (event) => {
    game.particles.enabled = event.target.checked;
    game.particles.mesh.visible = false;
    game.save();
  });
  $('falls-enabled').checked = game.falls.enabled;
  $('falls-enabled').addEventListener('change', (event) => {
    game.falls.enabled = event.target.checked;
    if (!game.falls.enabled) game.falls.limit(0);
    game.save();
  });
  $('orthophoto-enabled').disabled = !game.chunks.orthophoto;
  $('orthophoto-enabled').checked = Boolean(game.chunks.orthophoto) && game.orthophotoEnabled;
  $('orthophoto-enabled').addEventListener('change', (event) => game.setOrthophotoEnabled(event.target.checked));
  $('btn-reset').addEventListener('click', () => {
    if (
      !confirm(
        'Opravdu začít od začátku? Smaže se celý uložený postup včetně peněz, auta, zakázek a objevených památek.',
      )
    )
      return;
    if (game.clearSave()) location.reload();
    else alert('Postup se nepodařilo smazat. Zkus to znovu.');
  });
  $('btn-menu').addEventListener('click', openMenu);
  game.areaMap = new AreaMap(game, () => {
    if (!mapFromPause) return;
    mapFromPause = false;
    menu.classList.remove('hidden');
    navigation.show(true);
    $('btn-map').focus({ preventScroll: true });
  });
  $('minimap').addEventListener('click', () => {
    if (running) game.toggleMap(true);
  });
  addEventListener('resize', () => {
    if (guard.fatal) return;
    game.resize();
    if (!running && !game.graphicsBusy) game.render();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && running) openMenu();
  });
  leaveGame = () => {
    if (!firstPlay && !guard.fatal) game.save();
    game.saveEnabled = false;
    channel?.close();
  };
  if (channel)
    channel.onmessage = ({ data }) => {
      if (data !== 'prevzit' || !game.saveEnabled || running || photo.active || game.graphicsBusy) return;
      if (!firstPlay && !game.save()) return;
      // Čekající karta má požadavek ve frontě. Stará stránka už nesmí znovu zapsat.
      game.saveEnabled = false;
      location.reload();
    };

  const frame = (now) => {
    if (photo.active) {
      photo.update(Math.min(0.05, Math.max(0, (now - last) / 1000)));
      last = now;
      return;
    }
    if (!running) {
      // Při ručním krokování v ladicím režimu přečte stisk až následující krok.
      if (!input.enabled) input.pressed.clear();
      return;
    }
    if (input.pressed.delete('photo')) {
      openPhoto();
      if (photo.active) return;
    }
    const elapsed = Math.max(0, (now - last) / 1000);
    const dt = Math.min(0.05, elapsed);
    last = now;
    if (game.graphicsBusy) return;
    if (testCrash === 'jednorazova') {
      testCrash = null;
      throw new Error('Zkušební jednorázová chyba');
    }
    if (testCrash === 'trvala' && now - playStartedAt >= 3000) {
      throw new Error('Zkušební trvalá chyba');
    }
    if (input.pressed.has('menu')) {
      input.pressed.delete('menu');
      if (game.mapOpen) game.toggleMap(false);
      else {
        openMenu();
        return;
      }
    }
    if (perf) {
      perf.frame(dt, elapsed);
    } else {
      game.update(dt, elapsed);
      game.render();
    }
    syncMouseLock();
    if (perf) game.adapt(elapsed, perf.summary);
  };

  function stopAfterCrash() {
    game.saveEnabled = false;
    running = false;
    game.paused = true;
    input.enabled = false;
    input.pressed.clear();
    photo.active = false;
    void renderer.setAnimationLoop(null).catch(console.error);
    showCrash(guard.errors);
    syncMouseLock();
    game.audio.suspend();
  }

  const loop = (now) => {
    if (guard.fatal || guard.run(frame, now)) return;
    const error = guard.errors.at(-1);
    console.error(error.stack || error.message);
    if (guard.fatal) stopAfterCrash();
  };
  await renderer.setAnimationLoop(loop);
  if (startupFailed) {
    game.saveEnabled = false;
    await renderer.setAnimationLoop(null);
    return;
  }

  if (DEBUG) {
    Object.defineProperty(window, '__seed', { get: getRandomSeed });
    window.__random = randomDebug;
    window.__perf = { summary: perf.summary, reset: perf.reset, renderStats: perf.renderStats };
    if (PARAMS.get('kolony') === '1') {
      game.trafficWaits = createTrafficWaits(game);
      window.__kolony = (minimum) => game.trafficWaits.queues(minimum);
    }
    window.__play = play;
    window.__step = (dt, n = 1) => {
      for (let i = 0; i < n; i++) game.update(dt);
      game.render();
    };
    window.__freeze = (b) => {
      running = !b;
    };
    window.__setClock = (date, hour) => game.setClock(date, hour);
    window.__setInput = (steer, thr) => {
      input.debugSteer = steer;
      input.debugThr = thr;
    };
    window.__view = (x, y, z, tx, ty, tz) => {
      game.camera.position.set(x, y, z);
      game.camera.lookAt(tx, ty, tz);
      game.postfx?.resetHistory();
      game.env.update(game.camera);
      game.render();
    };
  }
  window.__ready = true;
  if (PARAMS.has('autoplay')) play();
}

boot().catch(fail);
