const PRESS_MS = 250;
const PAIR_MS = 340;
const PAIR_PX = 32;

/** Pohyb měříme od stisku i při zachyceném kurzoru, kdy jeho souřadnice stojí. */
export function cameraTapSequence(dragPx) {
  let first = null;
  let down = null;
  let dx = 0;
  let dy = 0;

  const cancel = () => {
    first = down = null;
    dx = dy = 0;
  };
  return {
    start(x, y, time) {
      if (down || (first && (time - first.time > PAIR_MS || Math.hypot(x - first.x, y - first.y) > PAIR_PX))) cancel();
      down = { x, y, time };
      dx = dy = 0;
    },
    move(x, y) {
      if (!down && !first) return;
      dx += x;
      dy += y;
      if (Math.hypot(dx, dy) > dragPx) cancel();
    },
    end(time) {
      if (!down) return false;
      if (time - down.time > PRESS_MS) {
        cancel();
        return false;
      }
      if (first) {
        cancel();
        return true;
      }
      first = { x: down.x, y: down.y, time };
      down = null;
      dx = dy = 0;
      return false;
    },
    cancel,
  };
}
