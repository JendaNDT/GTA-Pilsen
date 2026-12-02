# Plán: povrch země (E106–E112)

Vznikl 1. 12. 2026 z rozboru vykreslování povrchu země nad revizí `93db166` (po E105). Týká se
chodníků, náměstí, pěšin, trávníků a přírodních ploch. Silnice jsou v dobrém stavu, kromě
napojení na chodníky je plán nemění.

## Výchozí stav

Ověřeno čtením kódu, výpočtem nad daty v `public/data/` (testovací svět z
`tests/helpers/world-fixture.js`) a na snímcích ze hry v protokolech
[E16](E16.md), [E23](E23.md), [E101](E101.md), [E103](E103.md), [E104](E104.md) a [E105](E105.md).

| Oblast | Stav na revizi `93db166` | Kód |
| --- | --- | --- |
| Textura země | Plátno 512 × 512 bodů na dlaždici 256 m, tedy 0,5 m na bod, do 420 m od hráče. Dál 256 bodů (1 m). Nízká předvolba má všude 256. Plochy, chodníky v dálce, pěšiny i podklad silnic se do něj malují. | [ground-texture.js](../src/world/ground-texture.js), [chunks.js](../src/world/chunks.js) |
| Detail zblízka | Šest fotografií Poly Haven: tráva, hlína, štěrk, brázdy, písek a lesní hrabanka. Opakují se po 2,78 m a mizí mezi 80 a 120 m. Maska druhu povrchu má 64 × 64 bodů na dlaždici (4 m) a čte se bez prolnutí. Atlas fotografií nemá anizotropní filtrování. | [terrain-detail.js](../src/world/terrain-detail.js), [terrain-classes.js](../src/world/terrain-classes.js), [layer-atlas.js](../src/world/layer-atlas.js) |
| Silnice | Samostatné pásy s procedurálním asfaltem: zrno, vyjeté stopy, záplaty, mříže, kaluže a mokro. Opotřebení podle provozu. | [asphalt.js](../src/world/asphalt.js), [tile-roads.js](../src/world/tile-roads.js) |
| Chodníky u ulic | Plocha s obrubníkem 10 cm od střední předvolby, kreslí se do 380 m. Materiál `solidMat` má jen barvu ve vrcholech: chybí vzor, mokro i sníh. V dešti a sněhu tak zůstává suchý a šedý vedle zmoklé nebo zasněžené silnice. | [sidewalks.js](../src/world/sidewalks.js), [tile-roads.js](../src/world/tile-roads.js) `drawSidewalks` |
| Náměstí a pěší plochy | Procedurální dlažba jen ve třech ručně zadaných obdélnících `PAVING` (náměstí, hamr, nádraží). Vzor mizí, jakmile bod obrazu přesáhne čtvrtinu kamene, tedy odhadem 8–10 m od chodce. Ostatní plochy `PLAZA` a pěší zóny mají jen barvu. | [materials.js](../src/world/materials.js) |
| Pěšiny a cesty | 3 553 km jen v textuře země: polní cesty 1 832 km, chodníky 904 km, pěšiny 607 km, cyklostezky 210 km. Pěšina široká 1,4 m zabírá asi 3 body, okraje jsou rozmazané. Údaj `surface` z OSM se nenačítá. Na pěšinu v parku se kreslí i fotografie trávy, protože maska zná jen plochy. | [ground-texture.js](../src/world/ground-texture.js), [tools/build_data.py](../tools/build_data.py) |
| Zdvojené chodníky | 232 km z 904 km pěšin `footway` vede souběžně (do 20°) do 3 m od okraje ulice, u které hra staví vlastní chodník. Do 9 m je to 462 km. Štítky `footway=sidewalk` a `sidewalk=*` se nenačítají. Odhad z geometrie, potvrdí ho E108. | [sidewalks.js](../src/world/sidewalks.js), [road-verge.js](../src/world/road-verge.js) |
| Tráva | Trs má 4 stébla. Buňka 16 × 16 m má 49 míst. Hustota: louka 1, tráva 0,74, park 0,48. Vychází to nejvýš na 1 trs na 5,2 m², v parku asi na 11 m². Poloměr: ultra 80 m, vysoká 50 m, střední 30 m, nízká bez trávy. | [grass.js](../src/world/grass.js) |
| Město z výšky | Ortofoto se míchá jen do polí, luk, trávy a křovin. Obytné, obchodní a průmyslové plochy mají jednotnou barvu, zahrady a dvory nejsou rozlišené. | [ground-texture.js](../src/world/ground-texture.js) `ORTHOPHOTO_LAND` |

## Problémy a etapy

| Č. | Problém | Řeší |
| --- | --- | --- |
| 1 | Chodníky bez vzoru, bez mokra a sněhu | E106 (mokro, sníh), E107 (dlažba) |
| 2 | Náměstí a pěší zóny jako hladká plocha | E107 |
| 3 | Rozmazané pěšiny, neznámý povrch, tráva na pěšině | E106 (maska), E108 (data), E109 (ostré pěšiny) |
| 4 | Zdvojené chodníky | E108 (data), E110 |
| 5 | Schodovité hranice mezi trávou, lesem a polem | E106 |
| 6 | Opakování fotografie trávy a rozmazání do dálky | E106 |
| 7 | Řídká tráva | E111 |
| 8 | Jednotvárná zem ve městě | E112 |

## Etapy

