import { _electron as electron, expect, test as base } from '@playwright/test'
import type { ElectronApplication, Page } from '@playwright/test'
import { writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import writeTone from '../../e2e/tone.ts'
import { TONE_FILE } from '../../playwright.config.ts'

const executablePath = createRequire(import.meta.url)('electron') as string
const APP = fileURLToPath(new URL('..', import.meta.url))

interface App {
  app: ElectronApplication
  page: Page
  /** Pulls out cables; only with the simulated engine. */
  simulate: (world: { missing?: string[]; defaultOutput?: string; shared?: string[]; fixed?: string[] }) => void
}

/**
 * The Mac app with settings of its own, and a turntable that plays a 440 Hz tone: one of
 * desktop/engine/simulated.ts, or one of Chromium for the browser engine.
 */
export const test = base.extend<{ engine: 'simulated' | 'browser'; needle: App }>({
  engine: ['simulated', { option: true }],
  needle: async ({ engine }, provide, info) => {
    const simulation = info.outputPath('simulation.json')
    writeTone()
    const app = await electron.launch({
      executablePath,
      args: [
        APP,
        `--user-data-dir=${info.outputPath('user-data')}`,
        '--use-fake-device-for-media-stream',
        `--use-file-for-fake-audio-capture=${TONE_FILE}`,
        // Or the audio process may not read that file.
        '--disable-features=AudioServiceSandbox',
        '--mute-audio',
      ],
      env: {
        ...process.env,
        NEEDLE_TEST: '1',
        NEEDLE_ENGINE: engine,
        NEEDLE_SIMULATION: simulation,
      } as Record<string, string>,
    })
    const simulate: App['simulate'] = (world) => writeFileSync(simulation, JSON.stringify(world))
    await provide({ app, page: await app.firstWindow(), simulate })
    await app.close()
  },
})

/** Chooses the simulated turntable and presses Play. */
export async function play(page: Page): Promise<void> {
  await page.getByRole('combobox', { name: 'Turntable:' }).click()
  await page.getByRole('option').first().click()
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect(page.getByText('Playing.')).toBeVisible()
}
