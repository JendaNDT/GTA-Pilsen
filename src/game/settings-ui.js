import { PARAMS, QUALITY } from '../config.js';
import { adaptiveResolutionEnabled } from './graphics-quality.js';
import { formatTime, HOUR_SECONDS } from './clock.js';
import { fullscreenSupported, isFullscreen, toggleFullscreen } from './fullscreen.js';
import { GROUPS } from './sound-mix.js';
import { CAMERA_SENSITIVITY } from './camera-look.js';

// U jednoduchých přepínačů zapíšeme vlastnost a uložíme hru. Vlastní obsluha ukládá sama.
const checkboxes = [
  { id: 'fullscreen-play', property: 'fullscreenEnabled' },
  { id: 'sun-flare', property: 'flareEnabled', after: (game) => game.applyOptics(), render: true },
  { id: 'motion-blur', property: 'motionEnabled', after: (game) => game.applyOptics(), render: true },
  { id: 'foliage-fx', property: 'foliageFxEnabled', after: (game) => game.applyOptics(), render: true },
  { id: 'sun-beams', property: 'sunBeamsEnabled', after: (game) => game.applyOptics(), render: true },
  { id: 'atmosphere-fx', property: 'atmosphereFxEnabled', after: (game) => game.applyOptics(), render: true },
  { id: 'heli-assist', property: 'heliAssist' },
  { id: 'free-look', property: 'freeLook' },
  {
    id: 'camera-occlusion',
    property: 'cameraOcclusionEnabled',
    after(game) {
      if (game.cameraOcclusionEnabled) return;
      game.chunks.cameraFades.clear();
      if (game.camInfo.heading !== undefined && !game.graphicsBusy) {
        game._updateCamera(0);
        game.env.update(game.camera);
      }
    },
    render: true,
  },
  { id: 'show-clock', property: 'clockVisible', change: (game, value) => game.setClockVisible(value) },
  { id: 'sound-enabled', read: (game) => !game.audio.muted, change: (game, value) => game.setSoundEnabled(value) },
  {
    id: 'spatial-sound',
    read: (game) => game.audio.spatial,
    change(game, value) {
      game.audio.setSpatial(value);
      game.save();
    },
  },
  {
    id: 'orthophoto-enabled',
    read: (game) => Boolean(game.chunks.orthophoto) && game.orthophotoEnabled,
    change: (game, value) => game.setOrthophotoEnabled(value),
  },
  {
    id: 'particles-enabled',
    read: (game) => game.particles.enabled,
    change(game, value) {
      game.particles.enabled = value;
      game.particles.mesh.visible = false;
      game.save();
    },
  },
  {
    id: 'falls-enabled',
    read: (game) => game.falls.enabled,
    change(game, value) {
      game.falls.enabled = value;
      if (!value) game.falls.limit(0);
      game.save();
    },
  },
];

export function bindCheckboxes($, game, isRunning) {
  for (const { id, property, read, change, after, render } of checkboxes) {
    const control = $(id);
    control.checked = read ? read(game) : game[property];
    control.addEventListener('change', () => {
      if (change) change(game, control.checked);
      else {
        game[property] = control.checked;
        after?.(game);
        game.save();
      }
      if (render && !isRunning() && !game.graphicsBusy) game.render();
    });
  }
}

export function initClockSettings($, game, refresh) {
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
    refresh();
    if (!game.graphicsBusy) game.render();
  };
  $('clock-settings').addEventListener('submit', (event) => {
    event.preventDefault();
    const hour = timeInput.valueAsNumber / (1000 * HOUR_SECONDS);
    if (Number.isFinite(hour)) applyTime(() => game.setClock(null, hour));
  });
  $('use-prague-time').addEventListener('click', () => applyTime(() => game.usePragueTime()));
  return showClock;
}

