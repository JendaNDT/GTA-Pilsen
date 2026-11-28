import { expect, test } from '@playwright/test';
import { gameUrl } from './game-url.js';
import { waitForGame } from './ready.js';
import { testTimeout } from './test-timeout.js';

async function arrive(page, mobile = false) {
  await page.goto(gameUrl('/?debug&quality=low&weather=clear&hour=10'));
  await waitForGame(page);
  const play = page.getByRole('button', { name: 'Hrát', exact: true });
  if (mobile) await play.tap();
  else await play.click();
  const approached = await page.evaluate(() => {
    __freeze(true);
    const g = __game,
      p = g.player,
      w = g.world;
    const x = 634.7,
      z = 1220.2;
    p.place(x, z, w.groundY(x, z));
    for (let i = 0; i < 25; i++) g.colliders.update(x, z);
    let road = false;
    for (let i = 0; i < 180; i++) {
      const dx = 638 - p.x,
        dz = 1217 - p.z,
        distance = Math.hypot(dx, dz);
      if (distance < 0.65) break;
      p.update(1 / 60, dx / distance, dz / distance, false, false);
      road ||= w.onCarriageway(p.x, p.z, p.y);
    }
    __step(1 / 60, 15);
    return { road, metres: Math.hypot(p.x - x, p.z - z), grounded: p.grounded };
  });
  expect(approached).toMatchObject({ road: false, grounded: true });
  expect(approached.metres).toBeGreaterThan(3);
  await expect(page.locator('#prompt')).toContainText('Zahrát bowling');
}

async function enter(page, mobile = false) {
  if (mobile) await page.getByRole('button', { name: 'Zahrát bowling', exact: true }).tap();
  else await page.keyboard.press('f');
  await page.evaluate(() => __step(1 / 60, 5));
  await expect(page.locator('#bowling-panel')).toBeVisible();
}

async function aim(page, direction) {
  await page.locator('#bowl-aim').evaluate((field, value) => {
    field.value = value;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }, direction);
}

