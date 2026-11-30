// Hlasitost typických situací ze záznamu (čisté funkce, testy v Node).
// Plynulé zvuky (motor, město) měří medián půlsekundových úseků, krátké události (náraz,
// klakson, hlášení, odměna) nejhlasitější úsek 0,4 s. Výsledek je v dB plné úrovně.

export function rmsDb(pcm, from, to) {
  let sum = 0;
  const a = Math.max(0, Math.floor(from)),
    b = Math.min(pcm.length, Math.floor(to));
  for (let i = a; i < b; i++) sum += pcm[i] * pcm[i];
  return b > a ? 10 * Math.log10(sum / (b - a) + 1e-12) : -120;
}

export function situationLevel(pcm, rate, start, end, kind) {
  const window = Math.round((kind === 'udalost' ? 0.4 : 0.5) * rate);
  const step = Math.round(0.1 * rate);
  const levels = [];
  for (let i = start * rate; i + window <= end * rate; i += kind === 'udalost' ? step : window)
    levels.push(rmsDb(pcm, i, i + window));
  if (!levels.length) return -120;
  if (kind === 'udalost') return Math.max(...levels);
  levels.sort((x, y) => x - y);
  return levels[Math.floor(levels.length / 2)];
}

// Odchylky od cílové tabulky vůči referenční situaci (vlastní auto = 0 dB).
export function balanceReport(levels, targets, reference = 'vlastni-auto') {
  const base = levels[reference];
  return Object.fromEntries(
    Object.entries(targets).map(([name, target]) => {
      const relative = levels[name] - base;
      return [
        name,
        { relative: Math.round(relative * 10) / 10, target, off: Math.round((relative - target) * 10) / 10 },
      ];
    }),
  );
}
