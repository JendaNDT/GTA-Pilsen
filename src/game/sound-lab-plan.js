// Čisté funkce zvukové zkušebny: ukázková jízda a text výběru pro AI.

// Ukázková jízda odpovídá postupu nahrávání v tools/zvuky/zaznam_jizdy.mjs:
// volnoběh, rozjezd přes pět stupňů, brzdění, znovu plyn a smyk.
export const DRIVE_DEMO = {
  seconds: 20,
  // [čas, rychlost na konci stupně v m/s] pro rozjezd s plným plynem.
  gears: [
    [1.5, 0],
    [3.3, 6.2],
    [5.3, 14.3],
    [7.4, 19.5],
    [9.6, 23.4],
    [11, 26.5],
  ],
};

export function driveDemoAt(t) {
  const idle = { rpm: 900, power: 0, speed: 0, skid: 0, gear: 1, engine: true, braking: 0 };
  if (t < 1.5) return idle;
  if (t < 11) {
    const gears = DRIVE_DEMO.gears;
    let gear = 1;
    while (gear < gears.length - 1 && t >= gears[gear][0]) gear++;
    const [t0, v0] = gears[gear - 1],
      [t1, v1] = gears[gear];
    const k = Math.min(1, (t - t0) / (t1 - t0));
    return { ...idle, gear, power: 1, speed: v0 + (v1 - v0) * k, rpm: gear === 1 ? 1100 + 5100 * k : 3900 + 2300 * k };
  }
  if (t < 13.5) {
    const k = (t - 11) / 2.5;
    return { ...idle, gear: 3, speed: 26.5 * (1 - k), rpm: 3800 - 2800 * k, braking: 0.6 * (1 - k) };
  }
  if (t < 16) {
    const k = (t - 13.5) / 2.5;
    return { ...idle, gear: k < 0.5 ? 1 : 2, power: 1, speed: 7 * k, rpm: k < 0.5 ? 1100 + 9000 * k : 3900 + 2000 * k };
  }
  if (t < 18.5) {
    const k = (t - 16) / 2.5;
    return { ...idle, gear: 2, power: 0.6, speed: 7 * (1 - k), rpm: 5000, skid: 0.9 * (1 - k * 0.6) };
  }
  return idle;
}

// Text pro autora, který zkopíruje do chatu. Řádky jsou seřazené, aby šly snadno porovnat.
export function labSummary(choices) {
  const keep = [],
    drop = [];
  for (const [name, value] of Object.entries(choices).sort(([a], [b]) => a.localeCompare(b))) {
    if (value === 'ponechat') keep.push(name);
    if (value === 'vyradit') drop.push(name);
  }
  if (!keep.length && !drop.length) return 'Zatím nic nevybráno.';
  return [
    'Výběr ze zvukové zkušebny:',
    `Ponechat: ${keep.join(', ') || '–'}`,
    `Vyřadit: ${drop.join(', ') || '–'}`,
  ].join('\n');
}
