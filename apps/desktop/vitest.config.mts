import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

// Tests import the shared engine from source, so they don't need the library built first (CI runs them before any build).
const lib = resolve(dirname(fileURLToPath(import.meta.url)), '../../packages/holohand/src');
export default defineConfig({
  resolve: { alias: { 'holohand/engine': resolve(lib, 'engine.ts'), 'holohand/tracker': resolve(lib, 'tracker.ts'), 'holohand/types': resolve(lib, 'types.ts') } },
  test: { include: ['test/**/*.test.ts'], environment: 'node' },
});
