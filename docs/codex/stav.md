# Stav prací

Rozpracovaná etapa: [E113 · Stromy podle výškového modelu a leteckého snímku](E113.md).
Větev `claude/trusting-newton-m1jcqw` (místně `e113-mistni`), výchozí revize `c946014`.

## Hotovo

1. Zadání E113 (na žádost autora 2. 12. 2026), pohledy [tools/tree-views.json](../../tools/tree-views.json)
   a snímky před změnou v `docs/E113/pred` (vysoká předvolba).

## Zbývá

2. `tools/fetch_canopy.py` a `tools/build_canopy_trees.py` s testy, kandidát v `data-raw/kandidat/`.
3. Vrstva ve hře, přepínač `?stromy=puvodni`, testy v Node.
4. Rozpočet, prohlížečové zkoušky, snímky po, měření GPU na MacBooku, protokol, historie, PR.

## Otevřené otázky

- Žádné. Služba DMP OK (`ags.cuzk.cz/arcgis2/rest/services/dmp`) odpovídá, blok 1 km² v kroku
  1 m se stáhne za 8 s.
