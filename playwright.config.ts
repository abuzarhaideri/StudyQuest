import { defineConfig } from '@playwright/test';

/**
 * Playwright end-to-end configuration (tech steering §Testing; 16.4).
 * Starts the Next.js dev server for the web app under test.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:3000',
  },
  webServer: {
    command: 'npm run dev --workspace @studyquest/web',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
