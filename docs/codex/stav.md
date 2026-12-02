# Stav prací

Rozpracovaná etapa: [E109 · Ostré pěšiny a cesty](E109.md) · [plán](../plan-povrch-zeme.md),
větev `claude/trusting-newton-m1jcqw`, výchozí revize `5bc6c40` (po sloučení E108).

## Kroky

1. Zadání a snímky před změnou: tři nové pohledy v `tools/ground-views.json`
   (Lochotínský park, cyklostezka u Radbuzy, lesní pěšina u Klabavy). Snímky „před“ do `docs/E109/pred`
   a `docs/E109/pred-dest` (déšť). Hotovo.
2. `src/world/path-field.js` a `tests/path-field.test.js`: mapa vzdáleností 512 × 512 (R vzdálenost
   ±4 m, G povrch), body na hranách dlaždice, pás 1,75 m, stavba po krocích. Medián stavby na 20
   nejhustších dlaždicích 2,6–3,4 ms v Node. Hotovo.
3. Napojení do správce dlaždic a shaderu terénu, barvy povrchů. Zbývá.
4. Tráva a přepínač `?pesiny=0`, prohlížečové zkoušky. Zbývá.
5. Rozpočet, otisky, snímky po, protokol, PR a sloučení. Zbývá.

## Poslední testy

- `node --test tests/path-field.test.js`: 9 prošlo.
