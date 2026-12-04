# Plán: doladění a opravy stávající hry po auditu (E126–E131)

Vznikl 4. 12. 2026 nad revizí `e470e37` (po [E125](E125.md)) podle [auditu ze 4. 12. 2026](audit-2026-12-04.md).
Zaměřuje se výhradně na **opravy chyb, plynulost, lepší pocit z jízdy a chůze, přehlednější ovládání,
čistší zvuk i obraz a spolehlivé noční testy** bez přidávání nových herních funkcí.

## Výchozí stav

Ověřeno analýzou kódu na revizi `e470e37`, protokoly [E95](E95.md), [E119](E119.md) a [E125](E125.md)
a nočním během úplných testů ze 4. 12. 2026 (`uplne-testy.yml`).

| Oblast | Stav na revizi `e470e37` | Klíčové soubory |
| --- | --- | --- |
| Stavy, přechody a regrese | Chybí 3D chodník na Slovanské (E110 × tramvajový pás), ve zvuku chybí `this.lastEffect`, rychlý přesun z pauzové mapy vrací do pauzy se starým obrazem a tiše ruší elektrokolo, pauza v bowlingu/terčích dovoluje otevřít Mapu a Zakázky, `Esc` v terčích ruší sérii, dotykový plyn se může zaseknout, auto v tunelu se ukládá uvnitř, z převráceného vrtulníku nejde vystoupit. | [sidewalk-sides.js](../src/world/sidewalk-sides.js), [audio.js](../src/game/audio.js), [map-fast-travel.js](../src/game/map-fast-travel.js), [main.js](../src/main.js), [input.js](../src/game/input.js), [game.js](../src/game/game.js) |
| Noční testy a křižovatky | Posledních 5 běhů `uplne-testy.yml` selhalo (22 neúspěchů ze 4. 12. 2026): zácpy na mostě Milénia (432 s) a ve Smetanových sadech (128,5 s), odchylka křížení v Bolevci/Wenzigově (0,83 m), zastaralý `otisk/dlazdice.json` od E105, kolísavý test světlometů, pojistka chyb v pomalém CI a několik dalších testů. | [traffic.js](../src/game/traffic.js), [world-roads.js](../src/world/world-roads.js), [crash-guard.js](../src/game/crash-guard.js), `tests/e2e/` |
| Fyzika, vozidla, kolo a chodci | Náraz do lampy/značky auto nejdřív zastaví; `type.grip` se nepřenáší do Joltu; kola se neanimují podle pérování; chybí hill-hold; přechod aut ve 150 m nuluje otáčky kol a sklon; elektrokolo tvrdě zastavuje o zdi a nemá sklon; plavecká kapsle ční nad hladinou; neasistovaný vrtulník nejde srovnat; policie neumí couvat; 120Hz interpolaci má jen auto hráče. | [world.js](../src/physics/world.js), [vehicle.js](../src/physics/vehicle.js), [traffic-bodies.js](../src/physics/traffic-bodies.js), [shared-bikes.js](../src/game/shared-bikes.js), [heli.js](../src/physics/heli.js), [simulation-step.js](../src/game/simulation-step.js) |
| Nastavení, telefon a ovladač | `#panel-settings` má ~30 neuspořádaných položek bez sekcí; 4 akce otevírají `window.confirm()` blokující ovladač a fullscreen; na telefonu na výšku se překrývá HUD a chybí dotykové `R`; chybí ukazatel zatýkání a popisky ovladače ve výzvách HUDu. | [index.html](../index.html), [style.css](../src/style.css), [settings-ui.js](../src/game/settings-ui.js), [hud-prompt.js](../src/game/hud-prompt.js) |
| Výkon 60 FPS a start | Ultra Full HD dosahuje 17,6–18,8 ms GPU (cíl 12 ms) a 8,7 ms přípravy (cíl 6 ms); špička na Klatovské 14 ms GPU; při letu GC pauzy až 18,6 ms (`OffscreenCanvas`); O(N²) skeny v dopravě; start stahuje 36,9 MB (včetně `canopy-trees.bin` v `low` a 3,8 MB `kandidati.mp3` v produkci) s křehkým 12s timeoutem. | [postfx.js](../src/world/postfx.js), [terrain-detail.js](../src/world/terrain-detail.js), [grass.js](../src/world/grass.js), [traffic-meshes.js](../src/world/traffic-meshes.js), [orthophoto.js](../src/world/orthophoto.js), [data.js](../src/data.js), [vite.config.js](../vite.config.js) |
| Zvuk, vizuál a dluhy | 5× paralelní stažení `index.json`, zvuk kol nevyužívá OSM povrchy E108, nesoulad skupin sirény/motoru; noční světla lamp leží pod chodníkem; památky bez sněhu; 55+ URL přepínačů a 15× `new URLSearchParams`; ~230 řádků staré arkádové fyziky; drobné neaktuální pasáže v `docs/`. | [audio.js](../src/game/audio.js), [tile-lamps.js](../src/world/tile-lamps.js), [heritage.js](../src/world/heritage.js), [vehicles.js](../src/entities/vehicles.js), [architektura.md](architektura.md), [data.md](data.md) |

