# Stav etap

## Rozpracovaná etapa: E122 · Objevování území, postup po obcích a tlačítko „Překvap mě“

- **Větev:** `etapa/E122` (z `main` v revizi `df50fdb` po sloučení E121)
- **Zadání:** [E122.md](E122.md) · [plán 2D mapy](../plan-2d-mapa.md)

### Kroky
- [x] Krok 1: Datový model mřížky prozkoumanosti a ukládání (`src/game/map-exploration.js`, `tests/map-exploration.test.js`)
- [x] Krok 2: Výběr objevitelských cílů (`nearestUnfoundLandmark`, `pickSurpriseTarget`)
- [x] Krok 3: Průběžné zaznamenávání za běhu a ukládání (`map-layers.js`, `save-data.js`, `save-snapshot.js`, `game-setup.js`, `game.js`)
- [x] Krok 4: Vykreslení vrstvy Prozkoumanost a tlačítka na 2D mapě (`map-drawing.js`, `area-map.js`, `index.html`, `src/style.css`)
- [ ] Krok 5: Testy, měření, snímky, protokol `docs/E122.md` a README

### Otevřené otázky
- Žádné (použita výchozí volba jemného ztmavení neprozkoumaných míst z `docs/plan-2d-mapa.md`).

### Poslední výsledky testů
- Krok 4: 15/15 testů (`map-card`, `map-exploration`, `map-layers`, `map-route-preview`), `npm run lint`, `node tools/code_metrics.mjs` i `npm run build` – vše prošlo.
