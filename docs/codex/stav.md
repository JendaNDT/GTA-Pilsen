# Stav etap

## Rozpracovaná etapa: E124 · Rychlý přesun na objevená místa

- **Větev:** `etapa/E124` (z `main` v revizi `ed599f1` po sloučení E123)
- **Zadání:** [E124.md](E124.md) · [plán 2D mapy](../plan-2d-mapa.md)

### Kroky
- [x] Krok 1: Čistá pravidla rychlého přesunu (`src/game/map-fast-travel.js`, `tests/map-fast-travel.test.js`)
- [x] Krok 2: Společný výběr bezpečného pěšího bodu (`phone-location.js`, ověření všech 53 památek, 3 aktivit a garáže)
- [ ] Krok 3: Provedení přesunu, příprava okolí a uložení (`map-fast-travel.js`, `game.js`)
- [ ] Krok 4: Rozhraní na počítači, telefonu a ovladači (`index.html`, `src/style.css`, `area-map.js`)
- [ ] Krok 5: Testy v Node a WebGPU, snímky, protokol `docs/E124.md` a README

### Otevřené otázky
- Žádné.

### Poslední výsledky testů
- Krok 2: 6/6 testů (`map-fast-travel`, `phone-location`, včetně všech 53 památek nad daty světa), `npm run lint`, `npm run build` – vše prošlo.