## Mapování nálezů auditu na etapy

| Etapa | Pokryté nálezy z [auditu](audit-2026-12-04.md) | Hlavní přínos pro hráče |
| --- | --- | --- |
| [E126](codex/E126.md) | A01–A09 | Opravený chodník na Slovanské, spolehlivý rychlý přesun i z pauzy a bez ztráty kola, bezpečné uložení mimo tunel, únik z převráceného vrtulníku a žádné zasekávání dotykového ovládání. |
| [E127](codex/E127.md) | B01–B05 | Volnější provoz bez zaseklých kolon na mostě Milénia a ve Smetanových sadech, správná výška mimoúrovňových křížení, bezpečnější MHD a přechody a 100 % zelené noční testy. |
| [E128](codex/E128.md) | C01–C08 | Plynulé proražení lamp a značek bez „nárazu do betonu“, osobité jízdní vlastnosti každého auta s pérováním kol, přirozenější elektrokolo, vrtulník i chodci, couvání policie a plynulost na 120 Hz. |
| [E129](codex/E129.md) | D01–D04 | Přehledné Nastavení rozdělené do sekcí, herní potvrzovací dialogy fungující s gamepadem i přes celou obrazovku, čistý mobilní HUD na výšku s tlačítkem návratu na silnici a ukazatel zatýkání. |
| [E130](codex/E130.md) | E01–E05 | Stabilnější 60 FPS i v Ultra a ranní špičce, odstranění záseků paměti při letu, menší distribuce a rychlejší, odolnější start hry na počítači i telefonu. |
| [E131](codex/E131.md) | F01–F03 | Věrnější zvuk kol na dlažbě a správné skupiny hlasitosti, zasněžené památky a správná výška nočních světel lamp, čistší kód bez mrtvé staré fyziky a aktuální dokumentace. |

## Etapy a pořadí

| Etapa | Obsah | Předpoklad |
| --- | --- | --- |
| [E126](codex/E126.md) | Opravy přechodů, stavů, ovládání a akutních regresí (Slovanská, `lastEffect`, rychlý přesun, pauza, dotyk, vrtulník, tunel) | E125 (v `main`) |
| [E127](codex/E127.md) | Zelené noční testy, zácpy v provozu, mimoúrovňová křížení a pravidla MHD/přechodů | E126 |
| [E128](codex/E128.md) | Fyzika Jolt, pocit z jízdy, elektrokolo, vrtulník, chodci a 120Hz interpolace | E127 |
| [E129](codex/E129.md) | Přehledné Nastavení, herní potvrzovací dialogy, mobilní HUD a gamepad popisky | E126 |
| [E130](codex/E130.md) | Výkon 60 FPS (Ultra a špička), prostorová mřížka provozu, odstranění GC pauz a rychlejší start | E127, E128 |
| [E131](codex/E131.md) | Zvukové a vizuální dočištění, úklid starých přepínačů a arkádové fyziky, aktualizace dokumentace | E128, E130 |

Doporučené pořadí je **E126 → E127 → E128 → E129 → E130 → E131**. E129 se nedotýká fyziky ani 3D
pipeline a může případně proběhnout kdykoli po E126; E130 má přijít až po E128, aby měřila a ladila
výkon finálního fyzikálního a dopravního kroku. Každá etapa se dokončuje na vlastní větvi `etapa/Exxx`
a slučuje do `main` až po úspěchu kontrol `rychle` a `prohlizec` na GitHubu.

