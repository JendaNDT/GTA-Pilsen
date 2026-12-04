# Stav etapy E126

- **Větev:** `etapa/E126` (odbočeno z `main` revize `3b7a7ba`)
- **Zadání:** [docs/codex/E126.md](E126.md)
- **Hotové kroky:**
  1. Chodníky u tramvajového pásu (Slovanská): `src/world/sidewalk-sides.js` + `tests/sidewalk-sides.test.js` (`99b0ad4`, WebGPU Slovanská prošla).
  2. Zvuk `this.lastEffect` a pojistky `shift.js` / `_updateWanted`: obnoven zápis `this.lastEffect = clip.name ?? kind` v `src/game/audio.js`, přidána ochrana `v.stops?.[v.stopIndex]` v `src/game/shift.js` a rozšířeno zatýkání v `src/game/game.js` na `'bike'` a stojící `'transit'`. Ověřeno v Node (`shifts.test.js`, `e126-guards.test.js`) i ve WebGPU (`sound-lab.spec.js` E97 a E98 2/2 prošly).
- **Zbývající kroky:**
  3. Přechody pauzy, mapy, rychlého přesunu a miniher (`main.js`, `map-fast-travel.js`, `area-map.js`, `target-practice.js`)
  4. Dotykové ovládání, tunel a vrtulník (`input.js`, `save-snapshot.js`, `game.js`)
  5. Celkové ověření, snímky a protokol `docs/E126.md`
- **Otevřené otázky:** žádné
- **Poslední testy:** `shifts.test.js` + `e126-guards.test.js` 9/9, `lint`, `format:check`, `build`, WebGPU `sound-lab.spec.js` E97 & E98 2/2.