test('E57 – vstup z mapy, celá partie, uložení skóre a návrat před budovu', async ({ page }) => {
  test.setTimeout(testTimeout(90000));
  await arrive(page);
  await page.keyboard.press('m');
  await page.evaluate(() => __step(1 / 60));
  await page.getByRole('searchbox').fill('Bowling U Papírny');
  await page.getByRole('button', { name: 'Bowling U Papírny', exact: true }).click();
  await expect(page.locator('#map-access')).toContainText('Papírnická 3');
  await page.getByRole('button', { name: 'Navigovat sem' }).click();
  expect(
    await page.evaluate(() => [__game.jobs.waypoint.name, __game.jobs.waypoint.x, __game.jobs.waypoint.z]),
  ).toEqual(['Bowling U Papírny', 638, 1217]);

  await enter(page);
  const entry = await page.evaluate(() => {
    const g = __game;
    return { time: g.clock.now, x: g.player.x, z: g.player.z, money: g.money };
  });
  await aim(page, '-1');
  await page.keyboard.press('Enter');
  await page.evaluate(() => __step(1 / 60, 52));
  expect(await page.evaluate(() => __game.activities.bowling.lane.ball.GetPosition().GetZ())).toBeGreaterThan(2);
  await page.keyboard.press('f');
  await page.evaluate(() => __step(1 / 60, 415));
  await expect(page.locator('#bowl-status')).toContainText('Strike');
  await expect(page.locator('#bowl-frames li').first().locator('b')).toHaveText('X');

  await aim(page, '22');
  const result = await page.evaluate(() => {
    const { bowling } = __game.activities;
    const setItem = Storage.prototype.setItem;
    try {
      for (let i = 0; i < 18; i++) {
        if (bowling.phase !== 'aim') throw new Error('Před dalším hodem hra čeká na dokončení předchozího.');
        if (i === 17) {
          Storage.prototype.setItem = () => {
            throw new Error('Zkušební chyba uložení');
          };
        }
        __game.doAction();
        __step(1 / 60, 450);
      }
    } finally {
      Storage.prototype.setItem = setItem;
    }
    const g = __game,
      saved = JSON.parse(localStorage.getItem('plzen-naplno-v1'));
    return {
      complete: bowling.round.complete,
      frames: bowling.round.frames,
      points: bowling.round.total,
      time: g.clock.now,
      x: g.player.x,
      z: g.player.z,
      money: g.money,
      best: saved.stats.bowlingBest,
      pending: saved.activity,
    };
  });
  expect(result).toMatchObject({ ...entry, complete: true, points: 10, best: undefined, pending: 'papirny-bowling' });
  expect(result.frames).toEqual([[10], ...Array.from({ length: 9 }, () => [0, 0])]);
  await expect(page.locator('#bowl-status')).toContainText('Výsledek se nepodařilo uložit.');
  await page.getByRole('button', { name: 'Znovu uložit výsledek' }).click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('plzen-naplno-v1')))).toMatchObject({
    activity: null,
    stats: { bowlingBest: 10 },
  });
  await expect(page.locator('#bowl-record')).toHaveText('Rekord 10');
  await page.getByRole('button', { name: 'Ke kulečníku' }).click();
  await page.getByRole('button', { name: 'Pro dva', exact: true }).click();
  await page.getByRole('button', { name: 'Zpět k bowlingu' }).click();
  await expect(page.locator('#bowl-total')).toHaveText('10 bodů');
  await page.getByRole('button', { name: 'Nová partie' }).click();
  await expect(page.locator('#bowl-total')).toHaveText('0 bodů');
  await page.getByRole('button', { name: 'Odejít', exact: true }).click();
  await expect(page.locator('#bowling-panel')).toBeHidden();
  await page.evaluate(() => __step(1 / 60, 10));
  await expect(page.locator('#prompt')).toContainText('Zahrát bowling');
  await page.reload();
  await waitForGame(page);
  expect(await page.evaluate(() => __game.stats.bowlingBest)).toBe(10);
});

test('E57 – dotykový hod na nízkou předvolbu a návrat po přerušené partii', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 780 }, isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage();
    await arrive(page, true);
    await enter(page, true);
    const shown = await page.evaluate(() => {
      const bowl = __game.activities.bowling;
      const ball = bowl.room.ball.position.clone().project(bowl.room.camera);
      const top = document.querySelector('.bowl-console').getBoundingClientRect().top;
      return ball.y > -1 && ((1 - ball.y) * innerHeight) / 2 < top - 12;
    });
    expect(shown).toBe(true);
    const range = page.locator('#bowl-power');
    const track = await range.boundingBox();
    await page.touchscreen.tap(track.x + track.width * 0.48, track.y + track.height / 2);
    await expect(page.locator('#bowl-power-value')).not.toHaveText('75 %');
    await page.getByRole('button', { name: 'Hodit', exact: true }).tap();
    await page.evaluate(() => __step(1 / 60, 450));
    expect(await page.evaluate(() => __game.activities.bowling.round.frames.flat().length)).toBe(1);
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('plzen-naplno-v1')).activity)).toBe(
      'papirny-bowling',
    );
    await page.reload();
    await waitForGame(page);
    await page.getByRole('button', { name: 'Pokračovat', exact: true }).tap();
    await expect(page.locator('#toast')).toContainText('Bowling byl při načtení přerušen.');
    await expect(page.locator('#bowling-panel')).toBeHidden();
    await expect(page.locator('#prompt')).toContainText('Zahrát bowling');
    expect(await page.evaluate(() => __game.stats.bowlingBest)).toBeUndefined();
  } finally {
    await context.close();
  }
});

