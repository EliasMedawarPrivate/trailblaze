import { defineConfig } from '@playwright/test';

// Generated specs create their own CDP connection to local Lightpanda Docker.
// The default Playwright page/browser fixtures are intentionally unused.
export default defineConfig({
  testDir: './ai-tests/generated/playwright',
  reporter: [['list']],
});
