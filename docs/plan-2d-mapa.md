# Plán: zábavnější a přehlednější 2D mapa (E120–E125)

Vznikl 4. 12. 2026 nad revizí `ce2c593` (po [E119](E119.md)). Proměňuje přehledovou 2D mapu
(`M`) z čistě navigačního nástroje na herního průvodce, který hráče láká k objevování Plzně
a okolí, usnadňuje orientaci v aktivitách i MHD a funguje stejně dobře na počítači, telefonu
i herním ovladači.

## Výchozí stav

Ověřeno čtením kódu na revizi `ce2c593` a stávajícími zkouškami [area-map.spec.js](../tests/e2e/area-map.spec.js)
a [map-view.test.js](../tests/map-view.test.js).

| Oblast | Stav na revizi `ce2c593` | Kód |
| --- | --- | --- |
| Ovládání mapy | Plátno `#bigmap-canvas` s posunem, přiblížením (kolečko, dva prsty, tlačítka, gamepad), výběrem cíle a potvrzením přes **Navigovat sem**. Mapa při otevření pozastaví herní smyčku a zvuk. | [area-map.js](../src/game/area-map.js), [map-view.js](../src/game/map-view.js), [game.js](../src/game/game.js) |
| Značky a vrstvy | Všechna místa kromě pěších lávek se kreslí jako malé barevné tečky (`dot()`). 152 stanovišť Pilsen Bike se kreslí vždy najednou, garáž a služebny až od přiblížení `scale >= 1.1`. Vrtulníky nemají popisek ani nejdou vybrat. Vlastní zaparkované auto se na 2D mapě nekreslí. Vrstvy nejdou filtrovat. | [map-drawing.js](../src/game/map-drawing.js), [garage.js](../src/game/garage.js), [game-setup.js](../src/game/game-setup.js) |
| Vyhledávání | Hledá obce, 53 památek, aktivity, stanoviště kol, služebny, garáž a zastávky MHD bez diakritiky. Nehledá názvy ulic (`world.roadNames`) a nenabízí rychlé kategorie bez psaní. | [map-search.js](../src/game/map-search.js) |
| Karta vybraného místa | Panel `#map-selection` ukazuje jen název, vzdušnou vzdálenost a volitelný text přístupu. Neukazuje stav objevení a zajímavost památky (`LANDMARK_INFO`), osobní rekordy miniher (`stats`), odjezdy MHD (`timetable.departuresAt`) ani předběžnou délku a náhled trasy. | [area-map.js](../src/game/area-map.js), [landmarks.js](../src/game/landmarks.js), [activity-sites.js](../src/game/activity-sites.js), [timetable.js](../src/game/timetable.js) |
| Postup objevování | Hra ukládá jen seznam objevených památek (`found`), ale na 2D mapě neukazuje souhrn (`X / 53`), prozkoumané oblasti ani návrh dalšího cíle. | [missions.js](../src/game/missions.js), [save-data.js](../src/game/save-data.js), [save-snapshot.js](../src/game/save-snapshot.js) |
| Živý provoz na mapě | Kreslí se jen čtyři předváděcí spoje MHD (`v.demoService`), ostatní linky PMDP ne. Zastávky MHD se na plátně nekreslí. Policejní vozy při pronásledování na mapě nejsou vidět. | [map-drawing.js](../src/game/map-drawing.js), [transit.js](../src/entities/transit.js), [game.js](../src/game/game.js) |
| Přesun na místo | Bezpečný přesun pěšky mimo vozovku a vodu už existuje pro funkci **Hrát tady a teď** (`phoneFootSpot`, `_toFoot`), ale přímo z 2D mapy nejde rychle cestovat na objevená místa. | [phone-location.js](../src/game/phone-location.js), [game.js](../src/game/game.js) |
| Podklad mapy | Kreslená vektorová/dlaždicová mapa (`hud.tiles`, `hud._bigBase`). Letecké snímky (ortofoto ČÚZK ve 2 m/px, 635 bloků včetně města od E112) už v `public/detail/orthophoto/` existují, ale 2D mapa je nepoužívá. | [map-drawing.js](../src/game/map-drawing.js), [hud.js](../src/game/hud.js), [orthophoto.js](../src/world/orthophoto.js) |