for (const mobile of [false, true])
  test('E63 – strk do kapsy a návrat ke dráze ' + (mobile ? 'dotykem' : 'na klávesnici'), async ({ browser }, info) => {
    const context = await browser.newContext({
      viewport: mobile ? { width: 390, height: 780 } : { width: 1100, height: 700 },
      hasTouch: mobile,
      isMobile: mobile,
    });
    try {
      const page = await context.newPage();
      await arrive(page, mobile);
      await enter(page, mobile);
      const step = (n) => page.evaluate((n) => __step(1 / 60, n), n);
      const visit = page.getByRole('button', { name: 'Ke kulečníku' });
      if (mobile) {
        await visit.tap();
        await page.getByRole('button', { name: 'Trénink' }).tap();
      } else {
        await visit.focus();
        await page.keyboard.press('Enter');
        await expect(page.getByRole('button', { name: 'Trénink' })).toBeFocused();
        await page.keyboard.press('Enter');
      }
      await step(50);
      await expect(page.getByRole('heading', { name: 'Kulečník U Papírny' })).toBeVisible();
      const visible = await page.evaluate(() => {
        const { pool, room } = __game.activities.bowling;
        const lower = document.getElementById('pool-console').getBoundingClientRect().top;
        const upper = document.querySelector('#pool-panel header').getBoundingClientRect().bottom;
        return [-0.68, 0.68].every((x) =>
          [-1.27, 1.27].every((z) => {
            const v = room.pool.group.position.clone();
            v.x += x;
            v.z += z;
            v.project(pool.camera);
            const y = ((1 - v.y) * innerHeight) / 2;
            return Math.abs(v.x) < 1 && y > upper && y < lower;
          }),
        );
      });
      expect(visible).toBe(true);
      const spot = await page.evaluate(() => {
        const { pool, room } = __game.activities.bowling;
        return [2, 1].map((i) => {
          const v = room.pool.balls[i].position.clone();
          room.pool.group.localToWorld(v).project(pool.camera);
          return { x: ((1 + v.x) * innerWidth) / 2, y: ((1 - v.y) * innerHeight) / 2 };
        });
      });
      if (mobile) {
        await page.touchscreen.tap(spot[0].x, spot[0].y);
      } else {
        await page.mouse.move(spot[1].x, spot[1].y);
        await page.mouse.down();
        await page.mouse.move(spot[0].x, spot[0].y, { steps: 5 });
        await page.mouse.up();
      }
      const aim = page.locator('#pool-angle-value');
      expect(parseFloat(await aim.textContent())).toBeCloseTo(80, -1);
      await step(1);
      await expect(page.locator('#pool-status')).toHaveText('V kapsách 0 ze 3');
      await expect(page.locator('#pool-hit')).toBeEnabled();
      if (mobile) await page.touchscreen.tap(spot[1].x, spot[1].y);
      else await page.mouse.click(spot[1].x, spot[1].y);
      expect(Math.abs(parseFloat(await aim.textContent()))).toBeLessThan(2);
      await step(1);
      const guide = await page.evaluate(() => __game.activities.bowling.room.pool.guide.scale.x);
      expect(guide).toBeCloseTo(0.44 - 3 * 0.029, 2);
      await page.screenshot({ path: info.outputPath('stul.jpg') });
      if (mobile) {
        const track = await page.locator('#pool-power').boundingBox();
        await page.touchscreen.tap(track.x + track.width * 0.72, track.y + track.height / 2);
        await expect(page.locator('#pool-power-value')).not.toHaveText('65 %');
        await page.locator('#pool-hit').tap();
      } else {
        await page.keyboard.down('ArrowRight');
        await step(12);
        await page.keyboard.up('ArrowRight');
        await expect(page.locator('#pool-angle-value')).not.toHaveText('0°');
        await page.keyboard.down('ArrowLeft');
        await step(12);
        await page.keyboard.up('ArrowLeft');
        await page.keyboard.press('f');
      }
      await step(1);
      await expect(page.locator('#pool-hit')).toBeDisabled();
      await step(360);
      await expect(page.locator('#pool-status')).toHaveText('V kapsách 1 ze 3');
      await page.locator('#pool-reset').click();
      await expect(page.locator('#pool-status')).toHaveText('V kapsách 0 ze 3');
      await page.locator('#pool-back').click();
      await expect(page.locator('#bowl-total')).toHaveText('0 bodů');
      await page.locator('#bowl-hit').click();
      await step(450);
      expect(await page.evaluate(() => __game.activities.bowling.round.frames.flat().length)).toBe(1);
      await visit.click();
      await page.getByRole('button', { name: 'Trénink' }).click();
      await page.locator('#pool-back').click();
      expect(await page.evaluate(() => __game.activities.bowling.round.frames.flat().length)).toBe(1);
      await page.locator('#bowl-leave').click();
      await expect(page.locator('#bowling-panel')).toBeHidden();
    } finally {
      await context.close();
    }
  });

