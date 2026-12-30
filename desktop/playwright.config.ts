import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  // Each app has simulated devices of its own.
  fullyParallel: true,
  workers: 4,
  outputDir: './test-results',
})
