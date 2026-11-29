# Ověření obnovy dat Godotu

Současný příkaz `node tools/godot/export_svet.mjs` byl spuštěn v oddělené složce
nad stejnými zdroji a daty jako webová hra. Načetl 93 městských dlaždic, poté se
zastavil v `tools/godot/export-hooks.mjs`. Nástroj hledá přesný starší zápis
funkce `ribbon` v `src/world/chunks.js`. Na hlavní větvi i v E88 již tato funkce
přijímá navíc argument `covered`. Do cílové složky se nezapsal žádný soubor.

Druhá zkouška použila zdroje, exportér i závislosti z revize
`1a1019fa244c4da5ec506dd66481a073f24e409a`, kterou jako původ uvádí uložený
manifest `godot/data/svet/svet.json`. Po čistém `npm ci` vývoz do prázdné složky
doběhl. Pro každý soubor se porovnala cesta a SHA-256 s obsahem `godot/data/` v E88.

| Výsledek porovnání | Počet souborů |
| --- | ---: |
| Původní obsah | 1 270 |
| Vytvořeno archivním exportérem | 1 259 |
| Shodný obsah | 1 256 |
| Jiný otisk | 3 |
| Chybí ve výstupu | 11 |
| Navíc | 0 |

| Soubor se změněným obsahem | SHA-256 v repozitáři | SHA-256 po exportu |
| --- | --- | --- |
| `svet/budovy.pak` | `4412c99df6472a6913a1e7191c1f0002920a45c9a3e96e2a75d5be16b531553c` | `bf2b8178b8d22f6ba61f04713fb249e61c25c421662cb9b098838536586a96eb` |
| `svet/svet.json` | `4189e51601f21ae3cac914f06f2708464e46b552e17ee98ed7a8b78d80f10590` | `9e40d76da45d2bd9ab5dbf45d1ff0add5bb49e9723523e20e80aff64a9ddf745` |
| `svet/teren.pak` | `185ecbd3bd80bdba1011cfcd31f08ffd0c9bee2830d79971401a0ea698432684` | `e629f4584622356d571b7f46407a81307c5413785492e83cf559bcac8ba1f4fc` |

V archivním výstupu chybějí tyto soubory.

- `svet/hamr.bin`
- `svet/mapa.png.import`
- `svet/rytmus.bin`
- `zvuk/hlasky-00.mp3.import`
- `zvuk/hlasky-01.mp3.import`
- `zvuk/hlasky-02.mp3.import`
- `zvuk/hlasky-03.mp3.import`
- `zvuk/hlasky-04.mp3.import`
- `zvuk/hlasky-05.mp3.import`
- `zvuk/hlasky-06.mp3.import`
- `zvuk/hlasky-07.mp3.import`

Hotová data o velikosti 78 731 200 bajtů proto zůstala v repozitáři.