| Etapa | Obsah | Předpoklad |
| --- | --- | --- |
| [E106](codex/E106.md) | detail terénu: jemnější maska, přirozené hranice, bez opakování, ostřejší do dálky, pěšiny bez trávy, mokro a sníh na chodnících · [protokol](E106.md) (hotovo) | – |
| [E107](codex/E107.md) | dlážděné povrchy: chodníky, obrubníky, náměstí, pěší zóny a plochy `PLAZA` s dlažbou z fotografií CC0 · [protokol](E107.md) (hotovo) | E106 |
| [E108](codex/E108.md) | data z OSM: povrch cest, chodníky po stranách ulic, druh pěšiny (bez změny vzhledu) · [protokol](E108.md) (hotovo) | – (doporučeno po E107) |
| [E109](codex/E109.md) | ostré pěšiny a cesty podle mapy vzdáleností, správný povrch a opotřebený okraj · [protokol](E109.md) (hotovo) | E106, E107, E108 |
| [E110](codex/E110.md) | chodníky podle mapy bez zdvojení, šířka podle skutečnosti, odsazené chodníky · [protokol](E110.md) (hotovo) | E108, E109 |
| [E111](codex/E111.md) | hustší a přirozenější tráva u kamery · [protokol](E111.md) (hotovo) | E106 |
| [E112](codex/E112.md) | zeleň a zpevněné plochy ve městě podle ortofota · [protokol](E112.md) (hotovo) | E106 |

Doporučené pořadí je E106 → E112 podle čísel. E111 a E112 na sebe nezávisí a mohou přijít
kdykoli po E106. E108 mění jen data a může běžet souběžně s E107 na vlastní větvi.

## Zásady pro všechny etapy

1. **Stejné pohledy před a po.** E106 zavede seznam `tools/ground-views.json` s pevnými kamerami.
   Pohledy: Smetanovy sady s pěšinou, Koterovská ulice, náměstí Republiky, pěší zóna v centru,
   okraj lesa a louky v údolí Klabavy, pole u Rokycan, vilová čtvrť z vrtulníku ve 120 m
   a sídliště Lochotín ze země. Všechny další etapy fotí stejné pohledy v rozlišení 1280 × 720
   s parametry `quality=high`, `weather=clear`, `seed=1729`, `date=2026-06-17` a `hour=10`.
   Kde to téma žádá, fotí i `weather=rain`, `weather=snow` a předvolbu `low`.
2. **Výkon.** Počty vykreslovacích volání a trojúhelníků hlídá `tests/e2e/budget.spec.js`.
   Práci snímku měří `tools/measure_map.mjs` na stejném zařízení před a po. Shader terénu
   zatěžují tři etapy (E106, E107, E109). Proto platí i souhrnná mez: grafická karta na vysoké
   předvolbě nejvýš +10 % proti měření před E106 v pohledech Smetanovy sady a náměstí.
   Každá etapa zapíše svůj díl.
3. **Nízká předvolba, telefon a vypnutí.** Nízká předvolba vypadá stejně jako dnes, pokud
   zadání neříká jinak. Každá změna vzhledu jde vypnout parametrem v adrese:
   `?teren=puvodni` (E106), `?dlazba=0` (E107), `?povrchy=0` (E108), `?pesiny=0` (E109),
   `?chodnikyMapa=0` (E110), `?trava=puvodni` (E111) a `?zelen=0` (E112). Stávající
   `?obraz=puvodni` vrací původní obraz i pro nové části.
4. **Uložené hry beze změny.** Nové přepínače jsou jen v adrese a v předvolbách. Pokud autor
   bude chtít volbu v nastavení, přidá se podle vzoru E101 s bezpečnou výchozí hodnotou.
5. **Data a podklady.** Textury i datové vrstvy vznikají skripty v `tools/`. Nejdřív do
   `data-raw/kandidat/`, po porovnání do `public/` spolu s `public/graphics-manifest.json`.
   Každý podklad se zapíše s licencí do README a do `src/game/about-text.js`.
6. **Vykreslování.** Jen TSL (`three/tsl`) a WebGPU podle [AGENTS.md](../AGENTS.md).
   Nové textury mají mipmapy a anizotropní filtrování podle `groundAnisotropy()`.
   Jemný vzor nesmí za jízdy blikat (pravidla v [image-quality.js](../src/world/image-quality.js)).
7. **Otisky.** `tests/e2e/otisk-dlazdic.spec.js` se mění jen u dotčených dlaždic a důvod se
   zapíše do protokolu. `tests/e2e/otisk-simulace.spec.js` se smí změnit jen v E110, a to
   jen kvůli nové poloze chodníků.

## Otevřené otázky pro autora

Každá otázka má výchozí volbu, takže etapa se kvůli ní nezastaví. Autor ji může změnit při kontrole.

1. **Dlažba v centru (E107).** Výchozí volba: na chodnících v měřených čtvrtích drobná kamenná
   mozaika, na náměstí velké žulové kostky. Codex připraví snímky tří kandidátů z každé skupiny
   a autor vybere.
2. **Odsazený chodník (E110).** Když OSM zakreslí chodník za travnatým pásem, výchozí volba je:
   u vozovky zůstane jen obrubník a chodník se vykreslí na skutečném místě jako dlážděná cesta.
3. **Hustota trávy (E111).** Výchozí volba jsou hodnoty ze zadání. Autor je posoudí na snímcích.

## Rizika

- **Softwarové WebGPU v cloudu** padá chybou „A valid external Instance reference no longer
  exists“ (viz [E96](E96.md)). Snímky a měření grafické karty pořiď na stroji s grafickou
  kartou nebo na GitHubu. Protokol uvede, kde měření proběhlo.
- **Snímek OSM přes Overpass (E108).** Z některých prostředí není `overpass-api.de` dostupné.
  Etapa pak poběží na počítači autora, stejně jako [build_tree_types.py](../tools/build_tree_types.py).
- **Chodci a fyzika (E110).** Změna chodníků mění trasy chodců a kolize. Etapa proto má
  vlastní zkoušky chůze, kolizí a otisku simulace.