test('E64 – dva hráči na telefonu, bílá v ruce, černá a odveta', async ({ browser }, info) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  try {
    const page = await context.newPage();
    await arrive(page, true);
    await enter(page, true);
    await page.getByRole('button', { name: 'Ke kulečníku' }).tap();
    await page.getByRole('button', { name: 'Pro dva', exact: true }).tap();
    const step = (n) => page.evaluate((n) => __step(1 / 60, n), n);
    const status = page.locator('#pool-status');
    const hit = page.locator('#pool-hit');
    await step(50);
    await expect(status).toContainText('Hráč 1 · Otevřený stůl. Rozstřel.');
    expect(await page.evaluate(() => __game.activities.bowling.room.pool.balls.filter((b) => b.visible).length)).toBe(
      16,
    );
    await page.screenshot({ path: info.outputPath('osmicka-telefon.jpg') });
    await hit.tap();
    await step(400);
    await expect(status).toContainText('Hráč 2');
    // Připrav bílou před prostřední kapsu, faul i výsledek pak rozhodne fyzika.
    async function tapTable(x, z) {
      const point = await page.evaluate(
        ([x, z]) => {
          const { room, pool } = __game.activities.bowling;
          const v = room.pool.group.position.clone();
          v.x += x;
          v.z += z;
          v.y += 0.029;
          v.project(pool.camera);
          return [((v.x + 1) * innerWidth) / 2, ((1 - v.y) * innerHeight) / 2];
        },
        [x, z],
      );
      await page.touchscreen.tap(...point);
    }
    await page.evaluate(() => {
      const { table } = __game.activities.bowling.pool;
      table.place(table.balls[0], 0.4, 0);
    });
    await tapTable(0.55, 0);
    await hit.tap();
    await step(400);
    await expect(status).toContainText('Hráč 1');
    await expect(status).toContainText('Bílá spadla do kapsy.');
    await tapTable(-0.3, 0);
    await page.getByRole('button', { name: 'Položit bílou' }).tap();
    await expect(hit).toContainText('Strčit');
    expect(await page.evaluate(() => __game.activities.bowling.pool.table.balls[0].GetPosition().GetX())).toBeCloseTo(
      -0.3,
      2,
    );
    await page.evaluate(() => {
      const { table } = __game.activities.bowling.pool;
      table.place(table.balls[8], 0.15, 0);
    });
    await tapTable(0.15, 0);
    await hit.tap();
    await step(420);
    await expect(status).toContainText('Vyhrává hráč 2');
    await expect(hit).toBeDisabled();
    await page.getByRole('button', { name: 'Odveta' }).tap();
    await expect(status).toContainText('Hráč 2 · Otevřený stůl. Rozstřel.');
    await expect(status).not.toHaveAttribute('data-ball', /.+/);
    await page.getByRole('button', { name: 'Zpět k bowlingu' }).tap();
    await page.getByRole('button', { name: 'Ke kulečníku' }).tap();
    await page.getByRole('button', { name: 'Trénink' }).tap();
    await step(50);
    await expect(status).toHaveText('V kapsách 0 ze 3');
    expect(await page.evaluate(() => __game.activities.bowling.room.pool.balls.filter((b) => b.visible).length)).toBe(
      4,
    );
  } finally {
    await context.close();
  }
});

