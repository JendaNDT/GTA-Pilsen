import { PAD } from '../../src/game/gamepad.js';

export { PAD };

export async function installPad(page) {
  await page.addInitScript(() => {
    window.__padReads = 0;
    window.__pads = [];
    Object.defineProperty(navigator, 'getGamepads', {
      value: () => {
        window.__padReads++;
        return window.__pads;
      },
    });
  });
}

export async function samplePad(page, { axes = [0, 0, 0, 0], mask = 0, rt = 0, lt = 0, connected = true } = {}) {
  const reads = await page.evaluate(
    ({ axes, mask, rt, lt, connected }) => {
      window.__pads = connected
        ? [
            {
              id: 'Zkušební standardní ovladač',
              mapping: 'standard',
              index: 0,
              connected: true,
              axes,
              buttons: Array.from({ length: 16 }, (_, button) => ({
                pressed: Boolean(mask & (1 << button)),
                value: mask & (1 << button) ? 1 : button === 7 ? rt : button === 6 ? lt : 0,
              })),
            },
          ]
        : [];
      return window.__padReads;
    },
    { axes, mask, rt, lt, connected },
  );
  await page.waitForFunction((previous) => window.__padReads >= previous + 2, reads);
}

export async function tapPad(page, mask) {
  await samplePad(page, { mask });
  await samplePad(page);
}
