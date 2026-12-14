import { defineConfig } from 'vite';

// Optional add-on: dist/holohand-sounds.js (script tag). Kept out of holohand.js so the core stays under budget.
export default defineConfig({
  build: {
    lib: { entry: 'src/sounds-global.ts', name: 'HoloHandSounds', formats: ['iife'], fileName: () => 'holohand-sounds.js' },
    target: 'es2020',
    minify: 'terser',
    sourcemap: true,
    emptyOutDir: false,
    rollupOptions: { output: { exports: 'default' } },
  },
});
