// @ts-check
const { defineConfig, devices } = require('@playwright/test');

// El juego se abre con file:// (sin servidor); no hay baseURL.
module.exports = defineConfig({
  testDir: 'tests/e2e',
  outputDir: 'test-results',
  fullyParallel: true,
  reporter: 'list',
  use: {
    viewport: { width: 700, height: 950 }
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 700, height: 950 } } }
  ]
});
