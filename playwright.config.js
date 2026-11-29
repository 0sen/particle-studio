import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  timeout: 90000, // longest poll in any spec is 20s; two of them can chain in one test
  reportSlowTests: null,
  workers: 2, // software WebGL starves (and times out) with more parallel browsers
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 1280, height: 720 },
    launchOptions: { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] },
  },
  webServer: { command: 'node tools/serve.mjs', url: 'http://localhost:4173/dev/engine.html', reuseExistingServer: true },
});
