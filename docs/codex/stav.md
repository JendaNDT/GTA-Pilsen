# Stav prací

**Rozpracovaná etapa:** [E107 · Dlážděné povrchy: chodníky, obrubníky, náměstí a pěší zóny](E107.md)
podle [plánu povrchu země](../plan-povrch-zeme.md).

- **Větev:** `claude/trusting-newton-m1jcqw` (prostředí dovoluje nahrávat jen na ni; místo `etapa/E107`).
- **Poslední dokončená etapa:** [E106](../E106.md) · **přehled:** [historie.md](historie.md)

## Kroky

| Krok | Stav |
| --- | --- |
| 1. Snímky před, atlas dlažby, licence | hotovo (`6344864`, snímky `docs/E107/pred`) |
| 2. `paving.js`, chodník s `WalkBuf`, obrubník | hotovo (`98a6489`) |
| 3. Náměstí, nádraží, hamr, PLAZA, pěší zóny | hotovo (`9e4d287`) |
| 4. Prohlížečové zkoušky, rozpočet, otisky, snímky po | rozpracováno |
| 5. Protokol `docs/E107.md`, historie, pull request | čeká |

## Otevřené otázky

- Výběr fotografií dlažby (otázka 1 plánu): použity první kandidáti, autor může vyměnit.

## Poslední testy

- `npm test` 598/598, lint a formát prošly; `ground-detail.spec.js` 3/3.
- Prohlížečové zkoušky v cloudu: `CI=1 xvfb-run -a npx playwright test … --headed --trace off`.
