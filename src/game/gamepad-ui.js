import { PAD } from './gamepad.js';

const targetSelector = 'button, a[href], input, select, textarea, summary, [tabindex]:not([tabindex="-1"])';
const directions = [
  [PAD.up, 0, -1],
  [PAD.down, 0, 1],
  [PAD.left, -1, 0],
  [PAD.right, 1, 0],
];

export function markPadFocus() {
  document.body.classList.add('using-gamepad');
}

export function clearPadFocus() {
  document.body.classList.remove('using-gamepad');
}

export function visibleControl(el) {
  return (
    !el.matches(':disabled, input[type="hidden"], [aria-disabled="true"]') &&
    !el.closest('[inert], [hidden], .hidden') &&
    el.getClientRects().length > 0 &&
    getComputedStyle(el).visibility === 'visible'
  );
}

function adjust(control, dx) {
  const change = () => {
    control.dispatchEvent(new Event('input', { bubbles: true }));
    control.dispatchEvent(new Event('change', { bubbles: true }));
  };
  if (control.matches('input[type="range"]')) {
    if (dx > 0) control.stepUp();
    else control.stepDown();
    change();
    return true;
  }
  if (control.matches('select')) {
    for (let i = control.selectedIndex + dx; i >= 0 && i < control.options.length; i += dx) {
      const option = control.options[i];
      if (option.disabled || option.parentElement.disabled) continue;
      control.selectedIndex = i;
      change();
      break;
    }
    return true;
  }
  return false;
}

function adjacent(controls, from, dx, dy) {
  const rect = from.getBoundingClientRect();
  const x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2;
  let best,
    cost = Infinity;
  for (const control of controls) {
    if (control === from) continue;
    const r = control.getBoundingClientRect();
    const cx = r.x + r.width / 2 - x,
      cy = r.y + r.height / 2 - y;
    const forward = cx * dx + cy * dy;
    const side = Math.abs(cx * dy - cy * dx);
    if (forward < 3) continue;
    const score = forward + side * 2 + (side * side) / Math.max(12, forward);
    if (score < cost) {
      best = control;
      cost = score;
    }
  }
  const i = controls.indexOf(from);
  return best ?? controls[(i + (dx + dy) + controls.length) % controls.length];
}

export function navigatePad(root, pad, confirm) {
  const direction = directions.find(([button]) => pad.navigation & button);
  const accept = pad.pressed & PAD.south;
  if (!direction && !accept) return;
  markPadFocus();
  const controls = [...root.querySelectorAll(targetSelector)].filter(visibleControl);
  const focused = document.activeElement;
  const current = controls.includes(focused) ? focused : null;
  if (direction) {
    const [, dx, dy] = direction;
    if (current && dx && adjust(current, dx)) return;
    (current ? adjacent(controls, current, dx, dy) : controls[0])?.focus();
    return;
  }

  if (current?.matches('button, a[href], input[type=checkbox], input[type=radio], summary')) current.click();
  else if (confirm) confirm(current);
  else (current ?? controls[0])?.focus();
}
