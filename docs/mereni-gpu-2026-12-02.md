# Měření grafické karty po E109 a E110 (2. 12. 2026)

Doplňuje protokoly [E109](E109.md) a [E110](E110.md), které měřily jen softwarové WebGPU v cloudu.
Plán povrchu země ([rizika](plan-povrch-zeme.md#rizika)) počítal s tím, že se měření grafické
karty pořídí později na stroji autora.

## Podmínky

- MacBook Air s čipem **Apple M4**, macOS 27.2.1, **Google Chrome 158.0.8127.89**, WebGPU.
- Tři sestavení hry z revizí `5bc6c40` (před E109), `0286ea4` (po E109) a `3d3f757` (po E110).
- Pohledy z [ground-views.json](../tools/ground-views.json) a [sidewalk-views.json](../tools/sidewalk-views.json),
  1280 × 720 bodů, předvolba **vysoká**, 17. 6. 2026 v 10:00, `seed=1729`, jasno.
- Čas je doba práce grafické karty na jednom vykreslení pohledu mezi dvěma časovými značkami ve
  frontě (stejně jako `frame-profiler.js` ve hře), medián 50 vykreslení po 10 zahřívacích,
  průměr dvou kol se střídáním pořadí verzí. Obnovovací frekvence displeje čas neovlivní.
- Nástroj: [tools/measure_views_gpu.mjs](../tools/measure_views_gpu.mjs). Rozlišení časových
  značek v Chromu je asi 0,07 ms.

## Výsledky

| Pohled | Před E109 | Po E109 | Rozdíl E109 | Po E110 | Rozdíl E110 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Pěšina ve Smetanových sadech | 11,93 ms | 12,29 ms | +3,0 % | 12,03 ms | −2,1 % |
| Lesní pěšina v údolí Klabavy | 2,59 ms | 2,62 ms | +1,3 % | 2,46 ms | −6,3 % |
| Mlatová cesta v Lochotínském parku | 7,01 ms | 7,08 ms | +0,9 % | 6,82 ms | −3,7 % |
| Veleslavínova ze země | 11,83 ms | 11,83 ms | 0,0 % | 11,86 ms | +0,3 % |
| Habrmannova ze země | 11,01 ms | 11,04 ms | +0,3 % | 11,01 ms | −0,3 % |

Jednotlivá kola se liší nejvýš o 0,8 ms u Lochotínského parku, jinak o 0,2 ms a méně. Rozdíly
pod 3 % jsou proto na hranici přesnosti měření.

## Závěr

- **E109:** ve Smetanových sadech +3,0 % a v údolí Klabavy +1,3 %. Cíl zadání (nejvýš +3 %) je
  splněný, v sadech přesně na mezi. Softwarové WebGPU v cloudu ukázalo +1,1 % a +0,3 %.
  Lochotínský park, kde cloud ukázal +6,5 %, má na grafické kartě jen +0,9 %. Softwarové
  vykreslování nové části shaderu nadhodnocovalo.
- **E110** grafickou kartu nezatěžuje. Ubylo zdvojených ploch, změny jsou v rozptylu měření.
- Všechny pohledy se na vysoké předvolbě vejdou do rozpočtu grafické karty 12 ms z
  [AGENTS.md](../AGENTS.md), nejnáročnější jsou Smetanovy sady s 12,0–12,3 ms.
- Souhrnná mez plánu (nejvýš +10 % proti stavu před E106) změřená není, protože sestavení před
  E106 se neměřilo. Lze ji doměřit stejným nástrojem.
