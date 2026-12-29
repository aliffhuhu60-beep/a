import { defineConfig, devices } from '@playwright/test';

// The tests run the production build. Software WebGL is slow, so time in the creek is moved by hand
// through `?test=film` (see README, "Test hooks").
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4180',
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
    permissions: ['clipboard-read', 'clipboard-write'],
  },
  webServer: { command: 'npm run preview', url: 'http://localhost:4180', reuseExistingServer: true },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1100, height: 720 } } },
    { name: 'tablet', grep: /@layout/, use: { ...devices['iPad (gen 7)'], defaultBrowserType: 'chromium', deviceScaleFactor: 1 } },
    { name: 'phone', grep: /@layout/, use: { ...devices['Pixel 7'], deviceScaleFactor: 1 } },
  ],
});
