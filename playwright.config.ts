import { defineConfig } from '@playwright/test';

const port = Number(process.env.E2E_PORT ?? 8788);
const baseURL = `http://localhost:${port}`;

/**
 * End-to-end tests run against the site as it is deployed: the exported web app and the
 * real API in one Worker, with an empty local database (16.4). Nothing leaves the machine.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'app',
      testIgnore: 'pwa.spec.ts',
      // Requests answered by a service worker would bypass the mocked API.
      use: { serviceWorkers: 'block' },
    },
    { name: 'pwa', testMatch: 'pwa.spec.ts' },
  ],
  webServer: {
    command: `node tests/e2e/helpers/serve.mjs ${port}`,
    url: `${baseURL}/health`,
    gracefulShutdown: { signal: 'SIGTERM', timeout: 5000 },
    timeout: 240_000,
  },
});
