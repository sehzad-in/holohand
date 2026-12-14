import { defineConfig } from 'vite';
import { resolve } from 'node:path';

export default defineConfig({
  resolve: { alias: { holohand: resolve(__dirname, '../../packages/holohand/src/index.ts') } },
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        try: resolve(__dirname, 'try.html'),
        article: resolve(__dirname, 'sandbox/article.html'),
        gallery: resolve(__dirname, 'sandbox/gallery.html'),
      },
    },
  },
  preview: { port: 4173 },
});
