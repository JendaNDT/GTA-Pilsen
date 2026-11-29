[Historie dokončených etap](historie.md)

# E88 · Repozitář a podklady pro AI agenty

- Větev `etapa/E88` navazuje na dokončenou E87 (`10e0676`).
- Celou historii jsme přesunuli a porovnali po bajtech. Pravidla a test nyní hlídají limit 10 000 bajtů.
- [Popis architektury](../architektura.md) je dostupný z pokynů i README.
- Společná obsluha Node je v `tools/node-shim.mjs`. Pizzy (41 výdejních míst, 562 spojení) a taxi (160 stanovišť) se po vygenerování shodují po bajtech s JSON v `src/game/`, které hra přímo importuje.
- Zbývá ověřit export Godotu, přidat kontrolu snímků, zkrátit README a projít vzdálené větve.
- Otevřenou otázkou je výběr větví ke smazání.
- V kroku 4 prošlo 468 testů JavaScriptu, sestavení, ESLint a kontrola formátu. Ověření historie porovnalo její obsah s předchozím stavem na revizi `10e0676`.
