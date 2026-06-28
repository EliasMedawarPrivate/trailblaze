import { defineConfig } from '@playwright/test';

// Runs the Trailblaze-generated tests for the example project.
// Usage (from examples/): npx playwright test
export default defineConfig({
  testDir: './ai-tests/generated/playwright',
  use: {
    baseURL: 'http://localhost:3000',
    trace: 'on-first-retry',
  },
  reporter: [['list']],
});
