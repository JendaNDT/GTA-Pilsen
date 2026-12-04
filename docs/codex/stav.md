# Stav etapy E126

- **Větev:** `etapa/E126` (odbočeno z `main` revize `3b7a7ba`)
- **Zadání:** [docs/codex/E126.md](E126.md)
- **Hotové kroky:**
  1. Chodníky u tramvajového pásu (Slovanská): `src/world/sidewalk-sides.js` + `tests/sidewalk-sides.test.js` (`99b0ad4`, WebGPU Slovanská prošla).
  2. Zvuk `this.lastEffect` a pojistky `shift.js` / `_updateWanted`: `src/game/audio.js`, `src/game/shift.js`, `src/game/game.js` (`512001f`, WebGPU `sound-lab.spec.js` E97 & E98 2/2).
  3. Přechody pauzy, mapy, rychlého přesunu a miniher: rychlý přesun z pauzové mapy rovnou obnoví živou 3D hru s viditelným toastem, hlášky nad `#bigmap` (`#map-notice`), potvrzení pro vypůjčené elektrokolo (`hasActiveBike`), zakázání `#btn-map`/`#btn-jobs`/`#btn-here-now`/`#btn-photo` v pauze během bowlingu a terčů (`phone-location.js` respektuje `canUse`), sjednocení `Esc`/`P` v terčích na pauzu se zachováním série.
- **Zbývající kroky:**
  4. Dotykové ovládání, tunel a vrtulník (`input.js`, `save-snapshot.js`, `game.js`)
  5. Celkové ověření, snímky a protokol `docs/E126.md`
- **Otevřené otázky:** žádné
- **Poslední testy:** `map-fast-travel.test.js` + `player-state.test.js` + `e126-guards.test.js` 25/25, `lint`, `format:check`, `build`, WebGPU `area-map-e124` (E126), `player-state` (bowling & terče), `target-practice` (myš) prošly.
