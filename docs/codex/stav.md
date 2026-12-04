# Stav etapy E126

- **Větev:** `etapa/E126` (odbočeno z `main` revize `3b7a7ba`)
- **Zadání:** [docs/codex/E126.md](E126.md)
- **Hotové kroky:**
  1. Chodníky u tramvajového pásu (Slovanská): v `src/world/sidewalk-sides.js` zohledněn tramvajový posun přes 64m mřížku kolejí a klasifikace přilehlosti podle většiny pokryté délky. Ověřeno v Node (`sidewalk-sides.test.js` 13/13, `npm test` 721/721) i ve WebGPU (`image-quality.spec.js` Slovanská prošla; Koterovská v `ground-detail.spec.js` má oba chodníky za trávníkem 3–5 m, spadá do E127).
- **Zbývající kroky:**
  2. Zvuk `this.lastEffect` a pojistky `shift.js` / `_updateWanted`
  3. Přechody pauzy, mapy, rychlého přesunu a miniher (`main.js`, `map-fast-travel.js`, `area-map.js`, `target-practice.js`)
  4. Dotykové ovládání, tunel a vrtulník (`input.js`, `save-snapshot.js`, `game.js`)
  5. Celkové ověření, snímky a protokol `docs/E126.md`
- **Otevřené otázky:** žádné
- **Poslední testy:** `npm test` 721/721, `npm run lint`, `npm run format:check`, `npm run build`, WebGPU `image-quality.spec.js` Slovanská prošla.