## Problémy a etapy

| Č. | Co chybí nebo brzdí zábavu | Řeší |
| --- | --- | --- |
| 1 | Značky splývají v drobné tečky, nejdou vypnout kola/MHD, na telefonu a ovladači se těžko hledá bez psaní, nejdou vybrat vrtulníky, vlastní auto ani ulice | E120 |
| 2 | Po kliknutí na místo mapa neřekne nic ze hry (rekordy, odjezdy, stav památky, skutečnou délku trasy) | E121 |
| 3 | Na 653 km² chybí pocit objevování území a rychlý podnět „kam jet teď“ | E122 |
| 4 | Na mapě není vidět živá síť PMDP ani policejní obklíčení při honičce | E123 |
| 5 | Opakované dlouhé přejíždění ke vzdáleným aktivitám a objeveným místům (Dobřív, Radyně, Škodaland) zdržuje | E124 |
| 6 | Mapa nabízí jen schématický podklad, ačkoli hra už má letecké snímky celého území | E125 |

## Etapy

| Etapa | Obsah | Předpoklad |
| --- | --- | --- |
| [E120](codex/E120.md) | ikony, filtry vrstev, klikatelné vrtulníky a vlastní auto, hledání ulic a rychlé kategorie | E119 (v `main`) |
| [E121](codex/E121.md) | bohatá karta místa: stav a popisek památek, rekordy miniher, odjezdy MHD, náhled a odhad trasy | E120 |
| [E122](codex/E122.md) | objevování území (mřížka prozkoumanosti), postup po obcích, „Nejbližší neobjevená“ a „Překvap mě“ | E120, E121 |
| [E123](codex/E123.md) | živé vozy všech linek PMDP s čísly a směrem, kliknutí na spoj a policejní hlídky při honičce | E120, E121 |
| [E124](codex/E124.md) | rychlý přesun na objevená místa, aktivity, garáž a vlastní auto s bezpečnými pravidly | E121, E122 |
| [E125](codex/E125.md) | přepínač podkladu 2D mapy: kreslená mapa a letecký pohled ze stávajícího ortofota | E120 |

Doporučené pořadí je E120 → E121 → E122 → E123 → E124 → E125. Každá etapa se dokončí na vlastní
větvi `etapa/Exxx`, ověří kontrolami `rychle` a `prohlizec` na GitHubu a sloučí do `main` před
zahájením další. E125 na E121–E124 funkčně nezávisí a může přijít kdykoli po E120, doporučuje
se ale jako poslední, aby kreslila všechny finální vrstvy a ikony s dostatečným kontrastem nad
leteckým snímkem.

## Zásady pro všechny etapy

1. **Kompatibilita uložené hry (`plzen-naplno-v1`).** Každá nová položka v uložení
   (`mapLayers`, `explored`, `mapStyle`) má bezpečnou výchozí hodnotu v [save-data.js](../src/game/save-data.js).
   Starší uložené hry bez těchto položek se načtou bez chyby.
2. **Telefon, ovladač a nízká kvalita.** Každý nový ovládací prvek 2D mapy (filtry vrstev,
   rychlé kategorie, karta místa, rychlý přesun, přepínač podkladu) musí být čitelný a
   ovladatelný dotykem na malém displeji (`390 × 780`), klávesnicí, myší i herním ovladačem
   (`navigatePad`, `AreaMap.updatePad`). Na nízké předvolbě musí mapa zůstat rychlá a plynulá.
3. **Zachování stávajících zkoušek a ovládání.** Dosavadní testy v
   [area-map.spec.js](../tests/e2e/area-map.spec.js), [gamepad-screens.spec.js](../tests/e2e/gamepad-screens.spec.js),
   [phone-location.spec.js](../tests/e2e/phone-location.spec.js) a [bike.spec.js](../tests/e2e/bike.spec.js)
   musí dál procházet. Otevření mapy dál pozastavuje simulaci, takže otisk simulace
   (`otisk-simulace.spec.js`) ani rozpočet 3D scény (`budget.spec.js`) se nesmí zhoršit.
4. **Čisté funkce a rychlé testy v Node.** Geometrie značek, filtrování vrstev, hledání ulic,
   výpočet odhadu trasy, ukládání a kódování mřížky prozkoumanosti, výběr náhodného cíle,
   pravidla rychlého přesunu i výběr bloků ortofota patří do čistých modulů testovaných v Node
   bez prohlížeče.
