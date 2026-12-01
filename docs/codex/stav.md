# Stav etapy E101

- **Etapa:** [E101 · Stromy a zeleň v bohatším malovaném stylu](E101.md) · [protokol](../E101.md)
- **Plán:** [Vzhled a atmosféra (E101–E103)](../plan-vzhled-a-atmosfera.md)
- **Větev:** `etapa/E101` (od `e770e6f`)

## Kroky

- [x] 1. Výchozí snímky a měření před změnou, commit plánu a zadání
- [x] 2. Nové malované modely stromů (`src/world/tree-models.js`) a jednotkové testy
- [x] 3. Shader listoví, protisvětlo, vrstvený vítr a přepínač v nastavení + uložení
- [x] 4. Atlas vzdálených stromů (`tools/build_impostors.mjs`, `stromy.png`, `graphics-manifest.json`)
- [x] 5. Ověření ve WebGPU i WebGL 2, snímky po změně, rozpočet a otisk dlaždic
- [x] 6. Protokol `docs/E101.md`, aktualizace `README.md`, `docs/fyzika-a-grafika.md` a otevření PR

## Otevřené otázky

Čeká na prohlédnutí autorem, úspěch kontrol `rychle` a `prohlizec` na GitHubu a sloučení do `main`.
Po sloučení se shrnutí přesune do [historie](historie.md).

## Poslední testy

- `npm run lint` – 0 varování
- `npm run format:check` – prošlo
- `node tools/code_metrics.mjs` – prošlo
- `npm test` – 569/569 prošlo
- `npm run build` – prošlo
- `tests/e2e/vegetation.spec.js` (WebGL 2 i WebGPU) – 4/4 prošlo (0 chyb shaderů)
- `tests/e2e/budget.spec.js` (WebGPU, `ultra` / `high` / `medium` / `low`) – 4/4 (12/12 pohledů) prošlo bez změny limitů
- `tests/e2e/otisk-dlazdic.spec.js` (`low` i `high`) – 2/2 prošlo
- `tests/e2e/otisk-simulace.spec.js` – 2/2 prošlo
