# Stav prací

**Rozpracovaná etapa:** [E106 · Detail terénu: jemnější maska, přirozené hranice a mokro na chodnících](E106.md)
podle [plánu povrchu země](../plan-povrch-zeme.md).

- **Větev:** `claude/trusting-newton-m1jcqw` (prostředí dovoluje nahrávat jen na ni; místo `etapa/E106`).
- **Poslední dokončená etapa:** [E105](../E105.md) · **přehled:** [historie.md](historie.md)

## Kroky

| Krok | Stav |
| --- | --- |
| 1. Zadání, `tools/ground-views.json`, volby `--pohledy`, `--jen`, `--okno` v `tools/reference_views.mjs`, snímky před | rozpracováno |
| 2. Filtrování atlasů, maska v rozlišení textury země, cesty v masce | čeká |
| 3. Přirozené hranice a bez opakování v shaderu | čeká |
| 4. Mokro a sníh na pevných plochách | čeká |
| 5. Snímky po, měření, otisky, protokol `docs/E106.md` | čeká |

## Prostředí

Softwarové WebGPU v tomto cloudu padá při předání obrazu z plátna (`SharedImageBackingFactory`,
„A valid external Instance reference no longer exists“) v bezhlavém prohlížeči. S oknem pod
virtuální obrazovkou funguje: `CI=1 xvfb-run -a npx playwright test … --headed --trace off`
(`CI=1` kvůli delším časovým limitům) a `xvfb-run -a node tools/reference_views.mjs … --software-webgpu --okno`.

## Poslední testy

- `node --test tests/reference-views.test.js`: prošlo.
- `tests/e2e/webgpu-start.spec.js` pod `xvfb-run` s `--headed` a `CI=1`: prošlo (2,0 min).
