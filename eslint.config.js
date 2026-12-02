import js from '@eslint/js';
import globals from 'globals';

const debug = {
  __game: 'readonly',
  __step: 'readonly',
  __freeze: 'readonly',
  __view: 'readonly',
  __setInput: 'readonly',
  __setClock: 'readonly',
  __play: 'readonly',
  __perf: 'readonly',
  __advanceTransit: 'readonly',
  __sampleRoom: 'readonly',
  __random: 'readonly',
  __seed: 'readonly',
  testConnection: 'readonly',
};

export default [
  { ignores: ['data-raw/', 'dist/', 'playwright-report/', 'public/', 'test-results/', 'vendor/'] },
  js.configs.recommended,
  { rules: { 'no-unused-vars': ['error', { args: 'none' }] } },
  {
    files: ['src/**/*.js'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['*.js', 'tests/**/*.{js,mjs,cjs}', 'tools/**/*.{js,mjs,cjs}'],
    languageOptions: { globals: globals.node },
  },
  {
    files: ['tests/e2e/**/*.js'],
    languageOptions: { globals: { ...globals.browser, ...debug } },
  },
  {
    // Tyto nástroje spouštějí část kódu uvnitř stránky přes Playwright.
    files: [
      'tools/audit_landscape.mjs',
      'tools/check_release_save.mjs',
      'tools/drive_physics_route.mjs',
      'tools/import_bike_stations.mjs',
      'tools/measure_breakables.mjs',
      'tools/measure_map.mjs',
      'tools/measure_startup.mjs',
      'tools/measure_views_gpu.mjs',
      'tools/reference_views.mjs',
      'tools/zvuky/zaznam_jizdy.mjs',
      'tools/zvuky/zaznam_efektu.mjs',
      'tools/zvuky/zaznam_mhd.mjs',
      'tools/zvuky/zaznam_prostredi.mjs',
      'tools/zvuky/zaznam_mixu.mjs',
    ],
    languageOptions: {
      globals: {
        window: 'readonly',
        document: 'readonly',
        requestAnimationFrame: 'readonly',
        KeyboardEvent: 'readonly',
        GPUBufferUsage: 'readonly',
        GPUTextureUsage: 'readonly',
        GPUMapMode: 'readonly',
      },
    },
  },
];
