import { defineConfig } from '@playwright/test';

const port = 4178;
const path = '/synotes/';
const baseURL = `http://127.0.0.1:${port}${path}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  workers: 2,
  use: {
    baseURL,
    browserName: 'chromium',
    channel: process.platform === 'win32' ? 'msedge' : undefined,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npm run preview -- --host 127.0.0.1 --port ${port} --strictPort --base ${path}`,
    url: baseURL,
    reuseExistingServer: false,
  },
});
