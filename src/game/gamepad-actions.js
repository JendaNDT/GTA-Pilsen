import { PAD } from './gamepad.js';

const actions = [
  [PAD.south, 'action'],
  [PAD.west, 'job'],
  [PAD.north, 'camera'],
  [PAD.rightStick, 'recenterCamera'],
  [PAD.view, 'map'],
  [PAD.down, 'reset'],
  [PAD.left, 'beams'],
  [PAD.right, 'horn'],
];

export function gameplayPad(pad, context) {
  if (!pad || (!pad.held && !pad.pressed && !pad.x && !pad.y && !pad.rx && !pad.ry && !pad.lt && !pad.rt)) return null;
  const driving = context === 'car' || context === 'bike' || context === 'shift';
  const pedals = pad.lt > 0 ? -pad.lt : pad.rt;
  return {
    ...pad,
    y: driving ? pedals : pad.y,
    lift: context === 'heli' ? pedals : 0,
    driving,
    run: Boolean(pad.held & PAD.leftStick),
    handbrake: Boolean(pad.held & PAD.east),
  };
}

export function padActions(input, pad) {
  const added = [];
  for (const [button, action] of actions) {
    if (!(pad.pressed & button) || input.pressed.has(action)) continue;
    input.pressed.add(action);
    added.push(action);
  }
  return added;
}

export function padCamera(input, pad, dt, invertY) {
  if (!input.lookDX && !input.lookDY) {
    input.lookDX = pad.rx * dt * 370;
    input.lookDY = pad.ry * dt * 310 * (invertY ? -1 : 1);
  }
  if (!input.zoom) {
    const zoom = Number(Boolean(pad.held & PAD.leftBumper)) - Number(Boolean(pad.held & PAD.rightBumper));
    input.zoom = zoom * dt * 0.8;
  }
}