test('E65 – celá osmička proti počítači na telefonu a soupeřův rozstřel v odvetě', async ({ browser }, info) => {
  test.setTimeout(testTimeout(150000));
  const context = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true });
  try {
    const page = await context.newPage();
    await arrive(page, true);
    await enter(page, true);
    await page.getByRole('button', { name: 'Ke kulečníku' }).tap();
    await page.getByRole('button', { name: 'Proti počítači' }).tap();
    const hit = page.locator('#pool-hit'),
      status = page.locator('#pool-status');
    await expect(status).toContainText('Tvůj tah');
    await hit.tap();
    await page.evaluate(() => {
      const game = __game,
        pool = game.activities.bowling.pool;
      for (let i = 0; !pool.computerDelay && i < 600; i++) game.update(1 / 60);
      game.render();
    });
    await expect(status).toContainText('Na tahu je počítač');
    await expect(hit).toBeDisabled();
    await page.screenshot({ path: info.outputPath('souper.jpg') });
    await page.keyboard.press('f');
    expect(await page.evaluate(() => __game.activities.bowling.pool.table.rolling)).toBe(false);
    let sawGroup = false;
    // Soupeř i koule běží jen v běžných krocích hry, člověk zahraje z připraveného směru.
    for (let turn = 0; turn < 60; turn++) {
      const state = await page.evaluate(() => {
        const game = __game,
          pool = game.activities.bowling.pool;
        for (let i = 0; (pool.table.rolling || pool.computerTurn) && i < 5000; i++) game.update(1 / 60);
        __step(1 / 60);
        return { done: pool.table.complete, hand: pool.table.match.inHand };
      });
      if (state.done) break;
      await expect(status).toContainText('Tvůj tah');
      if (state.hand) await hit.tap();
      const group = /plné|půlené/.exec(await status.innerText());
      if (group && !sawGroup) {
        await expect(status).toHaveAttribute('data-ball', group[0]);
        await page.screenshot({ path: info.outputPath('tvuj-tah.jpg') });
        sawGroup = true;
      }
      await hit.tap();
    }
    expect(sawGroup).toBe(true);
    await expect(status).toContainText(/Vyhráváš|Vyhrává počítač/);
    await expect(status).not.toHaveAttribute('data-ball', /.+/);
    await page.getByRole('button', { name: 'Odveta' }).tap();
    await page.evaluate(() => __step(1 / 60, 65));
    await expect(status).toContainText('Strk počítače');
    await page.getByRole('button', { name: 'Zpět k bowlingu' }).tap();
    await page.getByRole('button', { name: 'Ke kulečníku' }).tap();
    await page.getByRole('button', { name: 'Pro dva', exact: true }).tap();
    await page.evaluate(() => __step(1 / 60, 120));
    await expect(status).toContainText('Hráč 1 · Otevřený stůl. Rozstřel.');
  } finally {
    await context.close();
  }
});

