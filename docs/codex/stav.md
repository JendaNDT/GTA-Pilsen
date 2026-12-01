# Stav prací

- **Rozpracovaná etapa:** [E105 · Nástěnné a převěsné lampy veřejného osvětlení v Plzni](E105.md)
- **Větev:** `etapa/E105`

## Hotové kroky

- Krok 1 (rozpracováno): založeno zadání `docs/codex/E105.md`, analýza 471 `LAO` a 110 `LAP` v `svetelnamista.DGN` proti budovám a mostovkám, pořizují se snímky před změnou.

## Zbývající kroky

- Krok 1: uložit noční snímky před změnou (`Bezručova`, `Koterovská`).
- Krok 2: rozšířit `tools/build_lamp_survey.py` o `wallLamps` a `wireLamps`, doplnit testy a sestavit `public/data/lamp-survey.json`.
- Krok 3: výpočet fasádních/podhledových/převěsných lamp v `lamps.js`, jednotný shader `aPart`/`aSpan` v `tile-lamps.js`, vyloučení z pozemních kolizí.
- Krok 4: testy, rozpočty vykreslování, otisky dlaždic a snímky po změně.
- Krok 5: protokol `docs/E105.md`, `README.md`, uzavření stavu a PR.
