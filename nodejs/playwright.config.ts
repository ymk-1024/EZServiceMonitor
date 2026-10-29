import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './ui/e2e',
  timeout: 30000,
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: { baseURL: 'http://127.0.0.1:3187', viewport: { width: 1440, height: 1000 }, locale: 'ja-JP', screenshot: 'only-on-failure', trace: 'retain-on-failure' },
  webServer: { command: 'node scripts/browser-fixture.mjs', url: 'http://127.0.0.1:3187/app/', reuseExistingServer: false, timeout: 15000 },
});
