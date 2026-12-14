import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    lib: { entry: 'src/global.ts', name: 'HoloHand', formats: ['iife', 'umd'], fileName: (f) => (f === 'iife' ? 'holohand.js' : 'holohand.umd.cjs') },
    target: 'es2020',
    minify: 'terser',
    sourcemap: true,
    emptyOutDir: false,
    rollupOptions: { output: { exports: 'default' } },
  },
});
