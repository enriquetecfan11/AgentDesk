import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./', import.meta.url)),
      // Next resolves this at build time; under plain Node it only has to exist.
      'server-only': fileURLToPath(new URL('./tests/stubs/server-only.ts', import.meta.url)),
    },
  },
  test: {
    // Domain logic and API helpers are pure Node: no jsdom needed.
    environment: 'node',
    include: ['**/*.test.ts'],
    exclude: ['node_modules', '.next', 'drizzle'],
  },
});
