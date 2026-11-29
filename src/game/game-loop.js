import { DEBUG, PARAMS } from '../config.js';
import { input } from './input.js';

export function createGameLoop(state, { game, guard, openMenu, openPhoto, syncMouseLock, showCrash }) {
  const { photo, perf } = state;
  let testCrash = DEBUG ? PARAMS.get('chyba') : null;
  const frame = (now) => {
    if (photo.active) {
      photo.update(Math.min(0.05, Math.max(0, (now - state.last) / 1000)));
      state.last = now;
      return;
    }
    if (!state.running) {
      // Při ručním krokování v ladicím režimu přečte stisk až následující krok.
      if (!input.enabled) input.pressed.clear();
      return;
    }
    if (input.pressed.delete('photo')) {
      openPhoto();
      if (photo.active) return;
    }
    const elapsed = Math.max(0, (now - state.last) / 1000);
    const dt = Math.min(0.05, elapsed);
    state.last = now;
    if (game.graphicsBusy) return;
    if (testCrash === 'jednorazova') {
      testCrash = null;
      throw new Error('Zkušební jednorázová chyba');
    }
    if (testCrash === 'trvala' && now - state.playStartedAt >= 3000) {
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
    state.running = false;
    game.paused = true;
    input.enabled = false;
    input.pressed.clear();
    photo.active = false;
    void game.renderer.setAnimationLoop(null).catch(console.error);
    showCrash(guard.errors);
    syncMouseLock();
    game.audio.suspend();
  }

  return (now) => {
    if (guard.fatal || guard.run(frame, now)) return;
    const error = guard.errors.at(-1);
    console.error(error.stack || error.message);
    if (guard.fatal) stopAfterCrash();
  };
}
