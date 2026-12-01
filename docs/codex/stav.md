# Stav prací

- **Rozpracovaná etapa:** [E104 · Skutečné polohy lamp veřejného osvětlení v Plzni](E104.md)
- **Větev:** `etapa/E104` (výchozí revize `1448ce9`)

## Hotové kroky

- [x] Audit stávajících lamp a analýza otevřeného souboru `svetelnamista.DGN` (24 546 bodů, 23 764 stojících sloupů `LA`/`LAPR`/`LATAB`, přesnost převodu S-JTSK → herní souřadnice 0,66 m medián vůči OSM).
- [x] Založení větve `etapa/E104` a zadání `docs/codex/E104.md`.

## Zbývající kroky

- [ ] Krok 1: Výchozí snímky před změnou (náměstí Republiky, sady Pětatřicátníků, silnice k Rokycanům).
- [ ] Krok 2: Sestavovací nástroj `tools/build_lamp_survey.py` (čtení DGN + S-JTSK + sloučení s OSM), Python testy `tests/test_lamp_survey.py`, kandidátní ověření a převzetí `public/data/lamp-survey.json`.
- [ ] Krok 3: Herní logika v `src/world/world.js`, `src/world/lamps.js`, `src/data.js` a testy `tests/street-lamps.test.js`.
- [ ] Krok 4: E2E testy, rozpočty, otisky dlaždic, licence (`README.md`, `src/game/about-text.js`) a snímky po změně.
- [ ] Krok 5: Protokol `docs/E104.md`, PR, CI (`rychle` + `prohlizec`) a sloučení do `main`.

## Otevřené otázky

- Žádné.

## Poslední testy

- Zatím nespouštěny na větvi `etapa/E104`.
