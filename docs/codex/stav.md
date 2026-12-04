# Stav etapy E126

- **Větev:** `etapa/E126` (odbočeno z `main` revize `3b7a7ba`)
- **Zadání:** [docs/codex/E126.md](E126.md)
- **Hotové kroky:**
  1. Chodníky u tramvajového pásu (Slovanská): `src/world/sidewalk-sides.js` + `tests/sidewalk-sides.test.js` (`99b0ad4`, WebGPU Slovanská prošla).
  2. Zvuk `this.lastEffect` a pojistky `shift.js` / `_updateWanted`: `src/game/audio.js`, `src/game/shift.js`, `src/game/game.js` (`512001f`, WebGPU `sound-lab.spec.js` E97 & E98 2/2).
  3. Přechody pauzy, mapy, rychlého přesunu a miniher (`def5810`, WebGPU `area-map-e124`, `player-state`, `target-practice` prošly).
  4. Dotykové ovládání, tunel a vrtulník: sledování `touch.identifier` (`createHoldTracker`) a `input.resetTouch()` v `src/game/input.js` volané při pauze, mapě, fotorežimu a vstupech do miniher; výstupní `yaw` u portálů v `src/world/tunnels.js` a bezpečné uložení/obnovení auta mimo tunel v `src/game/save-snapshot.js` a `src/game/game-setup.js`; bezpečný nouzový výstup (`_exitHeli` včetně kolizí, vody a uložení) a vyproštění (`_recoverHeli` přes `R`) pro vrtulník u země v `src/game/game.js`.
- **Zbývající kroky:**
  5. Celkové ověření, snímky Slovanské před/po a protokol `docs/E126.md`
- **Otevřené otázky:** žádné
- **Poslední testy:** `e126-guards.test.js` + `save-snapshot.test.js` 6/6, `lint`, `format:check`, `code_metrics.mjs`, `build`, WebGPU `e126-controls-heli.spec.js` 2/2 prošly.
