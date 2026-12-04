# Stav etap

## Rozpracovaná etapa: E121 · Bohatá karta místa a náhled trasy na 2D mapě

- **Větev:** `etapa/E121` (z `etapa/E120` v revizi `0aa91fd`; čeká se na sloučení PR #64 do `main`)
- **Zadání:** [E121.md](E121.md) · [plán 2D mapy](../plan-2d-mapa.md)

### Kroky
- [x] Krok 1: Čistý popis místa (`src/game/map-card.js`, `tests/map-card.test.js`)
- [x] Krok 2: Odhad a náhled trasy (`src/game/map-route-preview.js`, `tests/map-route-preview.test.js`)
- [x] Krok 3: Napojení karty, postupu památek a náhledu trasy do `area-map.js` a `map-drawing.js`
- [ ] Krok 4: Rozložení a styl karty na počítači, telefonu a ovladači (`index.html`, `src/style.css`)
- [ ] Krok 5: Testy, měření, snímky, protokol `docs/E121.md` a README

### Otevřené otázky
- Žádné.

### Poslední výsledky testů
- Krok 3: 10/10 testů (`map-card`, `map-route-preview`, `map-icons`, `map-targets`), eslint, `npm run build` – vše prošlo.