## Zásady pro všechny etapy

1. **Žádné nové nesouvisející funkce.** Každá změna musí přímo řešit konkrétní nález z
   [auditu ze 4. 12. 2026](audit-2026-12-04.md). Nové nápady zapsat jen jako návrh do protokolu.
2. **Neoslabovat testy.** V E127 a dalších etapách se rozbité testy opravují odstraněním příčiny ve hře
   nebo doloženým zstabilizováním prostředí testu (např. pevná expozice v `materials.spec.js`), nikdy
   slepým vypnutím kontroly. Každá opravená chyba dostane vlastní regresní test.
3. **Zpětná kompatibilita uložené hry (`plzen-naplno-v1`).** Všechny existující uložené hry musí
   fungovat bez ztráty postupu, auta, peněz ani nastavení.
4. **Ověřování výkonu i obrazu.** Každá etapa, která sahá do vykreslování, fyziky nebo startu (E126,
   E128, E130, E131), doloží porovnání před a po pomocí `tools/measure_map.mjs` / `tools/measure_startup.mjs`,
   test rozpočtu (`budget.spec.js`) a snímky (JPEG/WebP do 1 600 px a 300 kB).
5. **Nízká kvalita, telefon a ovladač.** Každá úprava UI, ovládání i grafiky se ověří i v `?quality=low`,
   v mobilním okně na výšku (`390 × 780`) i na šířku a se simulovaným herním ovladačem.
6. **Žádný WebGL 2 ani Godot.** Hra běží výhradně přes WebGPU (`three/webgpu` a `three/tsl`).

## Otevřené otázky pro autora (s výchozí volbou)

1. **Rozdělení sekcí v Nastavení (E129).** Výchozí volba: čtyři jasné skupiny s nadpisy
   (**Ovládání a kamera**, **Grafika a obraz**, **Svět a čas**, **Zvuk**) místo rozbalovacích záložek,
   aby šlo nastavením rychle listovat i na gamepadu a mobilu.
2. **Soubor `public/audio/auta/kandidati.mp3` (E130).** Výchozí volba: přesunout ho z produkčního
   sestavení hry (`public/`) do vývojových podkladů (`data-raw/` nebo načítat jen lokálně v `zvuky.html`
   s elegantní hláškou, když není k dispozici), čímž se zmenší nasazovaná hra o 3,8 MB bez dopadu na hráče.
3. **Historické přepínače `?*=puvodni` (E131).** Výchozí volba: odstranit jen přepínače uzavřených etap,
   které nepoužívá žádný platný test ani dokumentovaná volba v [README](../README.md); přepínače
   uvedené v README a v regresních testech (např. `?obraz=puvodni`, `?trava=puvodni`) ponechat,
   pokud autor nerozhodne o jejich zrušení.
4. **Dlouhodobé uložení otisku simulace po E128.** Změny jízdního modelu (`type.grip`, hill-hold,
   `mIsSensor` na `BREAKABLE`, plynulý přechod ve 150 m) oprávněně změní minutový otisk simulace
   (`otisk-simulace.spec.js`). Výchozí volba: v závěrečném kroku E128 otisk po kontrole všech fyzikálních
   metrik znovu zapsat a změnu přesně zdůvodnit v protokolu `docs/E128.md`.

## Rizika

- **Kaskádová změna simulace mezi E127 a E128.** Úpravy provozu v E127 a jízdního modelu v E128
  mění deterministickou dráhu vozidel. Proto E127 nejprve stabilizuje stávající testy na současné
  fyzice a teprve na zeleném základě E128 upravuje fyziku a aktualizuje otisk simulace.
- **Vizuální odchylky při optimalizaci PostFX a terénu (E130).** Přesun `SunBeams` před TRAA a zjednodušení
  `ContactShadows` a `terrain-detail.js` musí zachovat čitelnost stínů i ostrost povrchů — nutno
  ověřit srovnávacími snímky před/po na referenčních pohledech.
- **Únik paměti při zavedení prostorové mřížky a sdílených bufferů (E130).** Recyklované buffery nesmí
  držet staré reference na uvolněné dlaždice či vozidla — nutné ověřit dlouhým testem paměti
  (`pamet.spec.js`).
