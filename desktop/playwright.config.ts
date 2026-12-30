import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  // They share one set of audio devices.
  workers: 1,
  outputDir: './test-results',
})
