import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

/**
 * Root Vitest configuration for unit and integration tests
 * (tech steering §Testing; Requirements 16.1–16.3, 16.6).
 *
 * The `@studyquest/shared` workspace exposes TypeScript source directly,
 * so we alias it here for test-time resolution.
 */
export default defineConfig({
  resolve: {
    alias: {
      '@studyquest/shared': fileURLToPath(
        new URL('./packages/shared/src/index.ts', import.meta.url),
      ),
    },
  },
  test: {
    include: ['tests/unit/**/*.test.ts', 'tests/integration/**/*.test.ts'],
    environment: 'node',
    globals: false,
  },
});
