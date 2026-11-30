# Stav etap

## E100 · Zvuky rozhraní, vyvážení hlasitostí a hlasitost po skupinách

Zadání: [E100](E100.md). Plán: [skutečné zvuky](../plan-zvuky.md). Protokol: [E100](../E100.md).
Větev `ccr-e469532a-isx89y` založená znovu od `main` po sloučení E99 (`8d5853b`). Na Pages je
E98, E99 zatím ne.

- Hotovo: kroky 1–6. Měření osmi situací, cílová tabulka, skupiny hlasitosti s vyvážením
  (všechny situace do 1 dB od cíle), pět posuvníků v nastavení s uložením, balík `rozhrani`
  (54 kB), zkušebna (artefakt, verze 6), protokol, uzavření plánu zvuků.
- Zbývá: poslech a schválení autorem, potom pull request, kontroly `rychle` a `prohlizec`
  a sloučení. Zveřejnění na Pages jen po výslovném souhlasu autora.
- Otevřené otázky: kliknutí v nabídkách (zvuk je v nabídce uspaný), návrh v protokolu.
- Poslední testy: `npm test` 566/566, `npm run test:python` prošlo, lint, format, build bez
  chyb. WebGL 2: `@zaklad`, zvuk a zkušebna 19/19.

Uzavřené etapy jsou v [historii](historie.md).
