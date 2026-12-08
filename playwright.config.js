// Dev-only test setup. Run: npm install && npx playwright test
const {defineConfig, devices} = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  timeout: 60_000,
  fullyParallel: true,
  reporter: [['list']],
  use: {baseURL: 'http://localhost:8765', trace: 'off'},
  webServer: {command: 'python3 -m http.server 8765', url: 'http://localhost:8765', reuseExistingServer: true, timeout: 20_000},
  projects: [
    {name: 'chromium', use: {...devices['Desktop Chrome']}},
    // Safari's engine with touch, the closest thing to an iPad that runs here. Real Pencil checks need a device.
    {name: 'ipad-webkit', use: {...devices['iPad Pro 11']}},
  ],
});
