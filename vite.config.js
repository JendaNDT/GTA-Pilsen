import { defineConfig } from 'vite';

// base './' = hra funguje na jakékoli adrese (Vercel, GitHub Pages, podsložka)
// zvuky.html je zvuková zkušebna pro porovnání zvuků aut (E96).
export default defineConfig({
  base: './',
  build: {
    manifest: true,
    chunkSizeWarningLimit: 900,
    rollupOptions: { input: { main: 'index.html', zvuky: 'zvuky.html' } },
  },
});
