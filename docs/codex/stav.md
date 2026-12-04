# Stav etap

## Rozpracovaná etapa: E123 · Živá MHD všech linek PMDP a policejní hlídky při pronásledování

- **Větev:** `etapa/E123` (z `main` v revizi `3b379e7` po sloučení E122)
- **Zadání:** [E123.md](E123.md) · [plán 2D mapy](../plan-2d-mapa.md)

### Kroky
- [x] Krok 1: Čistý přehled živých vozů MHD a policejních hlídek (`src/game/map-live.js`, `tests/map-live.test.js`)
- [x] Krok 2: Vykreslení všech vozů MHD, trasy vybraného spoje a hlídek (`map-icons.js`, `map-drawing.js`)
- [x] Krok 3: Kliknutí na spoj MHD, karta spoje a akce „Navigovat k příští zastávce“ (`map-targets.js`, `map-card.js`, `area-map.js`)
- [x] Krok 4: Pruh aktivního pátrání v hlavičce, legenda, telefon a ovladač (`area-map.js`, `index.html`, `src/style.css`)
- [ ] Krok 5: Testy v Node a WebGPU, měření výkonu ve špičce, snímky, protokol `docs/E123.md` a README

### Otevřené otázky
- Žádné.

### Poslední výsledky testů
- Krok 4: 11/11 testů (`map-live`, `map-targets`, `map-card`), `npm run lint`, `node tools/code_metrics.mjs` i `npm run build` – vše prošlo.
