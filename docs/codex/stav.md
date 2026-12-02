# Stav prací

Rozpracovaná etapa: [E110 · Chodníky podle mapy bez zdvojení](E110.md) · [plán](../plan-povrch-zeme.md),
staví na E109 (pull request JendaNDT/GTA-Pilsen#51 čeká na kontroly).

## Kroky

1. Výběr míst a snímky před změnou: `tools/sidewalk-views.json`, šest ulic ze země a z 30 m
   (u obrubníku Veleslavínova a Havlíčkova, za trávou Habrmannova a Kyjevská, bez chodníku
   Karlovarská a Sokolovská). Snímky v `docs/E110/pred`. Hotovo.
2. `src/world/sidewalk-sides.js` a `tests/sidewalk-sides.test.js`. Stavba 80–140 ms. Hotovo.
3. Šířky stran v řezech, fyzice, chůzi a textuře země; jen obrubník; pohlcené pěšiny;
   `?chodnikyMapa=0`. Hotovo, testy v Node.
4. Prohlížečové zkoušky (chodci, kolize, fyzika, rozpočet, otisky). Zbývá.
5. Snímky po, statistika, protokol, PR po sloučení E109. Zbývá.

## Statistika stran (km)

Dosavadní chodník 1 330, bez chodníku 135, u obrubníku 108, za trávou 311.

## Poslední testy

- `npm test`: 627 prošlo.
