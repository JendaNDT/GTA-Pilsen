# Stav prací

Rozpracovaná etapa: [E111 · Hustší a přirozenější tráva](E111.md). Větev `claude/trusting-newton-m1jcqw`
(místně `e111-mistni`, navazuje na E112 v PR #54).

## Hotovo

1. Pohledy [tools/grass-views.json](../../tools/grass-views.json) (Smetanovy sady, louka v údolí Klabavy,
   trávník na Lochotíně; z výšky chodce a ze 3 m) a snímky před změnou v `docs/E111/pred`
   (vysoká předvolba). Výchozí stav: 1 trs na 5,2 m² na louce, tmavé trsy na světlé zemi.
   Měření v Node (`grassPatch`, 294 buněk kolem tří míst): medián 0,21 ms, 90 % 0,50 ms na buňku
   se 49 místy.

## Zbývá

2. Rychlé generování buňky a testy, měření v Node.
3. Blízký prstenec, tři tvary, barva paty, normály, přepínač `?trava=puvodni`.
4. Rozpočet, prohlížečové zkoušky, snímky po, měření GPU na MacBooku, protokol, historie, PR.

## Otevřené otázky

- Žádné.