5. **Vypínatelnost a odolnost.** Každý nový vizuální prvek 2D mapy jde vypnout přímo v mapě
   (vrstvy, prozkoumanost, letecký podklad). Výpadek načítání ortofota v E125 nesmí rozbít mapu;
   přejde tiše na kreslený podklad. Pro porovnání přibude diagnostický parametr `?mapaOrtofoto=0`.
6. **Žádná nová distribuovaná data.** Celý plán E120–E125 využívá data, která už hra obsahuje
   (`world.meta`, `world.roadNames`, `timetable`, `public/detail/orthophoto/`). Licenční seznam
   v README a `about-text.js` zůstává beze změny, pokud některá etapa nepřidá externí podklad.
7. **Snímky do protokolů.** Každá etapa doloží snímky 2D mapy před a po (počítač i telefon)
   jako JPEG nebo WebP do 1 600 px a 300 kB a zapíše výsledky místních testů i měření doby
   překreslení mapy.

## Otevřené otázky pro autora

Každá otázka má výchozí volbu, takže realizace se na ní nezastaví. Autor ji může upravit při
kontrole příslušné etapy.

1. **Výchozí stav vrstvy sdílených kol (E120).** Výchozí volba: při otevření mapy v režimu
   *Pěšky* a *Na kole* jsou sdílená kola zapnutá, při jízdě *Autem* a *Vrtulníkem* ve výchozím
   stavu skrytá, dokud je hráč sám nepřepne (ruční volba hráče se uloží).
2. **Podoba vrstvy prozkoumanosti (E122).** Výchozí volba: jemné ztmavení dosud nenavštívených
   čtverců (ne úplná tma – ulice a názvy obcí zůstávají čitelné), které jde jediným tlačítkem
   **Prozkoumanost** kdykoli vypnout.
3. **Pravidla rychlého přesunu (E124).** Výchozí volba: přesun je dostupný na všechny už
   objevené památky, na všechny tři areály aktivit (Škodaland, Bowling U Papírny, Sportovní
   terče v Lobzích), ke Garáži u hlavního nádraží a k vlastnímu zaparkovanému autu. Přesun
   postaví hráče bezpečně pěšky u cíle (vlastní auto v provozu zůstane na svém místě nebo v
   garáži). Během policejního pátrání je rychlý přesun zakázaný.
4. **Letecký podklad při celkovém pohledu (E125).** Výchozí volba: letecký podklad se načítá
   od středního přiblížení (kde stačí nejvýš ~12 bloků najednou), při pohledu na celou oblast
   33 × 20 km se plynule přepne zpět na přehlednou kreslenou mapu, aby se zbytečně nestahovaly
   stovky snímků.

## Rizika

- **Přehlcený panel mapy na malém telefonu (`390 × 780`).** Lišta filtrů, rychlé kategorie,
  přepínač podkladu a bohatší karta místa nesmí zakrýt plátno mapy. Řešení: kompaktní vodorovně
  posuvná lišta čipů na mobilu, sbalitelné detaily karty a cílené Playwright zkoušky ve
  viewportu `390 × 780`.
- **Velikost uložené hry v `localStorage` (E122).** Mřížka prozkoumanosti po 256 m má přes
  celé území cca 10 000 buněk (~1,3 kB jako bitové pole, ~1,7 kB v base64). Nesmí se ukládat
  jako pole souřadnic v JSON, jinak by uložení zbytečně narostlo.
- **Výkon překreslení 2D mapy při stovkách prvků (E120, E123, E125).** Všechny vrstvy musí
  ořezávat na `screenBounds` a vyhýbat se vytváření nových polí/objektů na každý snímek tažení.
  Kreslení mapy má zůstat pod 8 ms na snímek i na nízké kvalitě.
- **Kontrast nad leteckým podkladem (E125).** Barevné ulice, popisky a ikony navržené pro tmavé
  pozadí `#27333c` mohou nad světlými střechami a poli zanikat. Řešení: tmavý obrys popisků,
  lehké ztmavení ortofota na 2D mapě a plné pozadí za piktogramy.
