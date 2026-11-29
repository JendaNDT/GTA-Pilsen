[Historie dokončených etap](historie.md)

# E88 · Repozitář a podklady pro AI agenty

- Větev `etapa/E88` navazuje na dokončenou E87 (`10e0676`).
- Celou historii jsme přesunuli a porovnali po bajtech. Pravidla a test nyní hlídají limit 10 000 bajtů.
- [Popis architektury](../architektura.md) je dostupný z pokynů i README.
- Společná obsluha Node je v `tools/node-shim.mjs`. Pizzy (41 výdejních míst, 562 spojení) a taxi (160 stanovišť) se po vygenerování shodují po bajtech s JSON v `src/game/`, které hra přímo importuje.
- Anotovaná značka `godot-archiv-2026-11-20` je na GitHubu na revizi `ccbf222`. Současný export se zastavil na změněné funkci silnic, archivní vývoz obnovil po bajtech 1 256 z 1 270 souborů. Data zůstávají v projektu.
- Nové snímky mají pravidla pro formát, šířku a velikost. Automatický test hlídá hranici 500 kB a eviduje tři větší historické snímky.
- Vývojářské návody jsou v [kontrolách](../vyvoj.md) a [obnově dat](../data.md). README odkazuje na oba návody.
- Zbývá zaznamenat výběr vzdálených větví.
- Autor schválil smazání přesně 36 uvedených sloučených větví. Před smazáním se znovu ověří jejich revize.
- V kroku 4 prošlo 468 testů JavaScriptu, sestavení, ESLint a kontrola formátu. Ověření historie porovnalo její obsah s předchozím stavem na revizi `10e0676`.