test('E66 – výběr režimu vedle sebe a návrat k rozehranému bowlingu', async ({ browser }, info) => {
  const context = await browser.newContext({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
  try {
    const page = await context.newPage();
    await arrive(page, true);
    await enter(page, true);
    await page.locator('#bowl-hit').tap();
    await page.evaluate(() => __step(1 / 60, 450));
    const visit = page.getByRole('button', { name: 'Ke kulečníku' });
    const modes = page.getByRole('region', { name: 'Kulečník U Papírny' });
    await visit.tap();
    await expect(modes).toBeVisible();
    const choices = modes.locator('.bowl-actions button');
    await expect(choices).toHaveText(['Trénink', 'Proti počítači', 'Pro dva']);
    expect(
      await choices.evaluateAll((buttons) => {
        const rects = buttons.map((b) => b.getBoundingClientRect());
        return rects.every(
          (r, i) =>
            r.height >= 44 &&
            r.width >= 44 &&
            r.left >= 0 &&
            r.right <= innerWidth &&
            r.top === rects[0].top &&
            (!i || rects[i - 1].right <= r.left),
        );
      }),
    ).toBe(true);
    await page.screenshot({ path: info.outputPath('nabidka.jpg') });
    await page.keyboard.press('f');
    await page.evaluate(() => __step(1 / 60, 5));
    expect(
      await page.evaluate(() => {
        const b = __game.activities.bowling;
        return [b.phase, b.round.frames.flat().length, !!b.pool.table];
      }),
    ).toEqual(['aim', 1, false]);
    await modes.getByRole('button', { name: 'Zpět k bowlingu' }).tap();
    await expect(visit).toBeFocused();
    await visit.tap();
    await page.keyboard.press('Escape');
    await expect(modes).toBeHidden();
    await expect(visit).toBeFocused();
    await visit.tap();
    await modes.getByRole('button', { name: 'Pro dva' }).tap();
    await expect(page.getByRole('heading', { name: 'Osmička pro dva' })).toBeVisible();
    await page.getByRole('button', { name: 'Zpět k bowlingu' }).tap();
    await expect(visit).toBeFocused();
    expect(await page.evaluate(() => __game.activities.bowling.round.frames.flat().length)).toBe(1);
  } finally {
    await context.close();
  }
});

test('E67 – půlená a plná koule u tahu na úzkém telefonu', async ({ browser }, info) => {
  const context = await browser.newContext({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
  try {
    const page = await context.newPage();
    await arrive(page, true);
    await enter(page, true);
    await page.getByRole('button', { name: 'Ke kulečníku' }).tap();
    await page.getByRole('button', { name: 'Pro dva', exact: true }).tap();
    const hit = page.locator('#pool-hit'),
      status = page.locator('#pool-status');
    await expect(status).not.toHaveAttribute('data-ball', /.+/);
    await hit.tap();
    await page.evaluate(() => __step(1 / 60, 400));
    // Po rozstřelu připravíme přímý strk devítkou do prostřední kapsy.
    await page.evaluate(() => {
      const { table } = __game.activities.bowling.pool;
      table.balls.forEach((b, n) => table.place(b, ...table.starts[n]));
      table.place(table.balls[0], -0.28, 0);
      table.place(table.balls[9], 0.16, 0);
      for (const [id, value] of [
        ['pool-angle', 0],
        ['pool-power', 65],
      ]) {
        const input = document.getElementById(id);
        input.value = value;
        input.dispatchEvent(new Event('input'));
      }
    });
    await hit.tap();
    await page.evaluate(() => __step(1 / 60, 350));
    await expect(status).toContainText('Hráč 2 · půlené');
    await page.screenshot({ path: info.outputPath('pulene.jpg') });
    await expect(status).toHaveAttribute('data-ball', 'půlené');
    expect(await status.evaluate((el) => getComputedStyle(el, '::before').backgroundImage)).toContain(
      'linear-gradient',
    );
    await page.evaluate(() => {
      const { table } = __game.activities.bowling.pool;
      table.place(table.balls[0], 0.4, 0);
    });
    await hit.tap();
    await expect(status).not.toHaveAttribute('data-ball', /.+/);
    await page.evaluate(() => __step(1 / 60, 350));
    await expect(status).toContainText('Hráč 1 · plné');
    await expect(status).toHaveAttribute('data-ball', 'plné');
    expect(await status.evaluate((el) => getComputedStyle(el, '::before').backgroundImage)).toBe('none');
    await page.getByRole('button', { name: 'Zpět k bowlingu' }).tap();
    await page.getByRole('button', { name: 'Ke kulečníku' }).tap();
    await page.getByRole('button', { name: 'Trénink' }).tap();
    await expect(status).not.toHaveAttribute('data-ball', /.+/);
  } finally {
    await context.close();
  }
});
