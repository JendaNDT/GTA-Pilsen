# Stav etap

## E96 · Zvuková zkušebna a jízda autem z nahrávek

Zadání: [E96](E96.md). Plán: [skutečné zvuky](../plan-zvuky.md). Protokol: [E96](../E96.md).
Větev `ccr-e469532a-isx89y`.

- Hotovo: kroky 1–9 (záznam a měření, stahování s kontrolou licence, kandidáti, sestavení
  balíků, zkušebna, motor z nahrávek, kola a pískání, volba v nastavení a záloha, protokol).
- Čeká na autora: výběr nahrávek ve zkušebně (`?zvuky`, „Zkopírovat výběr“). Podle výběru
  upravit `tools/zvuky/balicky.json`, spustit `python3 tools/zvuky/sestav_zvuky.py --prevzit`
  a teprve potom etapu uzavřít a přesunout do historie.
- Otevřené: sporťák nemá vlastní sadu, vítr nemá nahrávku (viz protokol).
- Klíč API Freesoundu je uložený v síťové bráně cloudového prostředí. Lokálně:
  proměnná `FREESOUND_KLIC`.
- Poslední testy (30. 11. 2026): lint, format:check, `npm test` 541/541, `npm run test:python`,
  `npm run build`, ve WebGL 2 `@zaklad` (včetně otisku simulace), `sound-lab.spec.js`
  a `sound.spec.js`: 15/15 prošlo.

Uzavřené etapy jsou v [historii](historie.md).
