# E119 · Plné rozlišení v Ultra

Větev `etapa/E119` vychází z hlavní větve v revizi `b4fd58f`. [Zadání](E119.md)

- Výchozí Ultra při simulované zátěži ve Full HD snížila scénu i obraz na 1152 × 648 px.
  Zachycen srovnávací snímek. Prošlo 679 testů JavaScriptu a sestavení.
- Ruční předvolby drží stálé měřítko, Ultra používá fyzické pixely herní plochy.
  Ve WebGPU prošly čtyři prohlížečové zkoušky včetně Full HD, změny velikosti
  okna, změny hustoty pixelů a zachování staršího uložení.
- Ověřit nastavení, uložené hry a výkon ve WebGPU.
