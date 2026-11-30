# Stav etap

## E96 · Zvuková zkušebna a jízda autem z nahrávek

Zadání: [E96](E96.md). Plán: [skutečné zvuky](../plan-zvuky.md). Větev `ccr-e469532a-isx89y`.

- Hotovo: zadání a plán zvuků. Klíč API Freesoundu je uložený v síťové bráně prostředí.
- Hotovo, krok 1: `tools/zvuky/zaznam_jizdy.mjs` nahraje 20 s jízdy (rozjezd přes 5 stupňů,
  brzdění, smyk) a změří `GameAudio.update()`. Vykreslování stojí, simulace dohání skutečný čas
  po krocích 1/60 s. Výchozí stav, nízká předvolba, Chromium bez GPU: 1 200 volání, průměr
  0,031 ms, p95 0,2 ms, max 1,3 ms (hodiny stránky mají krok 0,1 ms). Spektrogram:
  [`e96-spektrogram-pred.jpg`](../obraz/e96-spektrogram-pred.jpg).
- Zbývá: kroky 2–9.
- Postřeh: auto drží omezovač 6 200 ot./min dlouho a pokles při řazení je malý (6 200 → 5 850).
  Zvuk to věrně ukáže. Fyziku tato etapa nemění.
- Poslední testy: `npm run lint`, `npm run format:check`.

Uzavřené etapy jsou v [historii](historie.md).
