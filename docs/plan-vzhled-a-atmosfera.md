# Plán: vzhled a atmosféra (E101–E103)

Vznikl 30. 11. 2026 po dokončení [plánu skutečných zvuků](plan-zvuky.md). Navazuje na grafický
základ z E15–E24 (WebGPU/TSL, kaskádové stíny, obloha podle času, fasády, mokré silnice,
objemová oblaka a noční světla) a zaměřuje se na tři oblasti, kde je zlepšení při hraní znát
nejrychleji: zeleň, oblohu se světlem a noční/jízdní atmosféru.

## Rozhodnutí autora

- **Stromy (E101):** bohatší **malovaný styl** – členité trsy listí a jehličí ladící se současným
  vzhledem města, prosvítání slunce skrz listy a přirozenější pohyb ve větru, nikoli fotorealistické
  alfo-větvičky.
- **Pořadí:** začít etapou E101 (Stromy a zeleň), potom E102 (Obloha, mraky a sluneční paprsky)
  a nakonec E103 (Kontaktní stíny, noční světelné kužely a stopy po smyku).

## Zásady pro všechny etapy

1. **Ověření snímky před a po.** Každá etapa zachytí stejné pohledy před změnou a po ní
   (ve dne, proti slunci, v noci či za deště podle tématu) a zapíše je do protokolu.
2. **Výkon a rozpočet.** Počty vykreslovacích volání a trojúhelníků hlídá `tests/e2e/budget.spec.js`.
   Práce snímku nesmí bez zdůvodnění vzrůst o víc než 10 %.
3. **Nízká předvolba, telefon a vypnutí.** Každý nový grafický efekt musí jít vypnout (v nastavení
   nebo parametrem v adrese) a nesmí zpomalit předvolbu „nízká“ ani mobilní zařízení.
4. **Stejný kód pro WebGPU i WebGL 2.** Všechny materiály a efekty používají TSL (`three/tsl`)
   a `THREE.RenderPipeline`.
5. **Data v `public/` jen přes `tools/`.** Přegenerované textury a atlasy (například vzdálené
   stromy `stromy.png`) se nejdřív sestaví do `data-raw/kandidat/`, porovnají a teprve potom
   převezmou spolu s aktualizací `public/graphics-manifest.json`.

## Etapy

| Etapa | Obsah | Předpoklad |
| --- | --- | --- |
| [E101](codex/E101.md) | stromy a zeleň v bohatším malovaném stylu · [protokol](E101.md) (sloučeno) | – |
| [E102](codex/E102.md) | obloha, mraky a sluneční paprsky: barevná objemová oblaka podle směru a barvy slunce, oprava slunečních paprsků za jízdy a volba v nastavení · [protokol](E102.md) (sloučeno) | E101 |
| [E103](codex/E103.md) | ukotvení na zemi a noční atmosféra: kontaktní stíny pod koly a chodci, světelné kužely lamp a světlometů v noci a mlze, stopy po smyku a brzdění · [protokol](E103.md) | E102 |

Všechny tři etapy plánu (E101–E103) jsou dokončené.
