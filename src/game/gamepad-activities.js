import { PAD } from './gamepad.js';
import { navigatePad } from './gamepad-ui.js';

const el = (id) => document.getElementById(id);

export function activityPad(game, context, pad, dt) {
  if (context === 'targets') {
    const targets = game.activities.targets;
    if (pad.pressed & PAD.east) game.activities.end('cancelled');
    else {
      if (!targets.round.finished && (pad.rx || pad.ry)) {
        targets.field.focus({ preventScroll: true });
        targets.aim(targets.x + pad.rx * dt * 0.9, targets.y + pad.ry * dt * 0.9);
      }
      navigatePad(targets.dialog, pad, () => targets.attempt());
    }
    return true;
  }
  if (context === 'pool' || context === 'bowling') {
    const bowling = game.activities.bowling;
    if (pad.pressed & PAD.east) {
      if (context === 'pool') el('pool-back').click();
      else if (!bowling.modes.hidden) el('bowl-cancel').click();
      else el('bowl-leave').click();
    } else {
      const panel = context === 'pool' ? el('pool-panel') : bowling.modes.hidden ? bowling.panel : bowling.modes;
      navigatePad(panel, pad, () => bowling.action());
    }
    return true;
  }
  if (context === 'golf') {
    if (pad.pressed & PAD.east) game.activities.end('cancelled');
    else navigatePad(game.activities.golf.panel, pad, () => game.doAction());
    return true;
  }
  return false;
}
