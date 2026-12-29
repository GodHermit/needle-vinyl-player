import { fileURLToPath } from 'node:url'
import { defineConfig } from '@playwright/test'

const PORT = 4319
/** Written by e2e/tone.ts before Chrome starts. */
export const TONE_FILE = fileURLToPath(new URL('./test-results/tone.wav', import.meta.url))

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  outputDir: 'test-results/run',
  globalSetup: './e2e/tone.ts',
  timeout: 40_000,
  use: {
    baseURL: `http://localhost:${PORT}/needle-vinyl-player/`,
    channel: 'chrome',
    launchOptions: {
      args: [
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        `--use-file-for-fake-audio-capture=${TONE_FILE}`,
        '--mute-audio',
      ],
    },
  },
  // The production build, so the test covers the bundled worklet and the Content-Security-Policy.
  // `--bypass-lock`: it may run next to a preview that is already open.
  webServer: {
    command: `yarn build && yarn preview --port ${PORT} --strictPort --bypass-lock`,
    url: `http://localhost:${PORT}/needle-vinyl-player/`,
  },
})
