import { defineConfig } from 'vite';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const dir = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: resolve(dir, 'client'),
  build: {
    outDir: resolve(dir, 'dist'),
    emptyOutDir: true,
    // Das TV-Skript selbst ist gut 1 MB groß (alle Szenen); geladen wird es einmal aus dem Heimnetz
    chunkSizeWarningLimit: 2000,
    rolldownOptions: {
      input: {
        controller: resolve(dir, 'client/index.html'),
        tv: resolve(dir, 'client/tv.html'),
        musik: resolve(dir, 'client/musik.html'),
      },
      output: {
        // Phaser (≈ 1,2 MB, nur am TV) als eigene Datei: bleibt zwischen Builds gleich (Browser-Cache), und das
        // TV-Skript rutscht unter die Warngrenze
        codeSplitting: {
          groups: [{ name: 'phaser', test: /node_modules[\\/]phaser[\\/]/ }],
        },
      },
    },
  },
});
