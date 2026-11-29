# Přednost protijedoucí linky 20 na Americké

Oprava navazuje na revizi E86 `803325e`. Zkouška používá stávající silniční síť
a jízdní řád PMDP ve hře. Pozorovatel stojí u Klatovské v pondělí 9. listopadu
2026 v 7.30. Počasí je jasné, kvalita vysoká a semínko provozu je `20261118`.

## Co se dělo

Po přibližně 16 sekundách se malé osobní auto pustilo vlevo z Americké do
Jungmannovy. Protijedoucí spoj linky 20 (v jízdním řádu `687260`) už byl u
křižovatky. Jeho řidič zabrzdil před částečně odbočeným autem. Auto zase čekalo
na autobus. Dvojice stála i na zelenou a za ní se hromadila fronta. Nejdelší
stání osobního auta při původním desetiminutovém pozorování mělo 316,5 sekundy.

Při rozhodování o levém odbočení teď řidič počítá i s karoserií a rychlostí
protijedoucích vozů MHD. Do oblouku najede, až má místo. Ve stejném průběhu
zůstalo osobní auto před začátkem oblouku a autobus projel. Auto potom vjelo
do Jungmannovy a v čase 25,5 sekundy už bylo více než 6 m za vjezdem.

## Ověření

- Prošlo všech 459 testů JavaScriptu a produkční sestavení.
- Nová zkouška sleduje zastavení auta před obloukem a následný průjezd obou
  účastníků v pořadí autobus, auto. Při spuštění proti původnímu sestavení
  ve WebGPU selhala. Vůz 20 ani osobní auto do 40. sekundy neprojely.
- Po opravě ve WebGL 2 i WebGPU prošla. V obou režimech prošly také dva
  stávající případy přednosti při odbočování a minutový otisk simulace ze vzoru E86.

### Deset minut na Klatovské

Výpisy z WebGL 2 a WebGPU byly shodné před opravou i po ní. Zkouška sleduje
osobní auta s aktivní fyzikou v okolí pozorovatele. Po opravě scénář v obou
režimech splnil všechny původní kontroly.

| Měření | E86 | Po opravě |
| --- | ---: | ---: |
| Nejdelší stání auta v celém pozorování | 316,5 s (Americká) | 64 s (Husova) |
| Záznamy při 120 sekundách stání na Americké | 2 | 0 |
| Zjištěná vyjetí z vozovky v celém pozorování | 1 | 0 |
| Nejvyšší počet aut s fyzikou | 40 | 40 |

Auta se pohybovala v každé minutě. Dříve zaznamenané vyjetí ze silnice v sadech
Pětatřicátníků se v novém průběhu neobjevilo. Je to výsledek jednoho scénáře
s konkrétním semínkem.

## Výkon

Párové měření nástrojem `tools/measure_map.mjs` běželo v Chromiu ve WebGPU
na Apple Metal při 1920 × 1080 a semínku 1729. Časy udávají 95. percentil
v milisekundách.

| Scénář | FPS před → po | Logika | Fyzika | Příprava obrazu | GPU |
| --- | ---: | ---: | ---: | ---: | ---: |
| Jízda, nízká předvolba | 59,2 → 59,0 | 0,8 → 0,8 | 1,2 → 1,0 | 2,6 → 2,6 | 9,11 → 9,11 |
| Let, nízká předvolba | 60,0 → 60,0 | 0,3 → 0,3 | 0,5 → 0,5 | 2,0 → 2,2 | 6,82 → 6,88 |
| Ranní špička, vysoká předvolba | 59,8 → 59,8 | 1,0 → 1,0 | 2,4 → 2,4 | 7,3 → 7,7 | 13,96 → 15,20 |

Jízda i let se na nízké předvolbě v obou verzích vešly do všech čtyř rozpočtů.
Ve špičce se v obou měřeních vešla logika a fyzika do rozpočtu. Příprava
obrazu a GPU v obou měřeních rozpočet překročily. V obou verzích bylo aktivních
nejvýše 40 aut s fyzikou. Současně se jich pohybovalo nejvýše 34 před opravou
a 37 po ní.

## Snímky

Stejný pohled na Americkou s odbočkou do Jungmannovy po 160 sekundách
simulace ve WebGPU. Před opravou jsou autobus a osobní auto uprostřed
křižovatky. Po opravě je průjezd volný.

| Před opravou | Po opravě |
| --- | --- |
| ![Autobus a osobní auto zablokované v Americké](oprava-kolony-americka/pred.jpg) | ![Uvolněná křižovatka Americké a Jungmannovy](oprava-kolony-americka/po.jpg) |
