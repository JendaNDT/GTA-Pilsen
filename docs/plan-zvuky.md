# Plán: skutečné zvuky

Vznikl 30. 11. 2026 na přání autora. Žádné zvuky ve hře se mu nelíbí a chce, aby zněly
skutečněji. Nejdřív se mají předělat zvuky při jízdě autem, potom postupně všechny ostatní.

## Výchozí stav

Kromě hlášení zastávek (`public/audio/hlasky-*.mp3`, Piper) se všechny zvuky skládají za běhu
z tónů a šumu (`src/game/sound-design.js`, `src/game/audio.js`):

- Motor auta je jeden tón s vlastním průběhem. Jeho výška roste s otáčkami (`car.rpm` z Jolt),
  hlasitost s plynem (`car.engineLoad`).
- Odvalování kol je filtrovaný šum, smyk ho jen zesílí a zvýší jeho tón.
- Nárazy, sklo, kov, klakson, zvonek, dveře MHD, siréna, vrtulník, voda, déšť a kovárna jsou
  krátké tóny a filtrovaný šum.
- Prostorový zvuk zajišťuje `src/game/sound-field.js`: pouze vlevo a vpravo, vzdálenost, tlumení
  budovou, tunelem a kabinou.

## Rozhodnutí autora

- Zdroj nahrávek je **Freesound.org**. Přípustné jsou jen licence CC0 a CC BY. Nahrávky s licencí
  CC BY-NC ani Sampling+ se nepoužijí.
- Větší stahovaná data (řádově 2–4 MB na celý plán) nevadí. Zvuky se nesmí načítat před tlačítkem
  **Hrát**. Na telefonu se načtou postupně.

## Zásady pro všechny etapy

1. **Autor posuzuje poslechem.** AI zvuky neslyší. Každá etapa proto doplní do zvukové zkušebny
   (E96) porovnání starého a nového zvuku. Autor rozhoduje, kterou nahrávku ponechat.
2. **Původ každé nahrávky je doložený.** Číslo zvuku na Freesoundu, autor, licence a odkaz jsou
   v `tools/zvuky/zdroje.json`. Nástroj ověří licenci přes API Freesoundu a stažení odmítne,
   pokud licence chybí nebo není CC0 či CC BY. Licence a autoři jsou v README a v „O hře“.
3. **Data v `public/` vytváří nástroj.** Stažené soubory patří do `data-raw/zvuky/`. Nástroj
   z nich vystřihne úseky, sjednotí hlasitost a uloží balíky s časovým indexem jako hlášení
   zastávek.
4. **Syntetické zvuky jsou záloha.** Když nahrávky nejdou stáhnout nebo je hráč vypne v nastavení,
   hra hraje původní zvuky. Hra nesmí bez zvukových souborů spadnout.
5. **Výkon.** Počet současně hrajících smyček zůstává stejný (`MAX_LOOPS`, `MAX_EFFECTS`).
   Práce zvuku v jednom snímku se změří před každou etapou a po ní.

## Etapy

| Etapa | Obsah | Předpoklad |
| --- | --- | --- |
| [E96](codex/E96.md) | zvuková zkušebna, nástroj pro Freesound, motor, pneumatiky a vítr při jízdě autem | – |
| [E97](codex/E97.md) | nárazy a rozbíjení (plech, sklo, kámen, sloupy, zábradlí), klakson, siréna, šplouchnutí, dveře auta | E96 |
| [E98](codex/E98.md) | MHD: tramvaj, trolejbus a autobus, rozjezd, dveře, zvonek, kompresor | E97 |
| [E99](codex/E99.md) | prostředí: město ve dne a v noci, déšť, řeka a jez, vrtulník, kovárna, ozvěna v tunelu, změna tónu projíždějícího auta | E96 |
| [E100](codex/E100.md) | zvuky nabídek a odměn, závěrečné vyvážení hlasitostí, nastavení hlasitosti po skupinách | E97–E99 |

Autor po E96 potvrdil, že nahrávky jsou správná cesta. Zadání dalších etap vznikají postupně.

E100 plán uzavírá. Kromě hlášení zastávek hrají všechny zvuky hry nahrávky z Freesound.org.
Původní syntetické zvuky zůstávají jako záloha a volba v nastavení. Výsledky jsou v protokolech
[E96](E96.md), [E97](E97.md), [E98](E98.md), [E99](E99.md) a [E100](E100.md).
