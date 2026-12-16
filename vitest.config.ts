import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    testTimeout: 60_000,
    poolOptions: {
      threads: { singleThread: true },
    },
    coverage: {
      provider: 'v8',
      reporter: ['text-summary'],
      // Elevação onda 2 (16/12/2026): medido 86,3/68,2/96,4/88,0 — threshold
      // bloqueante logo abaixo do medido (ratchet, régua só sobe).
      thresholds: { statements: 83, branches: 65, functions: 93, lines: 85 },
    },

  },
});
