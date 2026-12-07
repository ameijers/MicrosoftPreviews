// Copyright (c) 2026 Alexander Meijers. All rights reserved. See LICENSE.
import { defineConfig, devices } from '@playwright/test';

// The smoke test runs offline: the API is seeded from docs/source-samples (memory mode).
const API_PORT = 7072;
const WEB_PORT = 5174;

export default defineConfig({
  testDir: '.',
  timeout: 30_000,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `npx tsx --conditions=development ../api/src/dev/server.ts --seed --port ${API_PORT}`,
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      reuseExistingServer: false,
      // Seeding includes embedding the sample items for the 3D map.
      timeout: 180_000,
    },
    {
      command: `npx vite build --logLevel warn && npx vite preview --port ${WEB_PORT} --strictPort`,
      cwd: '../web',
      env: { API_URL: `http://127.0.0.1:${API_PORT}` },
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
