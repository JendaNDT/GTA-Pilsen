# Stav etap

## Rozpracovaná etapa: E125 · Letecký podklad (ortofoto) na 2D mapě

- **Větev:** `etapa/E125` (z `main` v revizi `186b856` po sloučení E124)
- **Zadání:** [E125.md](E125.md) · [plán 2D mapy](../plan-2d-mapa.md)

### Kroky
- [x] Krok 1: Výběr viditelných bloků ortofota a paměťová mezipaměť (`src/game/map-aerial.js`, `tests/map-aerial.test.js`)
- [x] Krok 2: Vykreslení leteckého podkladu a posílení kontrastu (`src/game/map-drawing.js`)
- [x] Krok 3: Přepínač Mapa / Letecky, ukládání `mapStyle` a diagnostika (`save-data.js`, `save-snapshot.js`, `game-setup.js`, `game.js`, `area-map.js`, `index.html`, `src/style.css`)
- [ ] Krok 4: Úklid paměti a zrušení požadavků při zavření a posunu mapy (`map-aerial.js`, `area-map.js`)
- [ ] Krok 5: Testy v Node a WebGPU (včetně výpadku sítě a `?mapaOrtofoto=0`), snímky, měření, protokol `docs/E125.md` a README

### Otevřené otázky
- Žádné.

### Poslední výsledky testů
- Krok 3: `tests/map-aerial.test.js`, `tests/save-data.test.js`, `tests/save-snapshot.test.js`, `npm run lint`, `node tools/code_metrics.mjs`, `npm run build` – vše prošlo.
