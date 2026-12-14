import { defineConfig } from 'vite';

// ESM + UMD builds for bundlers. The script-tag IIFE build lives in vite.iife.config.ts.
export default defineConfig({
  build: {
    lib: { entry: { holohand: 'src/index.ts', engine: 'src/engine.ts', sounds: 'src/sounds.ts' }, formats: ['es'], fileName: (_f, name) => `${name}.mjs` },
    target: 'es2020',
    minify: 'terser',
    sourcemap: true,
    emptyOutDir: true,
  },
  test: { environment: 'node', include: ['test/**/*.test.ts'] },
} as any);
