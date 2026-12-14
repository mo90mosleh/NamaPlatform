import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  workers: 2,
  forbidOnly: Boolean(process.env.CI),
  reporter: [
    ['list'],
    ['html', { open: 'never' }],
    ['json', { outputFile: 'test-results/results.json' }],
    ['junit', { outputFile: 'test-results/results.xml' }],
  ],
  use: {
    baseURL: 'http://127.0.0.1:4173',
    launchOptions: { executablePath: process.env.NAMA_CHROMIUM_PATH },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'python3 -m http.server 4173 --bind 127.0.0.1 --directory pages',
      url: 'http://127.0.0.1:4173',
    },
    {
      command:
        'npm run build:kpi-preview && python3 -m http.server 4174 --bind 127.0.0.1 --directory dist/kpi-review',
      url: 'http://127.0.0.1:4174',
    },
  ],
});
