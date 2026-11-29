import { getRandomSeed, randomDebug } from './random.js';
import { createTrafficWaits } from './traffic-waits.js';
import { input } from './input.js';
import { PARAMS } from '../config.js';

export function installDebugApi({ game, perf, play, setRunning }) {
  // Vrací aktuální semínko simulace.
  Object.defineProperty(window, '__seed', { get: getRandomSeed });
  // Zpřístupní ovládání náhodných posloupností pro opakovatelnou zkoušku.
  window.__random = randomDebug;
  // Zpřístupní časování snímků, statistiky vykreslení a jejich vynulování.
  window.__perf = { summary: perf.summary, reset: perf.reset, renderStats: perf.renderStats };
  if (PARAMS.get('kolony') === '1') {
    game.trafficWaits = createTrafficWaits(game);
    // Vypíše zácpy delší než zvolené minimum při zapnutém sledování kolon.
    window.__kolony = (minimum) => game.trafficWaits.queues(minimum);
  }
  // Spustí hru stejně jako tlačítko Hrát.
  window.__play = play;
  // Posune simulaci o daný počet kroků a vykreslí výsledek.
  window.__step = (dt, n = 1) => {
    for (let i = 0; i < n; i++) game.update(dt);
    game.render();
  };
  // Zastaví nebo obnoví běžný běh simulace.
  window.__freeze = (b) => {
    setRunning(!b);
  };
  // Nastaví herní datum a čas.
  window.__setClock = (date, hour) => game.setClock(date, hour);
  // Nastaví řízení a plyn pro zkoušku jízdy.
  window.__setInput = (steer, thr) => {
    input.debugSteer = steer;
    input.debugThr = thr;
  };
  // Umístí kameru, zamíří ji na bod a vykreslí snímek.
  window.__view = (x, y, z, tx, ty, tz) => {
    game.camera.position.set(x, y, z);
    game.camera.lookAt(tx, ty, tz);
    game.postfx?.resetHistory();
    game.env.update(game.camera);
    game.render();
  };
}
