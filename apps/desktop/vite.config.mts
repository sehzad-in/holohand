import { defineConfig } from 'vite';
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));

const lib = resolve(HERE, '../../packages/holohand/src');

export default defineConfig({
  root: resolve(HERE, 'src/renderer'),
  base: './',
  publicDir: resolve(HERE, 'build/renderer-public'),
  resolve: {
    alias: {
      'holohand/engine': resolve(lib, 'engine.ts'),
      'holohand/tracker': resolve(lib, 'tracker.ts'),
      'holohand/types': resolve(lib, 'types.ts'),
    },
  },
  build: {
    outDir: resolve(HERE, 'out/renderer'),
    emptyOutDir: true,
    target: 'chrome140',
    modulePreload: false,
    rollupOptions: {
      input: { panel: resolve(HERE, 'src/renderer/panel.html'), overlay: resolve(HERE, 'src/renderer/overlay.html') },
    },
  },
});
