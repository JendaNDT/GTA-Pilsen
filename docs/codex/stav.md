# Stav prací

Rozpracovaná etapa: [E112 · Zeleň a zpevněné plochy ve městě podle leteckého snímku](E112.md) · [plán](../plan-povrch-zeme.md).

## Odchylka od zadání (rozhodnutí autora 2. 12. 2026)

Bloky ortofota ve hře obsahovaly jen pole, louky, trávníky a křoviny, zástavba byla neutrálně šedá.
Autor zvolil rozšířit ortofoto o zástavbu (obytné, obchodní, průmyslové plochy, staveniště) a podklad
bez mapové plochy. `tools/build_orthophoto.py` je ponechá; stahuje se 158 listů ČÚZK (asi 9,5 GB,
`--jobs 16`), kandidát v `data-raw/kandidat/orthophoto`.

## Kroky

1. Výběr míst a snímky před změnou: `tools/green-views.json` (Božkov, Lochotín, průmysl, dvůr v centru,
   z vrtulníku a ze země), snímky `docs/E112/pred`. Hotovo.
2. `src/world/ground-cover.js`, `tests/ground-cover.test.js`, výřezy `tests/golden/zelen-*.rgba` (400 B). Hotovo.
3. Napojení: maska v mezipaměti `Orthophoto`, kreslení v `drawGround`, kód 1 v masce detailu, tráva
   0,35 × zeleň, `?zelen=0`. Hotovo, testy v Node.
4. Ortofoto se zástavbou: stahování běží. Pak porovnání, převzetí, `graphics-manifest.json`. Zbývá.
5. Prohlížečové zkoušky, rozpočet, otisky, snímky po, měření, protokol, PR. Zbývá.

## Poslední testy

- `npm test`: 636 prošlo. `test_orthophoto_build`, `test_orthophoto_fetch`: prošly.
