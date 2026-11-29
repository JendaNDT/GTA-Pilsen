# Výchozí měření kódu pro E87

Výpis byl vytvořen z revize auditu `3d79342da33f49aab657da8e5a4b0ed23c3c93a2`.
Nástroj čte zdrojové soubory jako JavaScript. U dvaceti nejdelších funkcí
a dvaceti funkcí s nejvíce větvemi uvádí soubor a první řádek.
[Úplný výpis](vychozi-metriky.json)

| Ukazatel | Audit a plán | Nástroj E87 |
| --- | ---: | ---: |
| Řádky v `game.js` | 1 464 | 1 464 |
| Řádky v `world.js` | 2 381 | 2 381 |
| Řádky v `chunks.js` | 2 230 | 2 230 |
| Řádky funkce `boot()` | 390 | 390 |
| Funkce delší než 100 řádků | 32 | 32 |
| Funkce s více než 50 větvemi | 27 | 27 |
| Pomocné funkce `clamp` | 15 | 14 |
| Ošetření textu pro HTML | 3 | 3 |
| Volání `Math.random()` v herním kódu | 41 | 45 |
| Testy a nástroje s přepisem `Math.random` | 13 | 13 |
| Rychlé testy s vlastní funkcí `matchMedia` | 24 | 25 |
| Velikost `docs/codex/stav.md` | 223 kB | 222 970 B |

- V počtu `clamp` je 13 místních funkcí a alias `THREE.MathUtils.clamp`.
  Dvě další definice pod samostatným názvem `clamp01` jsou ve výpisu zvlášť.
- Na 41 řádcích s náhodou je celkem 45 volání. Výpis počítá i další volání na
  témže řádku.
- Výpis zahrnuje i `tests/terrain-detail.test.js`, kde je přiřazení
  `globalThis.matchMedia=…` bez mezer.
- Počet větví zahrnuje `if`, cykly, ternární a logické operátory, `catch` a
  `case`. Započítávají se i větve ve vnořených obsluhách. Po přičtení základní
  cesty vychází u `boot()` 117 a u `ChunkManager.update()` 111 jako v auditu.

Pro srovnání s pracovní verzí spusť z kořene repozitáře `node tools/code_metrics.mjs`.
Pro zopakování původního výpisu můžeš použít archiv zdrojů z auditu.

```sh
npm ci
zaklad="$(mktemp -d)"
git archive 3d79342 src tests tools docs/codex/stav.md | tar -xf - -C "$zaklad"
node tools/code_metrics.mjs "$zaklad"
```

[Audit](../audit-2026-11-28.md) · [Plán refaktorizace](../plan-refaktorizace-po-auditu.md)