function bindGraphics($, game, canvas, perf) {
  const qualitySelect = $('graphics-quality');
  const qualityStatus = $('graphics-status');
  const adaptive = $('adaptive-resolution');
  const resolution = $('render-resolution');
  const allowAdaptation = PARAMS.get('adapt') !== '0';
  const showResolution = () => {
    resolution.value = `${canvas.width} × ${canvas.height} px`;
  };
  game.onResolutionChanged = showResolution;
  showResolution();
  const showQuality = () => {
    qualitySelect.value = game.graphicsOverride ?? game.graphics.choice;
    adaptive.disabled =
      !allowAdaptation || qualitySelect.disabled || qualitySelect.value === 'auto' || game.graphicsBusy;
    adaptive.checked = allowAdaptation && adaptiveResolutionEnabled(game.graphics, game.graphicsOverride);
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
  adaptive.addEventListener('change', () => {
    game.setAdaptiveResolution(adaptive.checked);
    showQuality();
  });
  qualitySelect.addEventListener('change', async () => {
    qualitySelect.disabled = true;
    adaptive.disabled = true;
    qualityStatus.textContent = 'Připravuji grafiku…';
    const applied = await game.setGraphicsChoice(qualitySelect.value);
    qualitySelect.disabled = false;
    showQuality();
    if (!applied) qualityStatus.textContent = 'Předvolbu grafiky se nepodařilo použít.';
  });
}

function bindFullscreen($) {
  // Celá obrazovka: po kliknutí na Hrát (volba v nastavení) a tlačítkem ⛶ ve hře.
  const fullscreenButton = $('btn-fullscreen');
  const supported = fullscreenSupported();
  fullscreenButton.classList.toggle('hidden', !supported);
  $('fullscreen-setting').classList.toggle('hidden', !supported);
  const showFullscreen = () => {
    const on = isFullscreen();
    fullscreenButton.setAttribute('aria-pressed', on);
    fullscreenButton.title = on ? 'Zpět do okna' : 'Celá obrazovka';
  };
  for (const name of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(name, showFullscreen);
  fullscreenButton.addEventListener('click', () => {
    void toggleFullscreen();
  });
}

// Posuvníky hlasitosti skupin (E100): mění se hned při tažení, ukládá se po puštění.
function bindVolumes($, game) {
  for (const group of GROUPS) {
    const slider = $(`volume-${group}`),
      value = $(`volume-${group}-value`);
    const show = () => (value.textContent = `${slider.value} %`);
    slider.value = Math.round(game.audio.volumes[group] * 100);
    show();
    slider.addEventListener('input', () => {
      game.audio.setVolume(group, slider.valueAsNumber / 100);
      show();
    });
    slider.addEventListener('change', () => game.save());
  }
}

function bindCameraLook($, game) {
  for (const device of ['mouse', 'touch']) {
    const slider = $(`camera-${device}`);
    const value = $(`camera-${device}-value`);
    const { min, max, step } = CAMERA_SENSITIVITY;
    Object.assign(slider, { min, max, step, value: game.cameraLook[device] });
    const update = () => {
      game.cameraLook[device] = slider.valueAsNumber;
      value.textContent = `${slider.value} %`;
    };
    update();
    slider.addEventListener('input', update);
    slider.addEventListener('change', () => {
      update();
      game.save();
    });
  }
  const invertY = $('camera-invert-y');
  invertY.checked = game.cameraLook.invertY;
  invertY.addEventListener('change', () => {
    game.cameraLook.invertY = invertY.checked;
    game.save();
  });
}

export function initSettings($, game, canvas, perf, isRunning) {
  bindCheckboxes($, game, isRunning);
  bindVolumes($, game);
  bindCameraLook($, game);
  $('free-look').disabled = !canvas.requestPointerLock;
  $('orthophoto-enabled').disabled = !game.chunks.orthophoto;
  bindGraphics($, game, canvas, perf);
  bindFullscreen($);
  $('weather-mode').value = game.weather.mode;
  $('weather-mode').addEventListener('change', (event) => game.setWeatherMode(event.target.value));
  const steering = $('steering');
  steering.value = game.steering;
  steering.addEventListener('change', () => {
    game.steering = steering.value;
    game.save();
  });
}
